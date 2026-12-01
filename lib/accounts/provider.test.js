import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({ auth: vi.fn(), read: vi.fn() }));
vi.mock("../../auth", () => ({ auth: sdk.auth }));
vi.mock("./jwt-sessions", () => ({ readIdentitySession: sdk.read, revokeIdentitySession: vi.fn(), revokeAccountSessions: vi.fn() }));
import { verifyIdentity } from "./provider";
import { assertAccountConfiguration } from "./config";
const identity = { userId: "internal-alice", provider: "google", subject: "google-alice", sessionId: "session-a" };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "test-only-secret-at-least-32-characters");
  vi.stubEnv("AUTH_GOOGLE_ID", "test-client"); vi.stubEnv("AUTH_GOOGLE_SECRET", "test-secret");
  vi.stubEnv("AUTH_URL", "http://localhost:3000");
  vi.stubEnv("MONGODB_URI", "mongodb://127.0.0.1:27017/account-provider-test");
  sdk.auth.mockResolvedValue({ user: { id: identity.userId }, identity });
  sdk.read.mockResolvedValue(identity);
});
afterEach(() => vi.unstubAllEnvs());
describe("Auth.js identity boundary", () => {
  it("accepts only decoded identity backed by a live session grant", async () => {
    expect(await verifyIdentity()).toEqual({ provider: "google", subject: "google-alice", sessionId: "session-a" });
    expect(sdk.read).toHaveBeenCalledWith(identity);
    sdk.read.mockResolvedValue(null);
    expect(await verifyIdentity()).toBeNull();
    expect(sdk.read).toHaveBeenCalledTimes(2);
  });
  it("does not use a user ID alone or query the database for guests", async () => {
    sdk.auth.mockResolvedValue({ user: { id: identity.userId } });
    expect(await verifyIdentity()).toBeNull();
    expect(sdk.read).not.toHaveBeenCalled();
  });
  it("fails closed on database failure and missing/weak secrets", async () => {
    sdk.read.mockRejectedValue(new Error("outage"));
    await expect(verifyIdentity()).rejects.toThrow("outage");
    vi.stubEnv("AUTH_SECRET", "weak");
    await expect(verifyIdentity()).rejects.toThrow("not configured");
  });
  it("requires a fixed origin and HTTPS in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_URL", "http://example.com");
    expect(assertAccountConfiguration).toThrow("canonical");
    vi.stubEnv("AUTH_URL", "https://example.com/path");
    expect(assertAccountConfiguration).toThrow("canonical");
    vi.stubEnv("AUTH_URL", "https://example.com");
    expect(assertAccountConfiguration).not.toThrow();
  });
});
