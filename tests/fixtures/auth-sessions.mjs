// Disposable CI identities only. Never use this signing secret in a deployment.
export const AUTH_TEST_SECRET = "isolated-ci-authjs-secret-never-use-in-production";
export const AUTH_TEST_USERS = {
  publisher: { userId: "c3333333-3333-4333-8333-333333333333", provider: "google", subject: "ci-publisher", sessionId: "ci-publisher-device-one" },
  reader: { userId: "d4444444-4444-4444-8444-444444444444", provider: "google", subject: "ci-reader", sessionId: "ci-reader-device-one" },
  alice: { userId: "a1111111-1111-4111-8111-111111111111", provider: "google", subject: "ci-alice", sessionId: "ci-alice-device-one" },
  aliceSecond: { userId: "a1111111-1111-4111-8111-111111111111", provider: "google", subject: "ci-alice", sessionId: "ci-alice-device-two" },
  bob: { userId: "b2222222-2222-4222-8222-222222222222", provider: "google", subject: "ci-bob", sessionId: "ci-bob-device-one" },
};
