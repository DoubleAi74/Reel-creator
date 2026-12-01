import { randomUUID } from "node:crypto";
import { connectToDatabase } from "../db/mongoose.js";
import { UserProfile } from "../models/UserProfile.js";

export class AccountAccessError extends Error {
  constructor(code, message, status = 401) {
    super(message);
    this.name = "AccountAccessError";
    this.code = code;
    this.status = status;
  }
}

export function assertActiveProfile(profile) {
  if (!profile || profile.status !== "active") {
    throw new AccountAccessError("account_unavailable", "This account is unavailable.", 403);
  }
  return profile;
}

export async function resolveUserProfile({ provider, subject }, { allowDeleting = false } = {}) {
  if (typeof provider !== "string" || !provider || typeof subject !== "string" || !subject) {
    throw new AccountAccessError("sign_in_required", "Sign in to continue.");
  }
  await connectToDatabase();
  await UserProfile.init();
  const identity = { identityProvider: provider, identitySubject: subject };
  let profile;
  try {
    profile = await UserProfile.findOneAndUpdate(identity, { $setOnInsert: {
      _id: randomUUID(), ...identity, role: "user", status: "active",
    } }, { upsert: true, returnDocument: "after", runValidators: true }).lean();
  } catch (error) {
    if (error?.code !== 11000) throw error;
    profile = await UserProfile.findOne(identity).lean();
  }
  if (allowDeleting && profile?.status === "deleting") return profile;
  return assertActiveProfile(profile);
}

function normalizeLanguage(value, { allowEmpty = false } = {}) {
  if (allowEmpty && value === "") return "";
  if (typeof value !== "string" || value.length > 48) throw new Error("Choose a valid language.");
  try {
    return new Intl.Locale(value).toString();
  } catch {
    throw new Error("Choose a valid language.");
  }
}

export function normalizePreferences(payload) {
  const preferences = {};
  if (Object.hasOwn(payload ?? {}, "studyLanguage")) {
    preferences.studyLanguage = normalizeLanguage(payload.studyLanguage, { allowEmpty: true });
  }
  if (Object.hasOwn(payload ?? {}, "explanationLanguage")) {
    preferences.explanationLanguage = normalizeLanguage(payload.explanationLanguage);
  }
  // Role, provider identity, ownership and account state are never self-editable.
  return preferences;
}

export function publicProfile(profile) {
  return {
    userId: profile._id,
    role: profile.role,
    studyLanguage: profile.studyLanguage,
    explanationLanguage: profile.explanationLanguage,
  };
}
