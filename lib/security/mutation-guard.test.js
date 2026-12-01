import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetMutationLimitsForTests, withMutationGuard } from "./mutation-guard";

beforeEach(resetMutationLimitsForTests);
const request = (headers = {}, body = "ok") => new Request("http://localhost/api/upload", { method: "POST", headers, body });

describe("mutation admission", () => {
  it.each([{ origin: "https://attacker.example" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }])("rejects cross-origin requests before the handler", async (headers) => {
    const handler = vi.fn();
    expect((await withMutationGuard(handler, { resource: "test" })(request(headers))).status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });
  it("accepts same-origin browser and originless server requests", async () => {
    const handler = vi.fn(async (req) => Response.json({ body: await req.text() }));
    const guarded = withMutationGuard(handler, { resource: "test" });
    expect(await (await guarded(request({ origin: "http://localhost" }))).json()).toEqual({ body: "ok" });
    expect((await guarded(request())).status).toBe(200);
  });
  it("uses the HTTP authority when Next normalises request.url", async () => {
    const handler = vi.fn(() => Response.json({ ok: true }));
    const guarded = withMutationGuard(handler, { resource: "test" });
    expect((await guarded(request({ host: "127.0.0.1", origin: "http://127.0.0.1" }))).status).toBe(200);
    expect((await guarded(request({ host: "127.0.0.1", origin: "http://attacker.example" }))).status).toBe(403);
  });
  it("bounds declared and actual body size without Content-Length", async () => {
    const handler = vi.fn();
    const guarded = withMutationGuard(handler, { resource: "test", maxBytes: 4 });
    expect((await guarded(request({ "content-length": "5" }, "ok"))).status).toBe(413);
    expect((await guarded(request({}, "12345"))).status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
  });
  it("limits resource use while credits are disabled, including cookie rotation", async () => {
    vi.stubEnv("CREDITS_ENABLED", "false");
    const handler = vi.fn(() => Response.json({ ok: true }));
    const guarded = withMutationGuard(handler, { resource: "upload", limit: 1 });
    expect((await guarded(request({ cookie: "reel-creator-session=a" }))).status).toBe(200);
    const blocked = await guarded(request({ cookie: "reel-creator-session=b" }));
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(handler).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });
  it("fails closed for invalid configured body limits", async () => {
    const handler = vi.fn();
    expect((await withMutationGuard(handler, { resource: "test", maxBytes: Number.NaN })(request())).status).toBe(503);
    expect(handler).not.toHaveBeenCalled();
  });
  it("rejects traversal-shaped session cookies", async () => {
    const handler = vi.fn();
    expect((await withMutationGuard(handler, { resource: "test" })(request({ cookie: "reel-creator-session=../victim" }))).status).toBe(400);
    expect(handler).not.toHaveBeenCalled();
  });
});
