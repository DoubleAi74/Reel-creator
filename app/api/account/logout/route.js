import { NextResponse } from "next/server";
import { isAccountsEnabled } from "../../../../lib/accounts/config";
import { currentPrincipal } from "../../../../lib/accounts/request-context";
import { revokeIdentitySession } from "../../../../lib/accounts/provider";
import { withMutationGuard, SESSION_COOKIE_OPTIONS } from "../../../../lib/security/mutation-guard";

export const POST = withMutationGuard(async () => {
  if (!isAccountsEnabled()) return NextResponse.json({ error: "accounts_disabled" }, { status: 404 });
  await revokeIdentitySession(currentPrincipal().identitySessionId);
  const response = NextResponse.json({ signedOut: true });
  response.cookies.set("reel-creator-session", "", { ...SESSION_COOKIE_OPTIONS, maxAge: 0 });
  response.cookies.set("rc_gen_unlock", "", { ...SESSION_COOKIE_OPTIONS, maxAge: 0 });
  return response;
}, { resource: "account-logout", maxBytes: 4096 });
