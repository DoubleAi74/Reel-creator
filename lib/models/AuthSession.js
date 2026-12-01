import mongoose from "mongoose";

// JWTs remain the browser credentials. This record makes them revocable before
// expiry and imposes an absolute lifetime even when Auth.js rotates a cookie.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  ownerUserId: { type: String, required: true, immutable: true, index: true },
  provider: { type: String, required: true, immutable: true },
  subject: { type: String, required: true, immutable: true },
  expiresAt: { type: Date, required: true, immutable: true },
  revokedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AuthSession = mongoose.models.AuthSession ?? mongoose.model("AuthSession", schema, "auth_sessions");
