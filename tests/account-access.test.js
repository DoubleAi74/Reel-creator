import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const identity = vi.hoisted(() => ({ current: null, revoked: new Set(), cookie: null }));
vi.mock("../lib/accounts/provider", () => ({
  verifyIdentity: vi.fn(async () => identity.current && !identity.revoked.has(identity.current.sessionId) ? identity.current : null),
  revokeIdentitySession: vi.fn(async (id) => { identity.revoked.add(id); }),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => identity.cookie ? { value: identity.cookie } : undefined }) }));
vi.mock("../lib/r2/audio-r2-lifecycle", () => ({ deleteGenerationAudioObject: vi.fn(async () => ({ ok: true })) }));
vi.mock("../lib/r2/r2-client.js", async (original) => ({ ...await original(), getR2Object: vi.fn(async () => ({ body: new Uint8Array([1, 2]), contentType: "audio/mpeg", contentLength: 2 })) }));

import { GET as account, PATCH as preferences, DELETE as deleteAccount } from "../app/api/account/route";
import { POST as logout } from "../app/api/account/logout/route";
import { GET as asset } from "../app/api/assets/[assetId]/route";
import { GET as renderStatus } from "../app/api/render/[jobId]/route";
import { POST as upload } from "../app/api/upload/route";
import { GET as lesson, PATCH as rename, DELETE as deleteLesson } from "../app/api/dashboard/generations/[id]/route";
import { GET as dashboard } from "../app/api/dashboard/state/route";
import { GET as media } from "../app/api/media/generations/[id]/route";
import { GET as order } from "../app/api/credits/orders/[orderId]/route";
import { POST as checkout } from "../app/api/credits/checkout/route";
import { POST as save } from "../app/api/dashboard/generations/route";
import { connectToDatabase, disconnectFromDatabase } from "../lib/db/mongoose";
import { UserProfile } from "../lib/models/UserProfile";
import { Generation } from "../lib/models/Generation";
import { PaymentOrder } from "../lib/models/PaymentOrder";
import { resolveUserProfile } from "../lib/accounts/profiles";
import { accountStorageScope } from "../lib/accounts/storage-scope";
import { createRenderJob, removeRenderJobsForSessions } from "../lib/render/store";
import { readAssetMetadata, storeUploadedAsset } from "../lib/files";
import { createTranscribeJob, markTranscribeJobComplete, getTranscribeJob } from "../lib/ai/transcribe-store";
import { GET as transcribeStatus } from "../app/api/ai/transcribe/[jobId]/route";
import { resetMutationLimitsForTests } from "../lib/security/mutation-guard";
import { verifyIdentity } from "../lib/accounts/provider";
import { deleteGenerationAudioObject } from "../lib/r2/audio-r2-lifecycle";

let replSet, directory, alice, bob, owned, other;
const req = (url = "/api/account", method = "GET", payload) => new Request(`http://localhost${url}`, {
  method, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  headers: identity.cookie ? { cookie: `reel-creator-session=${identity.cookie}` } : {},
});
const as = (subject, device = "one") => { identity.current = subject ? { provider: "google", subject, sessionId: `${subject}-${device}` } : null; };
const ctx = (id) => ({ params: { id: String(id) } });
const getAsset = (id) => asset(req(`/api/assets/${id}`), { params: { assetId: id } });
const makeLesson = (owner, overrides = {}) => Generation.create({
  ownerUserId: owner._id, title: "Private lesson", pipelineRunId: crypto.randomUUID(), finalJobId: crypto.randomUUID(),
  visibility: overrides.public === true ? "public" : "private",
  saved: true, public: false, userTitled: overrides.public === true, r2Status: "not_required", snapshot: { project: { meta: { title: "Private lesson" }, audio: { duration: 1 }, lines: [{ original: "hello", start: 0 }] } }, ...overrides,
});

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  directory = await mkdtemp(path.join(os.tmpdir(), "cross-lang-accounts-"));
  vi.stubEnv("MONGODB_URI", replSet.getUri());
  vi.stubEnv("MONGODB_DB_NAME", "account_boundary_test");
  vi.stubEnv("TMP_DIR", directory);
  vi.stubEnv("R2_ENABLED", "false");
  vi.stubEnv("R2_SESSION_ASSETS", "false");
  await connectToDatabase();
  await Promise.all([UserProfile.init(), Generation.init(), PaymentOrder.init()]);
}, 60000);
afterAll(async () => {
  await disconnectFromDatabase();
  await replSet?.stop();
  await rm(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});
beforeEach(async () => {
  if (alice) removeRenderJobsForSessions([accountStorageScope(alice._id)], { includeInFlight: true });
  await Promise.all([UserProfile.deleteMany({}), Generation.deleteMany({}), PaymentOrder.deleteMany({})]);
  vi.stubEnv("AUTH_ENABLED", "true");
  vi.stubEnv("CREDITS_ENABLED", "false");
  identity.revoked.clear(); identity.cookie = null;
  vi.clearAllMocks(); resetMutationLimitsForTests();
  [alice, bob] = await Promise.all([resolveUserProfile({ provider: "google", subject: "alice" }), resolveUserProfile({ provider: "google", subject: "bob" })]);
  const makeAsset = (profile) => storeUploadedAsset({ sessionId: accountStorageScope(profile._id), kind: "audio", file: new File([new Uint8Array([0xff, 0xe0, 0, 0, 1, 2, 3, 4])], "original.mp3", { type: "audio/mpeg" }) });
  [owned, other] = await Promise.all([makeAsset(alice), makeAsset(bob)]);
  as("alice");
});

describe("verified account boundaries with real database and temporary files", () => {
  it("resolves the same internal user across devices and concurrent first requests", async () => {
    const profiles = await Promise.all(Array.from({ length: 4 }, () => resolveUserProfile({ provider: "google", subject: "new-user" })));
    expect(new Set(profiles.map((profile) => profile._id)).size).toBe(1);
    expect((await (await account(req())).json()).profile.userId).toBe(alice._id);
    as("alice", "second-device");
    expect((await (await account(req())).json()).profile.userId).toBe(alice._id);
    expect((await getAsset(owned.assetId)).status).toBe(200);
    expect((await readAssetMetadata(accountStorageScope(alice._id), owned.assetId)).ownerUserId).toBe(alice._id);
  });
  it("uploads real audio into the verified account without issuing an ownership cookie", async () => {
    const form = new FormData();
    form.append("kind", "audio");
    form.append("file", new File([await readFile(new URL("./fixtures/repeated-phrase.mp3", import.meta.url))], "original.mp3", { type: "audio/mpeg" }));
    const response = await upload(new Request("http://localhost/api/upload", { method: "POST", body: form }));
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
    const payload = await response.json();
    expect((await readAssetMetadata(accountStorageScope(alice._id), payload.assetId)).ownerUserId).toBe(alice._id);
    as("bob"); expect((await getAsset(payload.assetId)).status).toBe(404);
  });
  it("isolates completed transcription results and removes them on deletion", async () => {
    const job = createTranscribeJob({ sessionId: accountStorageScope(alice._id), assetId: owned.assetId });
    markTranscribeJobComplete(job.jobId, { text: "private result" });
    const poll = () => transcribeStatus(req(), { params: { jobId: job.jobId } });
    as("bob"); expect((await poll()).status).toBe(404);
    as("alice"); expect((await poll()).status).toBe(200);
    expect((await deleteAccount(req("/api/account", "DELETE"))).status).toBe(200);
    expect(getTranscribeJob(job.jobId)).toBeNull();
  });
  it("ignores forged owner/session values and blocks guests before upload", async () => {
    as("bob"); identity.cookie = accountStorageScope(alice._id);
    expect((await getAsset(owned.assetId)).status).toBe(404);
    expect((await getAsset(other.assetId)).status).toBe(200);
    as(null);
    expect((await getAsset(owned.assetId)).status).toBe(404);
    expect((await upload(req("/api/upload", "POST", { ownerUserId: alice._id, sessionId: identity.cookie }))).status).toBe(401);
    vi.stubEnv("AUTH_ENABLED", "false");
    expect((await getAsset(owned.assetId)).status).toBe(404);
  });
  it("isolates job polling and invalidates private access immediately after logout", async () => {
    const job = createRenderJob({ sessionId: accountStorageScope(alice._id), projectTitle: "test" });
    const poll = () => renderStatus(req(`/api/render/${job.jobId}`), { params: { jobId: job.jobId } });
    expect((await poll()).status).toBe(200);
    as("bob"); expect((await poll()).status).toBe(404);
    as("alice"); expect((await logout(req("/api/account/logout", "POST"))).status).toBe(200);
    expect((await getAsset(owned.assetId)).status).toBe(404);
    expect((await poll()).status).toBe(404);
    expect((await account(req())).status).toBe(401);
    as("alice", "another-device"); expect((await getAsset(owned.assetId)).status).toBe(200);
  });
  it("allows public reads without granting edit, delete or private media access", async () => {
    const privateLesson = await makeLesson(alice, { r2Status: "created", r2ObjectKey: "private/audio.mp3" });
    const publicLesson = await makeLesson(alice, { public: true });
    as("bob");
    expect((await lesson(req(), ctx(privateLesson._id))).status).toBe(404);
    expect((await media(req(), ctx(privateLesson._id))).status).toBe(404);
    expect((await lesson(req(), ctx(publicLesson._id))).status).toBe(200);
    expect((await rename(req("/api/dashboard", "PATCH", { title: "stolen" }), ctx(publicLesson._id))).status).toBe(404);
    expect((await deleteLesson(req("/api/dashboard", "DELETE"), ctx(publicLesson._id))).status).toBe(404);
    const result = await (await dashboard(req())).json();
    expect(result.generations).toHaveLength(1);
    as("alice", "second-device");
    expect((await lesson(req(), ctx(privateLesson._id))).status).toBe(200);
    const audio = await media(req(), ctx(privateLesson._id));
    expect(audio.status).toBe(200); expect(audio.headers.get("cache-control")).toBe("private, no-store");
    as(null); expect((await lesson(req(), ctx(publicLesson._id))).status).toBe(200);
  });
  it("stores preferences without permitting role or identity changes", async () => {
    const response = await preferences(req("/api/account", "PATCH", { studyLanguage: "zh-hans", explanationLanguage: "fr", role: "operator", userId: bob._id, status: "deleted" }));
    expect(response.status).toBe(200);
    expect((await response.json()).profile).toMatchObject({ userId: alice._id, role: "user", studyLanguage: "zh-Hans", explanationLanguage: "fr" });
    expect((await UserProfile.findById(bob._id)).explanationLanguage).toBe("en");
  });
  it("saves under the verified owner without a shared password and rejects other-user reuse", async () => {
    const payload = { title: "", includeMp3: false, finalJobId: "account-save", pipelineRunId: "account-pipeline", ownerUserId: bob._id,
      project: { version: 1, meta: { title: "test" }, audio: { duration: 1 }, lines: [{ original: "hello", start: 0 }] } };
    expect((await save(req("/api/dashboard/generations", "POST", payload))).status).toBe(201);
    expect((await Generation.findOne({ finalJobId: "account-save" })).ownerUserId).toBe(alice._id);
    as("bob"); expect((await save(req("/api/dashboard/generations", "POST", payload))).status).toBe(404);
  });
  it("keeps a named save private even if the save payload asks for publication", async () => {
    const payload = { title: "My private lesson", visibility: "public", public: true, userTitled: true,
      includeMp3: false, finalJobId: "private-default", pipelineRunId: "private-pipeline",
      project: { version: 1, meta: { title: "My private lesson" }, audio: { duration: 1 }, lines: [{ original: "hello", start: 0 }] } };
    const response = await save(req("/api/dashboard/generations", "POST", payload));
    expect(response.status).toBe(201);
    const { generation: card } = await response.json();
    expect(card).toMatchObject({ visibility: "private", canManage: true });
    const stored = await Generation.findById(card.id).lean();
    expect(stored).toMatchObject({ visibility: "private", public: false, title: payload.title });
    as("alice", "second-device"); expect((await lesson(req(), ctx(card.id))).status).toBe(200);
    as("bob"); expect((await lesson(req(), ctx(card.id))).status).toBe(404);
    expect((await (await dashboard(req())).json()).generations).toHaveLength(0);
    as(null); expect((await lesson(req(), ctx(card.id))).status).toBe(404);
  });
  it("publishes only on an explicit owner action and revokes public lesson and audio requests on unpublish", async () => {
    const saved = await makeLesson(alice, { r2Status: "created", r2ObjectKey: "private/publish-test.mp3" });
    const change = (payload) => rename(req("/api/dashboard", "PATCH", payload), ctx(saved._id));
    expect((await change({ title: "A named private lesson" })).status).toBe(200);
    as(null); expect((await lesson(req(), ctx(saved._id))).status).toBe(404);
    expect((await change({ visibility: "public" })).status).toBe(401);
    as("bob"); expect((await change({ visibility: "public" })).status).toBe(404);
    as("alice");
    expect((await (await change({ visibility: "public" })).json()).generation).toMatchObject({ visibility: "public", canManage: true });
    as("bob"); expect((await change({ visibility: "private" })).status).toBe(404);
    as(null);
    const publicRead = await lesson(req(), ctx(saved._id));
    expect(publicRead.status).toBe(200); expect(publicRead.headers.get("cache-control")).toBe("private, no-store");
    const publicAudio = await media(req(), ctx(saved._id));
    expect(publicAudio.status).toBe(200); expect(publicAudio.headers.get("location")).toBeNull();
    expect(publicAudio.headers.get("cache-control")).toBe("private, no-store");
    expect((await (await dashboard(req())).json()).generations[0]).toMatchObject({ visibility: "public", canManage: false });
    as("alice");
    expect((await change({ visibility: "private" })).status).toBe(200);
    expect((await change({ title: "Renaming does not republish" })).status).toBe(200);
    expect((await Generation.findById(saved._id)).visibility).toBe("private");
    expect((await change({ visibility: "private" })).status).toBe(200);
    as(null);
    expect((await lesson(req(), ctx(saved._id))).status).toBe(404);
    expect((await media(req(), ctx(saved._id))).status).toBe(404);
    expect((await (await dashboard(req())).json()).generations).toHaveLength(0);
    as("alice", "another-device");
    expect((await media(req(), ctx(saved._id))).status).toBe(200);
    expect((await (await lesson(req(), ctx(saved._id))).json()).generation.title).toBe("Renaming does not republish");
  });
  it("preserves old visibility without writing or claiming legacy data, and never falls back from explicit private", async () => {
    const legacyPublic = await makeLesson(alice, { public: true });
    const legacyPrivate = await makeLesson(alice, { public: true, userTitled: false });
    await Generation.collection.updateMany({ _id: { $in: [legacyPublic._id, legacyPrivate._id] } }, { $unset: { visibility: "" } });
    const before = await Generation.findById(legacyPublic._id).lean();
    as(null); expect((await lesson(req(), ctx(legacyPublic._id))).status).toBe(200);
    expect((await lesson(req(), ctx(legacyPrivate._id))).status).toBe(404);
    expect(await Generation.findById(legacyPublic._id).lean()).toEqual(before);
    as("alice");
    expect((await rename(req("/api/dashboard", "PATCH", { title: "Legacy rename" }), ctx(legacyPrivate._id))).status).toBe(200);
    as(null); expect((await lesson(req(), ctx(legacyPrivate._id))).status).toBe(404);
    as("alice");
    expect((await rename(req("/api/dashboard", "PATCH", { visibility: "private" }), ctx(legacyPublic._id))).status).toBe(200);
    // Even a stale old-tool public flag cannot override an explicit private choice.
    await Generation.collection.updateOne({ _id: legacyPublic._id }, { $set: { public: true } });
    as(null); expect((await lesson(req(), ctx(legacyPublic._id))).status).toBe(404);
    expect((await (await dashboard(req())).json()).generations).toHaveLength(0);
  });
  it("rejects invalid visibility and arbitrary fields without changing the lesson", async () => {
    const saved = await makeLesson(alice);
    for (const payload of [{ visibility: "unlisted" }, { visibility: null }, { visibility: { $ne: "private" } }, { public: true }, { visibility: "public", ownerUserId: bob._id }, { title: "", visibility: "public" }]) {
      expect((await rename(req("/api/dashboard", "PATCH", payload), ctx(saved._id))).status).toBe(400);
    }
    expect((await Generation.findById(saved._id)).visibility).toBe("private");
  });
  it("scopes order reads and blocks checkout while individual wallets are pending", async () => {
    vi.stubEnv("CREDITS_ENABLED", "true");
    const payment = await PaymentOrder.create({ ownerUserId: alice._id, amountMinor: 100, description: "test", publicReference: "test-order", sumupCheckoutReference: "test-order", status: "PAID" });
    const read = () => order(req(), { params: { orderId: payment.publicReference } });
    expect((await read()).status).toBe(200);
    as("bob"); expect((await read()).status).toBe(404);
    expect((await checkout(req("/api/credits/checkout", "POST", { amountMinor: 100 }))).status).toBe(503);
    as(null); expect((await read()).status).toBe(401);
  });
  it("tombstones a busy account, hides lessons, and retries deletion without touching another user", async () => {
    const first = await makeLesson(alice, { public: true });
    const second = await makeLesson(bob);
    createRenderJob({ sessionId: accountStorageScope(alice._id), projectTitle: "active" });
    expect((await deleteAccount(req("/api/account", "DELETE"))).status).toBe(409);
    expect((await account(req())).status).toBe(403);
    expect((await Generation.findById(first._id)).public).toBe(false);
    removeRenderJobsForSessions([accountStorageScope(alice._id)], { includeInFlight: true });
    deleteGenerationAudioObject.mockResolvedValueOnce({ ok: false });
    expect((await deleteAccount(req("/api/account", "DELETE"))).status).toBe(503);
    expect((await UserProfile.findById(alice._id)).status).toBe("deleting");
    expect((await deleteAccount(req("/api/account", "DELETE"))).status).toBe(200);
    expect((await UserProfile.findById(alice._id)).status).toBe("deleted");
    expect((await Generation.findById(first._id)).snapshot).toEqual({});
    expect((await Generation.findById(second._id)).saved).toBe(true);
    expect((await account(req())).status).toBe(403);
    as("bob"); expect((await getAsset(other.assetId)).status).toBe(200);
  });
  it("fails closed on identity-provider failure", async () => {
    verifyIdentity.mockRejectedValueOnce(new Error("unavailable"));
    expect((await getAsset(owned.assetId)).status).toBe(503);
  });
});
