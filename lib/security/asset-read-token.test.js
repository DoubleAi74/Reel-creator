import { afterEach, describe, expect, it, vi } from "vitest";
import { createAssetReadToken, readAssetReadToken } from "./asset-read-token";

afterEach(() => vi.unstubAllEnvs());
describe("asset read capabilities", () => {
  it("grants one asset for 15 minutes without exposing the session bearer", () => {
    const token = createAssetReadToken({ sessionId: "private-session", assetId: "audio-one", now: 1000 });
    expect(Buffer.from(token, "base64url").toString()).not.toContain("private-session");
    expect(readAssetReadToken(token, "audio-one", 1001)).toBe("private-session");
    expect(readAssetReadToken(token, "audio-two", 1001)).toBeNull();
    expect(readAssetReadToken(token, "audio-one", 901000)).toBeNull();
    expect(readAssetReadToken(`${token.slice(0, -4)}AAAA`, "audio-one", 1001)).toBeNull();
  });
  it("requires a durable secret in production and rotation revokes tokens", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ASSET_READ_SECRET", "");
    expect(() => createAssetReadToken({ sessionId: "owner", assetId: "a" })).toThrow("ASSET_READ_SECRET");
    vi.stubEnv("ASSET_READ_SECRET", "a".repeat(32));
    const token = createAssetReadToken({ sessionId: "owner", assetId: "a" });
    expect(readAssetReadToken(token, "a")).toBe("owner");
    vi.stubEnv("ASSET_READ_SECRET", "b".repeat(32));
    expect(readAssetReadToken(token, "a")).toBeNull();
  });
});
