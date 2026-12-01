/**
 * Replays persisted SumUp webhook verification attempts. This does not create
 * payments or trust a webhook payload; it re-fetches the provider checkout.
 * It is deliberately operator-invoked until B06 supplies a deployed worker.
 */
import { connectToDatabase, disconnectFromDatabase, hasMongoUri } from "../lib/db/mongoose.js";
import { verifyPendingWebhookEvents } from "../lib/payments/webhook-verifier.js";
import { loadEnvLocal } from "./load-env-local.mjs";

loadEnvLocal();
if (!hasMongoUri()) {
  console.error("MONGODB_URI is required.");
  process.exit(1);
}

const rawLimit = Number.parseInt(process.argv[2] ?? "25", 10);
const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 25;

try {
  await connectToDatabase();
  const outcomes = await verifyPendingWebhookEvents({ limit });
  console.log(JSON.stringify({ attempted: outcomes.length, outcomes: outcomes.map(({ outcome }) => outcome) }));
} finally {
  await disconnectFromDatabase();
}
