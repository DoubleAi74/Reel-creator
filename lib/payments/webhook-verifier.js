import { PaymentOrder } from "../models/PaymentOrder.js";
import { WebhookEvent } from "../models/WebhookEvent.js";
import { refreshPaymentOrderFromSumUp } from "./payment-verification.js";

const DEFAULT_LEASE_MS = 60_000;

function safeErrorCode(error) {
  const name = error?.name;

  if (name === "SumUpApiError") return "sumup_api";
  if (name === "ValidationError") return "validation";
  return "verification_error";
}

function terminalStatusFor(result) {
  if (result.verification?.ok) return { processingStatus: "VERIFIED_PAID", safeErrorCode: null };

  return {
    processingStatus: "MATCHED",
    safeErrorCode: result.verification?.failures?.includes("status")
      ? "CHECKOUT_NOT_PAID"
      : "VERIFICATION_MISMATCH",
  };
}

/**
 * Claims one persisted webhook event before asking the provider about it. The
 * event remains retryable after a process crash because its lease expires; no
 * credit decision is based on an untrusted webhook body.
 */
export async function claimWebhookEvent(eventId, { now = new Date(), leaseMs = DEFAULT_LEASE_MS } = {}) {
  const leaseExpiresAt = new Date(now.getTime() + leaseMs);

  return WebhookEvent.findOneAndUpdate(
    {
      _id: eventId,
      $or: [
        { processingStatus: "PENDING" },
        { processingStatus: "ERROR", leaseExpiresAt: { $lte: now } },
        { processingStatus: "PROCESSING", leaseExpiresAt: { $lte: now } },
      ],
    },
    {
      $inc: { attemptCount: 1 },
      $set: { leaseExpiresAt, processingStatus: "PROCESSING", safeErrorCode: null },
    },
    { returnDocument: "after" },
  ).lean();
}

export async function verifyPersistedWebhookEvent(eventId, options = {}) {
  const claimed = await claimWebhookEvent(eventId, options);

  if (!claimed) return { claimed: false, outcome: "already_handled" };

  if (!claimed.checkoutId && !claimed.checkoutReference) {
    await WebhookEvent.findByIdAndUpdate(claimed._id, {
      $set: {
        leaseExpiresAt: null,
        processedAt: new Date(),
        processingStatus: "IGNORED",
        safeErrorCode: "MISSING_IDENTIFIER",
      },
    });
    return { claimed: true, outcome: "ignored" };
  }

  try {
    const order = await PaymentOrder.findOne(
      claimed.checkoutId
        ? { sumupCheckoutId: claimed.checkoutId }
        : { sumupCheckoutReference: claimed.checkoutReference },
    ).lean();

    if (!order) {
      await WebhookEvent.findByIdAndUpdate(claimed._id, {
        $set: {
          leaseExpiresAt: null,
          processedAt: new Date(),
          processingStatus: "IGNORED",
          safeErrorCode: "UNKNOWN_CHECKOUT",
        },
      });
      return { claimed: true, outcome: "unknown_checkout" };
    }

    const result = await refreshPaymentOrderFromSumUp(order);
    await WebhookEvent.findByIdAndUpdate(claimed._id, {
      $set: {
        ...terminalStatusFor(result),
        leaseExpiresAt: null,
        paymentOrderId: order._id,
        processedAt: new Date(),
      },
    });

    return { claimed: true, outcome: result.verification.ok ? "verified" : "not_paid", result };
  } catch (error) {
    // Leave a durable retry record. A later reconciler can reclaim it only
    // after the lease expires; never acknowledge provider success locally.
    await WebhookEvent.findByIdAndUpdate(claimed._id, {
      $set: {
        leaseExpiresAt: new Date(),
        processingStatus: "ERROR",
        safeErrorCode: safeErrorCode(error),
      },
    }).catch(() => {});
    throw error;
  }
}

export async function verifyPendingWebhookEvents({ limit = 25, now = new Date() } = {}) {
  const safeLimit = Math.min(Math.max(Number.isInteger(limit) ? limit : 25, 1), 100);
  const candidates = await WebhookEvent.find({
    $or: [
      { processingStatus: "PENDING" },
      { processingStatus: "ERROR", leaseExpiresAt: { $lte: now } },
      { processingStatus: "PROCESSING", leaseExpiresAt: { $lte: now } },
    ],
  })
    .sort({ createdAt: 1 })
    .limit(safeLimit)
    .select({ _id: 1 })
    .lean();

  const outcomes = [];
  for (const candidate of candidates) {
    try {
      outcomes.push(await verifyPersistedWebhookEvent(candidate._id, { now }));
    } catch {
      outcomes.push({ claimed: true, outcome: "error" });
    }
  }
  return outcomes;
}
