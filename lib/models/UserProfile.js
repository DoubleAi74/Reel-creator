import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

const userProfileSchema = new mongoose.Schema({
  _id: { type: String, default: randomUUID },
  identityProvider: { type: String, required: true, immutable: true },
  identitySubject: { type: String, required: true, immutable: true },
  role: { type: String, enum: ["user", "operator"], default: "user", required: true },
  status: { type: String, enum: ["active", "deleting", "deleted"], default: "active", required: true },
  studyLanguage: { type: String, default: "" },
  explanationLanguage: { type: String, default: "en" },
  deletionRequestedAt: { type: Date, default: null },
  deletedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });

// Identity comes from a verified provider subject, never from an email or a
// caller-supplied user ID. Internal ownership remains independent of the vendor.
userProfileSchema.index({ identityProvider: 1, identitySubject: 1 }, { unique: true });
userProfileSchema.index({ status: 1, updatedAt: 1 });

export const UserProfile = mongoose.models.UserProfile ??
  mongoose.model("UserProfile", userProfileSchema, "user_profiles");
