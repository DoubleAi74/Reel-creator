import { Auth } from "@auth/core";
import { encode } from "next-auth/jwt";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthConfig } from "./auth-config";
import { finalizeAccountDeletion, issueIdentitySession, readIdentitySession, revokeAccountSessions, revokeIdentitySession } from "./jwt-sessions";
import { connectToDatabase, disconnectFromDatabase } from "../db/mongoose";
import { AuthSession } from "../models/AuthSession";
import { UserProfile } from "../models/UserProfile";

let mongo, alice, bob, config;
const secret = "isolated-authjs-test-secret-at-least-32-characters";
const cookieName = "authjs.session-token";
const login = (subject) => issueIdentitySession({ provider: "google", providerAccountId: subject });
const encrypt = (claims, maxAge = 600) => encode({ token: claims, secret, salt: cookieName, maxAge });
const call = (action, { token, csrfCookie = "", body } = {}) => Auth(new Request(`http://localhost/api/auth/${action}`, {
  method: body ? "POST" : "GET",
  headers: { cookie: [token && `${cookieName}=${token}`, csrfCookie].filter(Boolean).join("; "), ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
  ...(body ? { body: new URLSearchParams(body) } : {}),
}), config);
async function csrf() {
  const response = await call("csrf");
  return { csrfToken: (await response.json()).csrfToken, csrfCookie: response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ") };
}
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  vi.stubEnv("MONGODB_URI", mongo.getUri()); vi.stubEnv("MONGODB_DB_NAME", "jwt_test");
  vi.stubEnv("AUTH_SECRET", secret); vi.stubEnv("AUTH_GOOGLE_ID", "test-client"); vi.stubEnv("AUTH_GOOGLE_SECRET", "test-secret");
  await connectToDatabase(); await Promise.all([AuthSession.init(), UserProfile.init()]);
  config = { ...createAuthConfig(), basePath: "/api/auth" };
}, 60000);
afterAll(async () => { await disconnectFromDatabase(); await mongo?.stop(); vi.unstubAllEnvs(); });
beforeEach(async () => {
  await Promise.all([AuthSession.deleteMany({}), UserProfile.deleteMany({})]);
  [alice, bob] = await Promise.all([login("alice"), login("bob")]);
});

describe("real Auth.js encrypted JWT session lifecycle", () => {
  it("decrypts a valid cookie and exposes only explicit session fields", async () => {
    const response = await call("session", { token: await encrypt({ ...alice, email: "private@example.test", access_token: "must-not-leak" }) });
    const session = await response.json();
    expect(session.user).toEqual({ id: alice.userId });
    expect(session.identity.sessionId).toBe(alice.sessionId);
    expect(JSON.stringify(session)).not.toContain("must-not-leak");
    expect(JSON.stringify(session)).not.toContain("private@example.test");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.getSetCookie().some((cookie) => cookie.includes("HttpOnly") && cookie.includes("SameSite=Lax"))).toBe(true);
  });
  it("rejects tampered, expired, unknown and mismatched cookies", async () => {
    const valid = await encrypt(alice);
    const invalid = [valid.slice(0, 50) + (valid[50] === "a" ? "b" : "a") + valid.slice(51), await encrypt(alice, -120), await encrypt({ ...alice, sessionId: crypto.randomUUID() }), await encrypt({ ...alice, userId: bob.userId })];
    for (const token of invalid) expect(await (await call("session", { token })).json()).toBeNull();
  });
  it("does not accept IDs or a raw session record as a credential", async () => {
    expect(await (await call("session", { token: alice.sessionId })).json()).toBeNull();
    expect(await readIdentitySession({ ...alice, subject: "bob" })).toBeNull();
  });
  it("ignores client session updates attempting to take over another account or role", async () => {
    const { csrfToken, csrfCookie } = await csrf();
    const response = await call("session", { token: await encrypt(alice), csrfCookie, body: { csrfToken, data: JSON.stringify({ ...bob, user: { id: bob.userId, role: "operator" } }) } });
    expect((await response.json()).user).toEqual({ id: alice.userId });
    expect((await UserProfile.findById(alice.userId)).role).toBe("user");
  });
  it("revokes copied JWTs on Auth.js sign-out, leaving other sessions valid", async () => {
    const otherDevice = await login("alice");
    const token = await encrypt(alice);
    const { csrfToken, csrfCookie } = await csrf();
    await call("signout", { token, csrfCookie, body: { csrfToken, callbackUrl: "http://localhost/" } });
    expect(await (await call("session", { token })).json()).toBeNull();
    expect(await readIdentitySession(otherDevice)).not.toBeNull();
    expect(await readIdentitySession(bob)).not.toBeNull();
  });
  it("does not revoke a session on a sign-out POST without CSRF proof", async () => {
    await call("signout", { token: await encrypt(alice), body: { csrfToken: "forged" } });
    expect(await readIdentitySession(alice)).not.toBeNull();
  });
  it("enforces absolute expiry even when Auth.js refreshes the cookie", async () => {
    await AuthSession.collection.updateOne({ _id: alice.sessionId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await (await call("session", { token: await encrypt(alice) })).json()).toBeNull();
  });
  it("revokes all sessions for a deleted account and prevents a new login", async () => {
    const second = await login("alice");
    await revokeAccountSessions(alice.userId);
    await UserProfile.updateOne({ _id: alice.userId }, { $set: { status: "deleted" } });
    expect(await readIdentitySession(alice)).toBeNull(); expect(await readIdentitySession(second)).toBeNull();
    expect(await readIdentitySession(bob)).not.toBeNull();
    await expect(login("alice")).rejects.toThrow("unavailable");
  });
  it("atomically completes deletion and rolls back revocation if the tombstone cannot be finalised", async () => {
    await expect(finalizeAccountDeletion(alice.userId)).rejects.toThrow("not been started");
    expect(await readIdentitySession(alice)).not.toBeNull();
    await UserProfile.updateOne({ _id: alice.userId }, { $set: { status: "deleting" } });
    await finalizeAccountDeletion(alice.userId);
    expect(await readIdentitySession(alice)).toBeNull();
    expect((await UserProfile.findById(alice.userId)).status).toBe("deleted");
    expect(await readIdentitySession(bob)).not.toBeNull();
  });
  it("only mints grants from supported OAuth identities and never restores revoked grants", async () => {
    await expect(issueIdentitySession({ provider: "credentials", providerAccountId: "alice" })).rejects.toThrow("Unsupported");
    await revokeIdentitySession(alice.sessionId);
    expect(await config.callbacks.jwt({ token: alice, trigger: "update", session: bob })).toBeNull();
  });
});
