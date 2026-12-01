import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildB04Inventory, buildB04MigrationPlan } from "../lib/migrations/b04-legacy-audit.js";
import { buildB04TargetContext } from "../lib/migrations/b04-target-guard.js";
import {
  connectToDatabase,
  disconnectFromDatabase,
  getConfiguredDatabaseName,
  hasMongoUri,
} from "../lib/db/mongoose.js";
import { Balance } from "../lib/models/Balance.js";
import { CreditLedger } from "../lib/models/CreditLedger.js";
import { Generation } from "../lib/models/Generation.js";
import { PaymentOrder } from "../lib/models/PaymentOrder.js";
import { RefundRecord } from "../lib/models/RefundRecord.js";
import { UsageRecord } from "../lib/models/UsageRecord.js";
import { UserProfile } from "../lib/models/UserProfile.js";
import { WebhookEvent } from "../lib/models/WebhookEvent.js";
import { isR2Enabled } from "../lib/r2/r2-env.js";
import { listR2KeysByPrefix } from "../lib/r2/r2-client.js";
import { loadEnvLocal } from "./load-env-local.mjs";

function option(name) {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length) ?? null;
}

function positiveInteger(name, fallback) {
  const value = option(name);
  if (value == null) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
    throw new Error(`--${name} must be an integer from 1 to 1000.`);
  }
  return parsed;
}

function printHelp() {
  console.log(`Usage:
  npm run b04:legacy-audit -- inventory --environment=staging [--include-r2] [--r2-limit=1000] [--output=path]
  npm run b04:legacy-audit -- plan --environment=staging [--mapping=path] [--backup-id=id] [--batch-size=100] [--output=path]

Both modes are read-only. There is intentionally no apply mode.

inventory reports redacted counts, relationship gaps, visibility/ownership classes,
project versions and optional R2 generation/session-asset reconciliation.

plan emits redacted, idempotent mutation descriptions and rollback requirements. A mapping file is:
  { "ownershipMappings": [{ "sessionId": "...", "userId": "..." }] }

Mapping files contain credentials/identifiers: keep them outside source control.
The report is deliberately non-executable: it hashes identifiers and never includes lesson
text, titles, mapping values, document IDs or raw object keys.
Required env: MONGODB_URI, B04_DATA_ENVIRONMENT and B04_EXPECTED_DATABASE_NAME.
--include-r2 additionally requires enabled R2 credentials and B04_EXPECTED_R2_BUCKET_NAME.`);
}

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  printHelp();
  process.exit(0);
}

const mode = process.argv[2] || "inventory";
if (!["inventory", "plan"].includes(mode)) throw new Error("Mode must be inventory or plan.");
loadEnvLocal();
if (!hasMongoUri()) throw new Error("MONGODB_URI is required. No database was read.");
const includeR2 = mode === "inventory" && process.argv.includes("--include-r2");
const target = buildB04TargetContext({
  configuredBucket: process.env.R2_BUCKET_NAME,
  configuredDatabase: getConfiguredDatabaseName(),
  configuredEnvironment: process.env.B04_DATA_ENVIRONMENT,
  expectedBucket: process.env.B04_EXPECTED_R2_BUCKET_NAME,
  expectedDatabase: process.env.B04_EXPECTED_DATABASE_NAME,
  includeR2,
  requestedEnvironment: option("environment"),
});

let report;
try {
  await connectToDatabase();
  const [balances, creditLedgers, generations, paymentOrders, refunds, usageRecords, userProfiles, webhookEvents] =
    await Promise.all([
      Balance.find({}).lean(), CreditLedger.find({}).lean(), Generation.find({}).lean(),
      PaymentOrder.find({}).lean(), RefundRecord.find({}).lean(), UsageRecord.find({}).lean(),
      UserProfile.find({}).lean(), WebhookEvent.find({}).lean(),
    ]);

  if (mode === "inventory") {
    if (includeR2 && !isR2Enabled()) throw new Error("--include-r2 requires R2_ENABLED=true and private credentials.");
    const r2Limit = positiveInteger("r2-limit", 1000);
    const [r2GenerationKeys, r2SessionKeys] = includeR2
      ? await Promise.all([
        listR2KeysByPrefix({ prefix: "generations/", totalLimit: r2Limit }),
        listR2KeysByPrefix({ prefix: "session-assets/", totalLimit: r2Limit }),
      ])
      : [null, null];
    report = buildB04Inventory({
      balances, creditLedgers, generations, paymentOrders, refunds, usageRecords,
      userProfiles, webhookEvents, r2GenerationKeys, r2SessionKeys, r2ScanLimit: r2Limit,
    });
  } else {
    const mappingPath = option("mapping");
    const mappings = mappingPath
      ? JSON.parse(await readFile(path.resolve(mappingPath), "utf8")).ownershipMappings
      : [];
    report = buildB04MigrationPlan({
      generations,
      ownershipMappings: mappings,
      userProfiles,
      backupId: option("backup-id"),
      batchSize: positiveInteger("batch-size", 100),
    });
  }
} finally {
  await disconnectFromDatabase();
}

report.target = target;

const json = `${JSON.stringify(report, null, 2)}\n`;
const output = option("output");
if (output) {
  const outputPath = path.resolve(output);
  await writeFile(outputPath, json, { encoding: "utf8", flag: "wx", mode: 0o600 });
  console.error(`Wrote read-only ${mode} report to ${outputPath}`);
} else {
  process.stdout.write(json);
}
