import { createHash } from "node:crypto";

const ALLOWED_ENVIRONMENTS = new Set(["staging", "production"]);

function reference(value) {
  return createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
}

function requiredText(value, label) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) throw new Error(`${label} is required before any database connection.`);
  return normalized;
}

export function buildB04TargetContext({
  configuredBucket,
  configuredDatabase,
  configuredEnvironment,
  expectedBucket,
  expectedDatabase,
  includeR2 = false,
  requestedEnvironment,
} = {}) {
  const requested = requiredText(requestedEnvironment, "--environment").toLowerCase();
  if (!ALLOWED_ENVIRONMENTS.has(requested)) {
    throw new Error("--environment must be staging or production.");
  }

  const configured = requiredText(configuredEnvironment, "B04_DATA_ENVIRONMENT").toLowerCase();
  if (!ALLOWED_ENVIRONMENTS.has(configured)) {
    throw new Error("B04_DATA_ENVIRONMENT must be staging or production.");
  }
  if (requested !== configured) {
    throw new Error("Requested and configured B04 data environments do not match.");
  }

  const actualDatabase = requiredText(configuredDatabase, "configured database name");
  const approvedDatabase = requiredText(expectedDatabase, "B04_EXPECTED_DATABASE_NAME");
  if (actualDatabase !== approvedDatabase) {
    throw new Error("Configured and expected B04 database names do not match.");
  }

  let bucketRef = null;
  if (includeR2) {
    const actualBucket = requiredText(configuredBucket, "R2_BUCKET_NAME");
    const approvedBucket = requiredText(expectedBucket, "B04_EXPECTED_R2_BUCKET_NAME");
    if (actualBucket !== approvedBucket) {
      throw new Error("Configured and expected B04 R2 bucket names do not match.");
    }
    bucketRef = reference(actualBucket);
  }

  return {
    environment: requested,
    databaseRef: reference(actualDatabase),
    objectStorage: { bucketRef, scanRequested: includeR2 },
    rawIdentifiersIncluded: false,
    targetGuardPassed: true,
  };
}
