import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const TTL_MS = 15 * 60 * 1000;
const AAD = Buffer.from("cross-lang:asset-read:v1");

function key() {
  const secret = process.env.ASSET_READ_SECRET;
  if (secret && secret.length >= 32) return createHash("sha256").update(secret).digest();
  if (process.env.NODE_ENV === "production") {
    throw new Error("ASSET_READ_SECRET must contain at least 32 characters.");
  }
  globalThis.__crossLangAssetReadKey ??= randomBytes(32);
  return globalThis.__crossLangAssetReadKey;
}

export function assertAssetReadConfiguration() {
  key();
}

// Authenticated encryption hides the session bearer credential. A plain signed
// JSON token would let readers decode it and impersonate the whole session.
export function createAssetReadToken({ sessionId, assetId, now = Date.now() }) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(AAD);
  const payload = Buffer.from(JSON.stringify({ sessionId, assetId, expires: now + TTL_MS }));
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function readAssetReadToken(token, assetId, now = Date.now()) {
  try {
    if (typeof token !== "string" || token.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
    const bytes = Buffer.from(token, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
    decipher.setAAD(AAD);
    decipher.setAuthTag(bytes.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
    if (payload.assetId !== assetId || !(payload.expires > now) || payload.expires > now + TTL_MS ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sessionId)) return null;
    return payload.sessionId;
  } catch {
    return null;
  }
}
