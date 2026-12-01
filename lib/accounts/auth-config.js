import Google from "next-auth/providers/google";
import { issueIdentitySession, readIdentitySession, revokeIdentitySession, SESSION_MAX_AGE } from "./jwt-sessions";

export function createAuthConfig() {
  return {
    secret: process.env.AUTH_SECRET,
    trustHost: true, // AUTH_URL is required and fixes the canonical origin.
    providers: [Google({ clientId: process.env.AUTH_GOOGLE_ID, clientSecret: process.env.AUTH_GOOGLE_SECRET })],
    session: { strategy: "jwt", maxAge: SESSION_MAX_AGE },
    pages: { signIn: "/sign-in", error: "/sign-in" },
    callbacks: {
      async jwt({ token, account }) {
        if (account) return issueIdentitySession(account);
        // Do not read the client-controlled `session` update argument.
        return await readIdentitySession(token) ? token : null;
      },
      async session({ session, token }) {
        const identity = await readIdentitySession(token);
        if (!identity) return { expires: session.expires };
        return {
          expires: identity.expiresAt.toISOString(),
          user: { id: identity.userId },
          identity: { provider: identity.provider, subject: identity.subject, userId: identity.userId, sessionId: identity.sessionId },
        };
      },
    },
    events: {
      async signOut(message) { await revokeIdentitySession(message.token?.sessionId); },
    },
    // Provider errors can contain tokens/PII. Log only the error category.
    logger: { error(error) { console.error("Authentication failed:", { kind: error?.type || error?.name || "unknown_error" }); } },
  };
}
