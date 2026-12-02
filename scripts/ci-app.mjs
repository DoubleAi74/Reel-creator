import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const mode = process.argv[2];
if (!["build", "start", "start-auth"].includes(mode)) throw new Error("Use build, start or start-auth.");
const port = mode === "start-auth" ? process.env.CI_AUTH_PORT || "3101" : process.env.CI_APP_PORT || "3100";
const temp = await mkdtemp(path.join(os.tmpdir(), "cross-lang-ci-"));
// Explicit blanks override .env.local: CI/smoke cannot reach production services.
const env = {
  ...process.env,
  NEXT_DIST_DIR: ".next-ci",
  NEXT_TELEMETRY_DISABLED: "1",
  CREDITS_ENABLED: "false",
  AUTH_ENABLED: "false",
  AUTH_SECRET: "",
  AUTH_GOOGLE_ID: "",
  AUTH_GOOGLE_SECRET: "",
  AUTH_URL: "",
  OPENAI_API_KEY: "",
  RAPIDAPI_YOUTUBE_MP3_KEY: "",
  MONGODB_URI: "",
  R2_ENABLED: "false",
  R2_SESSION_ASSETS: "false",
  R2_ACCESS_KEY_ID: "",
  R2_SECRET_ACCESS_KEY: "",
  SUMUP_API_KEY: "",
  APP_ORIGIN: `http://127.0.0.1:${port}`,
  ASSET_READ_SECRET: "isolated-ci-only-never-use-this-key-in-production",
  TMP_DIR: path.join(temp, "assets"),
  YT_MP3_TMP_DIR: path.join(temp, "conversion"),
};
let mongo;
if (mode === "start-auth") {
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  const { default: mongoose } = await import("mongoose");
  const { AUTH_TEST_SECRET, AUTH_TEST_USERS } = await import("../tests/fixtures/auth-sessions.mjs");
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  Object.assign(env, {
    AUTH_ENABLED: "true", AUTH_SECRET: AUTH_TEST_SECRET, AUTH_URL: env.APP_ORIGIN,
    AUTH_GOOGLE_ID: "isolated-ci-google-client", AUTH_GOOGLE_SECRET: "isolated-ci-google-secret",
    CREDITS_ENABLED: "true", DUMMY_PAYMENTS_ENABLED: "true",
    MONGODB_URI: mongo.getUri(), MONGODB_DB_NAME: "auth_browser_smoke",
  });
  const connection = await mongoose.createConnection(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME }).asPromise();
  try {
    for (const user of Object.values(AUTH_TEST_USERS)) {
      await connection.collection("user_profiles").updateOne({ _id: user.userId }, { $setOnInsert: {
        identityProvider: user.provider, identitySubject: user.subject, role: "user", status: "active",
        studyLanguage: "", explanationLanguage: "en", createdAt: new Date(), updatedAt: new Date(),
      } }, { upsert: true });
      await connection.collection("auth_sessions").insertOne({
        _id: user.sessionId, ownerUserId: user.userId, provider: user.provider, subject: user.subject,
        revokedAt: null, expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
    }
  } finally { await connection.close(); }
}
const args = mode === "build" ? ["build", "--webpack"] : ["start", "--hostname", "127.0.0.1", "--port", port];
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", ...args], { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", async (code) => {
  await mongo?.stop();
  await rm(temp, { force: true, recursive: true });
  process.exit(code ?? 1);
});
