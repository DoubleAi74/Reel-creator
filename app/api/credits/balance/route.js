import { isAccountsEnabled } from "../../../../lib/accounts/config";
import {
  currentPrincipal,
  withAccountAccess,
} from "../../../../lib/accounts/request-context";
import { NextResponse } from "next/server";

import { getBalance } from "@/lib/credits/credit-service";
import { isDummyPaymentsEnabled } from "@/lib/payments/dummy-payments";
import { withPrivateNoStore } from "@/lib/security/no-store";

export const runtime = "nodejs";

async function handleGET() {
  try {
    const principal = currentPrincipal();
    const payload = await getBalance({ ownerUserId: principal?.userId ?? null });

    return NextResponse.json({
      ...payload,
      dummyPayments: isAccountsEnabled() && isDummyPaymentsEnabled(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "credits_unavailable",
        message: error instanceof Error ? error.message : "Credits are unavailable.",
      },
      { status: 500 },
    );
  }
}

export const GET = withPrivateNoStore(
  withAccountAccess(handleGET, { required: true }),
);
