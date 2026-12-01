import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let cookieSessionId;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => cookieSessionId ? { value: cookieSessionId } : undefined }) }));
vi.mock("@/lib/render/render-job", () => ({ runRenderJob: vi.fn() }));
vi.mock("@/lib/render/store", async (original) => ({ ...await original(), enqueueRenderJob: vi.fn() }));

import { GET } from "../app/api/assets/[assetId]/route";
import { POST } from "../app/api/render/route";
import { readAssetMetadata, removeSessionAssets, storeUploadedAsset } from "../lib/files";
import { createAssetReadToken } from "../lib/security/asset-read-token";
import { resetMutationLimitsForTests } from "../lib/security/mutation-guard";
import { enqueueRenderJob, removeRenderJobsForSessions } from "../lib/render/store";

let directory, owned, sibling, other;
const project = { audio: { duration: 2 }, lines: [{ original: "original fixture", start: 0 }] };
const getAsset = (assetId, query = "") => GET(new Request(`http://localhost/api/assets/${assetId}${query}`), { params: { assetId } });
const render = (payload) => POST(new Request("http://localhost/api/render", { method: "POST", body: JSON.stringify(payload) }));

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "cross-lang-boundary-"));
  vi.stubEnv("TMP_DIR", directory);
  cookieSessionId = "session-a";
  resetMutationLimitsForTests();
  enqueueRenderJob.mockClear();
  const upload = (sessionId) => storeUploadedAsset({ sessionId, kind: "audio", file: new File([new Uint8Array([0xff, 0xe0, 0, 0, 1, 2, 3, 4])], "test.mp3", { type: "audio/mpeg" }) });
  owned = await upload("session-a");
  sibling = await upload("session-a");
  other = await upload("session-b");
});
afterEach(async () => {
  removeRenderJobsForSessions(["session-a", "session-b"], { includeInFlight: true });
  await rm(directory, { force: true, recursive: true });
  vi.unstubAllEnvs();
});

describe("two-session access regression", () => {
  it.each([null, "session-b"])("rejects render and sibling reads for caller %s without adopting a cookie", async (caller) => {
    cookieSessionId = caller;
    const response = await render({ audioAssetId: owned.assetId, project });
    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(enqueueRenderJob).not.toHaveBeenCalled();
    expect((await getAsset(sibling.assetId)).status).toBe(404);
    if (caller) expect((await getAsset(other.assetId)).status).toBe(200);
  });
  it("queues valid owned input and rejects invalid input before admission", async () => {
    expect((await render({ audioAssetId: owned.assetId, project: {} })).status).toBe(400);
    expect((await render({ audioAssetId: owned.assetId, project: { ...project, audio: { duration: 0 } } })).status).toBe(400);
    expect((await render({ audioAssetId: owned.assetId, backgroundAssetId: other.assetId, project })).status).toBe(404);
    expect(enqueueRenderJob).not.toHaveBeenCalled();
    expect((await render({ audioAssetId: owned.assetId, project })).status).toBe(200);
    expect(enqueueRenderJob).toHaveBeenCalledTimes(1);
  });
  it("rejects legacy session query access; tokens only read one asset and issue no cookie", async () => {
    cookieSessionId = null;
    expect((await getAsset(owned.assetId, "?sessionId=session-a")).status).toBe(404);
    const token = createAssetReadToken({ sessionId: "session-a", assetId: owned.assetId });
    const response = await getAsset(owned.assetId, `?token=${token}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect((await getAsset(sibling.assetId, `?token=${token}`)).status).toBe(404);
    const expired = createAssetReadToken({ sessionId: "session-a", assetId: owned.assetId, now: Date.now() - 900001 });
    expect((await getAsset(owned.assetId, `?token=${expired}`)).status).toBe(404);
    await removeSessionAssets("session-a");
    expect((await getAsset(owned.assetId, `?token=${token}`)).status).toBe(404);
  });
  it("rejects traversal at the storage boundary", async () => {
    await expect(readAssetMetadata("../session-a", owned.assetId)).rejects.toThrow("Invalid session");
    await expect(readAssetMetadata("session-a", "../session-b/file")).rejects.toThrow("Invalid asset");
  });
});
