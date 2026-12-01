import { NextResponse } from "next/server";
import { isAccountsEnabled } from "../../../lib/accounts/config";
import { currentPrincipal, withAccountAccess } from "../../../lib/accounts/request-context";
import { normalizePreferences, publicProfile } from "../../../lib/accounts/profiles";
import { UserProfile } from "../../../lib/models/UserProfile";
import { withMutationGuard } from "../../../lib/security/mutation-guard";
import { deleteAccount } from "../../../lib/accounts/delete-account";

export const runtime = "nodejs";
const disabled = () => NextResponse.json({ error: "accounts_disabled" }, { status: 404 });
export const GET = withAccountAccess(async () => {
  if (!isAccountsEnabled()) return disabled();
  return NextResponse.json({ profile: publicProfile(currentPrincipal().profile) }, { headers: { "Cache-Control": "private, no-store" } });
}, { required: true });

export const PATCH = withMutationGuard(async (request) => {
  if (!isAccountsEnabled()) return disabled();
  let changes;
  try { changes = normalizePreferences(await request.json()); }
  catch { return NextResponse.json({ error: "invalid_preferences", message: "Choose valid study and explanation languages." }, { status: 400 }); }
  const profile = await UserProfile.findOneAndUpdate({ _id: currentPrincipal().userId, status: "active" }, { $set: changes }, { returnDocument: "after", runValidators: true }).lean();
  if (!profile) return NextResponse.json({ error: "account_unavailable" }, { status: 403 });
  return NextResponse.json({ profile: publicProfile(profile) });
}, { resource: "account-preferences", maxBytes: 4096 });

// The deletion context admits a tombstoned account only to retry its own cleanup.
export const DELETE = withAccountAccess(withMutationGuard(async () => {
  if (!isAccountsEnabled()) return disabled();
  await deleteAccount(currentPrincipal());
  return NextResponse.json({ deleted: true });
}, { resource: "account-deletion", limit: 5, maxBytes: 4096 }), { required: true, deletion: true });
