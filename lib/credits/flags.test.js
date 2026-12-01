import { afterEach, describe, expect, it, vi } from "vitest";

import { isCreditsEnabled } from "./flags.js";

afterEach(() => vi.unstubAllEnvs());

describe("credit feature flags", () => {
  it("honours the normal credit flag outside preview", () => {
    vi.stubEnv("CREDITS_ENABLED", "true");
    expect(isCreditsEnabled()).toBe(true);
  });

  it("fails closed in Vercel previews unless separately opted in", () => {
    vi.stubEnv("CREDITS_ENABLED", "true");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(isCreditsEnabled()).toBe(false);
    vi.stubEnv("PREVIEW_CREDITS_ENABLED", "true");
    expect(isCreditsEnabled()).toBe(true);
  });
});
