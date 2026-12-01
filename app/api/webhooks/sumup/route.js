import { NextResponse } from "next/server";

import { isCreditsEnabled } from "../../../../lib/credits/flags.js";
import { connectToDatabase } from "../../../../lib/db/mongoose.js";
import { WebhookEvent } from "../../../../lib/models/WebhookEvent.js";
import { verifyPersistedWebhookEvent } from "../../../../lib/payments/webhook-verifier.js";
import { SumUpApiError } from "../../../../lib/payments/sumup-client.js";

export const runtime = "nodejs";

function getWebhookCheckoutId(body) {
  return (
    body?.id ??
    body?.checkout_id ??
    body?.resource_id ??
    body?.payload?.id ??
    body?.checkout?.id ??
    null
  );
}

function getWebhookCheckoutReference(body) {
  return (
    body?.checkout_reference ??
    body?.payload?.checkout_reference ??
    body?.checkout?.checkout_reference ??
    null
  );
}

function getWebhookEventType(body) {
  return body?.event_type ?? body?.type ?? body?.eventType ?? null;
}

function safeWebhookErrorDetails(error) {
  if (error instanceof SumUpApiError) {
    return {
      kind: "sumup_api",
      status: error.status,
    };
  }

  return {
    kind: error?.name ?? "unknown_error",
  };
}

export async function POST(request) {
  // REP-402: ignore webhooks when the credit layer is disabled.
  if (!isCreditsEnabled()) {
    return NextResponse.json({ enabled: false, received: true }, { status: 404 });
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ received: true });
  }

  const checkoutId = getWebhookCheckoutId(body);
  const checkoutReference = getWebhookCheckoutReference(body);
  let webhookEvent = null;

  try {
    await connectToDatabase();

    webhookEvent = await WebhookEvent.create({
      checkoutId,
      checkoutReference,
      eventType: getWebhookEventType(body),
      processingStatus: "PENDING",
      safeErrorCode: null,
    });

    // The acknowledgement only follows a durable claim/verification attempt.
    // Failed provider calls remain reclaimable by the reconciler rather than
    // being abandoned in a request-local promise.
    await verifyPersistedWebhookEvent(webhookEvent._id);

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("POST /api/webhooks/sumup error:", safeWebhookErrorDetails(error));

    return NextResponse.json({ received: true });
  }
}
