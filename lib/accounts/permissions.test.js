import { describe, expect, it } from "vitest";
import { canReadLesson, isOperator, lessonVisibilityFilter, ownershipFilter, ownsResource } from "./permissions";
import { assertActiveProfile, normalizePreferences } from "./profiles";
const alice = { kind: "user", userId: "alice", role: "user" };
const bob = { kind: "user", userId: "bob", role: "user" };
const lesson = { ownerUserId: "alice", saved: true, public: false, userTitled: false };

describe("account ownership", () => {
  it("allows the same verified account across devices and denies other identities", () => {
    expect(ownsResource(lesson, { ...alice, sessionId: "device-one" })).toBe(true);
    expect(ownsResource(lesson, { ...alice, sessionId: "device-two" })).toBe(true);
    expect(ownsResource(lesson, bob)).toBe(false);
    expect(ownsResource(lesson, { userId: "alice" })).toBe(false);
    expect(ownsResource(lesson, null)).toBe(false);
  });
  it("does not turn public reading or operator status into ownership", () => {
    const shared = { ...lesson, public: true, userTitled: true };
    expect(canReadLesson(shared, bob)).toBe(true);
    expect(canReadLesson(shared, null)).toBe(true);
    expect(ownsResource(shared, bob)).toBe(false);
    expect(ownsResource(shared, { ...bob, role: "operator" })).toBe(false);
    expect(canReadLesson({ ...shared, deletedAt: new Date() }, alice)).toBe(false);
  });
  it("never claims legacy resources on account sign-in or falls back to a session for account data", () => {
    const legacy = { ownerScope: { type: "session", sessionId: "old-browser" } };
    expect(ownsResource(legacy, { ...alice, sessionId: "old-browser" })).toBe(false);
    const browser = { kind: "legacy-session", sessionId: "old-browser" };
    expect(ownsResource(legacy, browser)).toBe(true);
    expect(ownsResource({ ...legacy, ownerUserId: "alice" }, browser)).toBe(false);
    expect(ownershipFilter(browser)).toMatchObject({ ownerUserId: null });
  });
  it("fails closed for anonymous queries and limits operators to an explicit server role", () => {
    expect(ownershipFilter(null)).toEqual({ _id: { $exists: false } });
    expect(lessonVisibilityFilter(alice)).toEqual({ $or: [{ $or: [{ visibility: "public" }, { visibility: { $exists: false }, public: true, userTitled: true }] }, { ownerUserId: "alice" }] });
    expect(isOperator({ ...alice, role: "operator" })).toBe(true);
    expect(isOperator({ kind: "legacy-session", role: "operator" })).toBe(false);
  });
});

describe("account profiles", () => {
  it("accepts language preferences without accepting privilege or identity changes", () => {
    expect(normalizePreferences({ studyLanguage: "zh-hans", explanationLanguage: "en-GB", role: "operator", userId: "bob", status: "active" }))
      .toEqual({ studyLanguage: "zh-Hans", explanationLanguage: "en-GB" });
    expect(() => normalizePreferences({ explanationLanguage: "" })).toThrow();
    expect(() => normalizePreferences({ studyLanguage: { $ne: null } })).toThrow();
  });
  it.each(["deleting", "deleted", undefined])("denies profiles in state %s", (status) => {
    expect(() => assertActiveProfile({ status })).toThrow("unavailable");
  });
});
