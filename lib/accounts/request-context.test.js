import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock("./profiles", async (original) => ({ ...await original(), resolveUserProfile: mocks.resolve }));
vi.mock("./provider", () => ({ verifyIdentity: async () => ({ provider: "google", subject: "alice", sessionId: "device" }) }));
import { blockAccountRequests, withAccountRequest } from "./request-context";
afterEach(() => vi.unstubAllEnvs());
it("rejects a stale profile lookup that completes after deletion has begun", async () => {
  vi.stubEnv("AUTH_ENABLED", "true");
  const userId = crypto.randomUUID();
  let release;
  const started = Promise.withResolvers();
  mocks.resolve.mockImplementationOnce(() => {
    started.resolve();
    return new Promise((resolve) => { release = resolve; });
  });
  const handler = vi.fn(() => new Response("private work"));
  const pending = withAccountRequest(handler, new Request("http://localhost/api/private"), [], { required: true });
  await started.promise;
  blockAccountRequests(userId);
  release({ _id: userId, status: "active", role: "user" });
  expect((await pending).status).toBe(403);
  expect(handler).not.toHaveBeenCalled();
});
