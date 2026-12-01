import { randomUUID } from "node:crypto";
import { connectToDatabase } from "../db/mongoose";
import { AuthSession } from "../models/AuthSession";
import { UserProfile } from "../models/UserProfile";
import { resolveUserProfile } from "./profiles";

export const SESSION_MAX_AGE = 7 * 24 * 60 * 60;

// Called only after Auth.js has validated the OAuth callback. Never consume
// identity, role or session IDs supplied through the session-update API.
export async function issueIdentitySession(account) {
  if (account?.provider !== "google" || typeof account.providerAccountId !== "string" || !account.providerAccountId) {
    throw new Error("Unsupported sign-in identity.");
  }
  const provider = account.provider;
  const subject = account.providerAccountId;
  const profile = await resolveUserProfile({ provider, subject });
  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE * 1000);
  await AuthSession.init();
  await AuthSession.create({ _id: sessionId, ownerUserId: profile._id, provider, subject, expiresAt });
  return { sub: profile._id, userId: profile._id, provider, subject, sessionId };
}

export async function readIdentitySession(claims) {
  if (!claims || ![claims.userId, claims.provider, claims.subject, claims.sessionId].every((value) => typeof value === "string" && value.length > 0)) return null;
  await connectToDatabase();
  const session = await AuthSession.findOne({
    _id: claims.sessionId, ownerUserId: claims.userId, provider: claims.provider,
    subject: claims.subject, revokedAt: null, expiresAt: { $gt: new Date() },
  }).lean();
  return session ? { userId: session.ownerUserId, provider: session.provider, subject: session.subject, sessionId: session._id, expiresAt: session.expiresAt } : null;
}

export async function revokeIdentitySession(sessionId) {
  if (typeof sessionId !== "string" || !sessionId) return;
  await connectToDatabase();
  await AuthSession.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function revokeAccountSessions(userId) {
  await connectToDatabase();
  await AuthSession.updateMany({ ownerUserId: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function finalizeAccountDeletion(userId) {
  const database = await connectToDatabase();
  const transaction = await database.startSession();
  try {
    // Both records are now ours: atomically revoke every JWT and finish the
    // tombstone so a failed database write cannot strand a cleanup retry.
    await transaction.withTransaction(async () => {
      await AuthSession.updateMany({ ownerUserId: userId, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session: transaction });
      const result = await UserProfile.updateOne({ _id: userId, status: { $in: ["deleting", "deleted"] } }, { $set: {
        status: "deleted", deletedAt: new Date(), studyLanguage: "", explanationLanguage: "",
      } }, { session: transaction });
      if (result.matchedCount !== 1) throw new Error("Account deletion has not been started.");
    });
  } finally { await transaction.endSession(); }
}
