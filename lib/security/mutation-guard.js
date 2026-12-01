import { withAccountRequest } from "../accounts/request-context";
import { NextResponse } from "next/server";

const WINDOW_MS = 10 * 60 * 1000;
const buckets = new Map();
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  maxAge: 24 * 60 * 60,
  path: "/",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
};

// Per-process defence in depth. Distributed admission belongs with durable jobs
// (B06); the global bucket also bounds callers rotating IPs or guest cookies.
export function resetMutationLimitsForTests() {
  buckets.clear();
}

function consume(key, limit, now) {
  let bucket = buckets.get(key);
  if (!bucket || bucket.until <= now) {
    bucket = { count: 0, until: now + WINDOW_MS };
    buckets.set(key, bucket);
  }
  if (bucket.count >= limit) return Math.ceil((bucket.until - now) / 1000);
  bucket.count += 1;
  return 0;
}

function reject(error, status, headers) {
  return NextResponse.json({ error }, { status, headers });
}

export function withMutationGuard(handler, { resource, limit = 60, maxBytes = 1024 * 1024 } = {}) {
  return async function guardedMutation(request, ...args) {
    const origin = request.headers.get("origin");
    const requestUrl = new URL(request.url);
    // Next may normalise request.url to localhost while the browser uses the
    // bound hostname. Host is the actual HTTP authority, not a forwarded header.
    const authority = request.headers.get("host") || requestUrl.host;
    const expectedOrigin = process.env.APP_ORIGIN || `${requestUrl.protocol}//${authority}`;
    if (
      request.headers.get("sec-fetch-site") === "cross-site" ||
      (origin && origin !== expectedOrigin)
    ) return reject("Cross-origin requests are not permitted.", 403);

    const session = request.headers.get("cookie")?.match(/(?:^|;\s*)reel-creator-session=([^;]*)/)?.[1];
    if (session && !/^[a-zA-Z0-9_-]{1,128}$/.test(session)) {
      return reject("Invalid session.", 400);
    }
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.until <= now) buckets.delete(key);
    }
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") || "anonymous";
    const retryAfter = consume(`${resource}:global`, limit * 20, now) ||
      consume(`${resource}:ip:${ip}`, limit, now) ||
      (session ? consume(`${resource}:session:${session}`, limit, now) : 0);
    if (retryAfter) return reject("Too many requests. Try again shortly.", 429, { "Retry-After": String(retryAfter) });

    const cap = typeof maxBytes === "function" ? maxBytes(request) : maxBytes;
    if (!Number.isSafeInteger(cap) || cap < 1) {
      return reject("Request limits are not configured.", 503);
    }
    const declaredLength = Number(request.headers.get("content-length"));
    if (declaredLength > cap) return reject("Request body is too large.", 413);
    if (!request.body) return withAccountRequest(handler, request, args, { required: true });

    // Bound the actual stream as well as Content-Length, including multipart.
    const reader = request.body.getReader();
    const chunks = [];
    let bytes = 0;
    let timeout;
    try {
      const deadline = new Promise((_, rejectRead) => {
        timeout = setTimeout(() => rejectRead(new Error("timeout")), 30_000);
      });
      while (true) {
        const { done, value } = await Promise.race([reader.read(), deadline]);
        if (done) break;
        bytes += value.byteLength;
        if (bytes > cap) {
          void reader.cancel().catch(() => {});
          return reject("Request body is too large.", 413);
        }
        chunks.push(Buffer.from(value));
      }
    } catch {
      void reader.cancel().catch(() => {});
      return reject("Request body could not be read.", 408);
    } finally {
      clearTimeout(timeout);
      reader.releaseLock();
    }
    const bounded = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: Buffer.concat(chunks),
      signal: request.signal,
    });
    return withAccountRequest(handler, bounded, args, { required: true });
  };
}
