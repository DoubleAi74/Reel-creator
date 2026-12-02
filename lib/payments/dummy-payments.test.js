import { describe, expect, it } from "vitest";

import {
  DUMMY_TOP_UP_MINOR,
  isDummyPaymentsEnabled,
} from "./dummy-payments.js";

describe("dummy payment flags", () => {
  it("uses a fixed five-pound demo top-up", () => {
    expect(DUMMY_TOP_UP_MINOR).toBe(500);
  });

  it("is opt-in and requires an additional hosted-environment guard", () => {
    expect(isDummyPaymentsEnabled({})).toBe(false);
    expect(isDummyPaymentsEnabled({ DUMMY_PAYMENTS_ENABLED: "true" })).toBe(true);
    expect(
      isDummyPaymentsEnabled({
        DUMMY_PAYMENTS_ENABLED: "true",
        VERCEL_ENV: "preview",
      }),
    ).toBe(false);
    expect(
      isDummyPaymentsEnabled({
        DUMMY_PAYMENTS_ENABLED: "true",
        PREVIEW_DUMMY_PAYMENTS_ENABLED: "true",
        VERCEL_ENV: "preview",
      }),
    ).toBe(true);
    expect(
      isDummyPaymentsEnabled({
        DUMMY_PAYMENTS_ENABLED: "true",
        VERCEL_ENV: "production",
      }),
    ).toBe(false);
    expect(
      isDummyPaymentsEnabled({
        DUMMY_PAYMENTS_ENABLED: "true",
        PRODUCTION_DUMMY_PAYMENTS_ENABLED: "true",
        VERCEL_ENV: "production",
      }),
    ).toBe(true);
  });
});
