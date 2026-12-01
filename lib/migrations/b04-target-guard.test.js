import { describe, expect, it } from "vitest";

import { buildB04TargetContext } from "./b04-target-guard.js";

const staging = {
  configuredDatabase: "reel_creator_staging",
  configuredEnvironment: "staging",
  expectedDatabase: "reel_creator_staging",
  requestedEnvironment: "staging",
};

describe("B04 audit target guard", () => {
  it("returns only redacted target evidence when labels match", () => {
    const target = buildB04TargetContext({
      ...staging,
      configuredBucket: "private-staging-audio",
      expectedBucket: "private-staging-audio",
      includeR2: true,
    });

    expect(target).toMatchObject({
      environment: "staging",
      objectStorage: { scanRequested: true },
      rawIdentifiersIncluded: false,
      targetGuardPassed: true,
    });
    expect(target.databaseRef).toMatch(/^[a-f0-9]{16}$/);
    expect(target.objectStorage.bucketRef).toMatch(/^[a-f0-9]{16}$/);
    expect(JSON.stringify(target)).not.toContain("reel_creator_staging");
    expect(JSON.stringify(target)).not.toContain("private-staging-audio");
  });

  it.each([
    [{ ...staging, configuredEnvironment: "production" }, /environments do not match/],
    [{ ...staging, configuredDatabase: "reel_creator" }, /database names do not match/],
    [{ ...staging, configuredEnvironment: "" }, /B04_DATA_ENVIRONMENT is required/],
    [{ ...staging, requestedEnvironment: "development" }, /must be staging or production/],
  ])("fails closed before connection for an unapproved target", (input, message) => {
    expect(() => buildB04TargetContext(input)).toThrow(message);
  });

  it("requires an exact bucket match only when object storage is requested", () => {
    expect(() => buildB04TargetContext({
      ...staging,
      configuredBucket: "production-audio",
      expectedBucket: "staging-audio",
      includeR2: true,
    })).toThrow(/bucket names do not match/);

    expect(buildB04TargetContext({ ...staging, includeR2: false }).objectStorage).toEqual({
      bucketRef: null,
      scanRequested: false,
    });
  });
});
