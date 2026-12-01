import { auth } from "../../auth";
import { assertAccountConfiguration } from "./config";
import { readIdentitySession } from "./jwt-sessions";
export { revokeIdentitySession, revokeAccountSessions } from "./jwt-sessions";

export async function verifyIdentity() {
  assertAccountConfiguration();
  const session = await auth();
  if (!session?.identity) return null;
  // Defense in depth: identity is decoded by Auth.js, then checked against the
  // revocation record on every private request. No browser-supplied ID is trusted.
  const identity = await readIdentitySession(session.identity);
  return identity ? { provider: identity.provider, subject: identity.subject, sessionId: identity.sessionId } : null;
}
