import { beforeEach, expect, it, vi } from "vitest";
let caller;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => caller ? { value: caller } : undefined }) }));
vi.mock("../../../../../lib/files.js", () => ({
  SESSION_COOKIE_NAME: "reel-creator-session",
  touchSessionAndSweep: vi.fn(async () => []),
  readAssetMetadata: vi.fn(async (session) => {
    if (session !== "owner-session") throw new Error("missing");
    return { assetId: "video", kind: "video", storage: "r2", status: "pending", r2ObjectKey: "private/video", mimeType: "video/mp4", sizeBytes: 100 };
  }),
  markR2VideoAssetReady: vi.fn(async () => ({ assetId: "video", kind: "video", sizeBytes: 100 })),
}));
vi.mock("../../../../../lib/render/store.js", () => ({ removeRenderJobsForSessions: vi.fn() }));
vi.mock("../../../../../lib/r2/session-asset-lifecycle.js", () => ({
  isR2SessionAssetsEnabled: () => true,
  verifySessionVideoObject: vi.fn(async () => ({ ok: true, contentLength: 100, contentType: "video/mp4" })),
  deleteSessionAssetObject: vi.fn(),
}));
import { verifySessionVideoObject } from "../../../../../lib/r2/session-asset-lifecycle.js";
import { POST } from "./route";
beforeEach(() => { caller = "owner-session"; verifySessionVideoObject.mockClear(); });
const complete = () => POST(new Request("http://localhost/api/upload/background-video/complete", { method: "POST", body: JSON.stringify({ assetId: "video", durationSec: 2 }) }));
it.each([null, "other-session"])("denies video finalisation to %s before storage access", async (session) => {
  caller = session;
  expect((await complete()).status).toBe(session ? 404 : 401);
  expect(verifySessionVideoObject).not.toHaveBeenCalled();
});
it("finalises the owner's video", async () => {
  expect((await complete()).status).toBe(200);
  expect(verifySessionVideoObject).toHaveBeenCalledTimes(1);
});
