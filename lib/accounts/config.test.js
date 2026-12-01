import { describe, expect, it } from "vitest";

import {
  assertAccountConfiguration,
  getAccountConfigurationStatus,
} from "./config.js";

function validEnvironment(overrides = {}) {
  return {
    AUTH_ENABLED: "true",
    AUTH_GOOGLE_ID: "google-client-id",
    AUTH_GOOGLE_SECRET: "google-client-secret",
    AUTH_SECRET: "a".repeat(32),
    AUTH_URL: "https://cross-lang.example/",
    MONGODB_URI: "mongodb://database.example/cross-lang",
    NODE_ENV: "production",
    ...overrides,
  };
}

describe("account configuration readiness", () => {
  it("reports a configured production callback without returning secrets", () => {
    const status = getAccountConfigurationStatus(validEnvironment());

    expect(status).toEqual({
      callbackUrl: "https://cross-lang.example/api/auth/callback/google",
      enabled: true,
      issues: [],
      ready: true,
    });
    expect(JSON.stringify(status)).not.toContain("google-client-secret");
  });

  it("lists every missing launch requirement", () => {
    const status = getAccountConfigurationStatus({ AUTH_ENABLED: "true" });

    expect(status.ready).toBe(false);
    expect(status.issues).toEqual([
      "AUTH_SECRET must contain at least 32 characters",
      "AUTH_GOOGLE_ID is missing",
      "AUTH_GOOGLE_SECRET is missing",
      "AUTH_URL is missing",
      "MONGODB_URI is missing",
    ]);
  });

  it("rejects insecure production origins but permits local HTTP", () => {
    expect(getAccountConfigurationStatus(validEnvironment({ AUTH_URL: "http://cross-lang.example" })).issues)
      .toContain("AUTH_URL must be the canonical application origin");
    expect(getAccountConfigurationStatus(validEnvironment({ AUTH_URL: "http://localhost:3000" })).issues)
      .toEqual([]);
  });

  it("fails closed with actionable configuration names", () => {
    expect(() => assertAccountConfiguration(validEnvironment({ AUTH_GOOGLE_ID: "" })))
      .toThrow("AUTH_GOOGLE_ID is missing");
  });

  it("keeps account mode off in Vercel previews unless explicitly opted in", () => {
    expect(getAccountConfigurationStatus(validEnvironment({ VERCEL_ENV: "preview" })).enabled).toBe(false);
    expect(getAccountConfigurationStatus(validEnvironment({
      PREVIEW_AUTH_ENABLED: "true",
      VERCEL_ENV: "preview",
    })).enabled).toBe(true);
  });

  it("requires a separate production launch opt-in on Vercel", () => {
    expect(getAccountConfigurationStatus(validEnvironment({ VERCEL_ENV: "production" })).enabled).toBe(false);
    expect(getAccountConfigurationStatus(validEnvironment({
      PRODUCTION_AUTH_ENABLED: "true",
      VERCEL_ENV: "production",
    })).enabled).toBe(true);
  });
});
