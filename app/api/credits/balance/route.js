import { isAccountsEnabled } from "../../../../lib/accounts/config";
import { NextResponse } from "next/server";

import { getBalance } from "@/lib/credits/credit-service";

export const runtime = "nodejs";

export async function GET() {
  if (isAccountsEnabled()) return NextResponse.json({ enabled: false, balanceMinor: 0, billingStatus: "account_wallets_pending" });
  try {
    return NextResponse.json(await getBalance());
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
