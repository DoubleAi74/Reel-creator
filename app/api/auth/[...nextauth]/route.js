import { NextResponse } from "next/server";
import { handlers } from "../../../../auth";
import { assertAccountConfiguration, isAccountsEnabled } from "../../../../lib/accounts/config";
export const runtime = "nodejs";

function enabledHandler(method) {
  return async (request) => {
    if (!isAccountsEnabled()) return NextResponse.json({ error: "accounts_disabled" }, { status: 404 });
    try { assertAccountConfiguration(); }
    catch { return NextResponse.json({ error: "account_unavailable" }, { status: 503 }); }
    // Auth.js validates its own OAuth PKCE and sign-in/out CSRF tokens.
    return handlers[method](request);
  };
}
export const GET = enabledHandler("GET");
export const POST = enabledHandler("POST");
