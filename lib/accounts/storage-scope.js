const ACCOUNT_PREFIX = "acct_";
const USER_ID = /^[a-f0-9-]{36}$/;

export function accountStorageScope(userId) {
  if (!USER_ID.test(userId)) throw new Error("Invalid account storage owner.");
  return `${ACCOUNT_PREFIX}${userId}`;
}

export function ownerUserIdForScope(scope) {
  if (typeof scope !== "string" || !scope.startsWith(ACCOUNT_PREFIX)) return null;
  const userId = scope.slice(ACCOUNT_PREFIX.length);
  return USER_ID.test(userId) ? userId : null;
}

export function legacySessionId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value) &&
    !value.startsWith(ACCOUNT_PREFIX) ? value : null;
}
