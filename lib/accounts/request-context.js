import { AsyncLocalStorage } from "node:async_hooks";
import { NextResponse } from "next/server";
import { isAccountsEnabled } from "./config";
import { AccountAccessError, resolveUserProfile } from "./profiles";
import { accountStorageScope, legacySessionId } from "./storage-scope";

const context = new AsyncLocalStorage();
const activeRequests = new Map();
const deletingAccounts = new Set();
export function blockAccountRequests(userId) {
  deletingAccounts.add(userId);
}
export function activeAccountRequestCount(userId) {
  return activeRequests.get(userId) || 0;
}

export function currentPrincipal() {
  return context.getStore()?.principal ?? null;
}

export function requestSessionId(cookieStore) {
  if (isAccountsEnabled()) return currentPrincipal()?.storageScope ?? null;
  return legacySessionId(cookieStore.get("reel-creator-session")?.value);
}

export function requestViewer(legacyId = "") {
  return currentPrincipal() ?? (isAccountsEnabled() ? null : {
    kind: "legacy-session", sessionId: legacySessionId(legacyId),
  });
}

export async function withAccountRequest(handler, request, args = [], { required = false, deletion = false } = {}) {
  if (!isAccountsEnabled()) return handler(request, ...args);
  if (context.getStore()) {
    if (required && !currentPrincipal()) return NextResponse.json({ error: "sign_in_required", message: "Sign in to continue." }, { status: 401 });
    return handler(request, ...args);
  }
  try {
    const { verifyIdentity } = await import("./provider");
    const identity = await verifyIdentity();
    if (!identity && required) throw new AccountAccessError("sign_in_required", "Sign in to continue.");
    let principal = null;
    if (identity) {
      const profile = await resolveUserProfile(identity, { allowDeleting: deletion });
      // A profile lookup may have started before deletion tombstoned the row.
      // Close that admission race locally; B06 must coordinate across instances.
      if (!deletion && deletingAccounts.has(profile._id)) {
        throw new AccountAccessError("account_unavailable", "This account is unavailable.", 403);
      }
      principal = {
        kind: "user", userId: profile._id, role: profile.role,
        provider: identity.provider, subject: identity.subject,
        identitySessionId: identity.sessionId,
        storageScope: accountStorageScope(profile._id), profile,
      };
    }
    if (principal && !deletion) activeRequests.set(principal.userId, activeAccountRequestCount(principal.userId) + 1);
    try {
      return await context.run({ principal }, () => handler(request, ...args));
    } finally {
      if (principal && !deletion) {
        const remaining = activeAccountRequestCount(principal.userId) - 1;
        if (remaining > 0) activeRequests.set(principal.userId, remaining);
        else activeRequests.delete(principal.userId);
      }
    }
  } catch (error) {
    if (error instanceof AccountAccessError) {
      return NextResponse.json({ error: error.code, message: error.message }, { status: error.status });
    }
    console.error("Account request unavailable:", { kind: error?.name ?? "unknown_error" });
    return NextResponse.json({ error: "account_unavailable", message: "Account access is temporarily unavailable." }, { status: 503 });
  }
}

export function withAccountAccess(handler, options) {
  return (request, ...args) => withAccountRequest(handler, request, args, options);
}
