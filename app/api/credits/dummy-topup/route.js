import { NextResponse } from "next/server";

import { isAccountsEnabled } from "@/lib/accounts/config";
import { currentPrincipal } from "@/lib/accounts/request-context";
import {
  applyAccountWalletChange,
  runAccountWalletTransaction,
} from "@/lib/credits/account-wallet";
import { initializeDatabaseIndexes } from "@/lib/db/bootstrap";
import {
  DUMMY_TOP_UP_MINOR,
  isDummyPaymentsEnabled,
} from "@/lib/payments/dummy-payments";
import { withMutationGuard } from "@/lib/security/mutation-guard";

export const runtime = "nodejs";

async function handlePOST(request) {
  if (!isAccountsEnabled() || !isDummyPaymentsEnabled()) {
    return NextResponse.json(
      { error: "dummy_payments_disabled" },
      { status: 404 },
    );
  }

  const principal = currentPrincipal();
  if (!principal) {
    return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId)) {
    return NextResponse.json({ error: "invalid_request_id" }, { status: 400 });
  }

  await initializeDatabaseIndexes();
  const result = await runAccountWalletTransaction((session) =>
    applyAccountWalletChange({
      amountMinor: DUMMY_TOP_UP_MINOR,
      idempotencyKey: `dummy_top_up:${requestId}`,
      metadata: { source: "dummy_button" },
      ownerUserId: principal.userId,
      reason: "Dummy credit button",
      session,
      type: "TOP_UP",
    }),
  );

  return NextResponse.json({
    addedMinor: DUMMY_TOP_UP_MINOR,
    applied: result.applied,
    balanceMinor: result.balance.amountMinor,
    currency: result.balance.currency,
    dummy: true,
  });
}

export const POST = withMutationGuard(handlePOST, {
  limit: 12,
  maxBytes: 4096,
  resource: "dummy-topup",
});
