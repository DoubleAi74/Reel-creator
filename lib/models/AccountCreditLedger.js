import mongoose from "mongoose";

import { CREDIT_LEDGER_TYPES } from "./CreditLedger.js";

const integerPenceValidator = {
  validator: Number.isInteger,
  message: "Account ledger money fields must be integer pence.",
};

const accountCreditLedgerSchema = new mongoose.Schema(
  {
    ownerUserId: { type: String, required: true, immutable: true, index: true },
    type: { type: String, enum: CREDIT_LEDGER_TYPES, required: true },
    amountMinor: { type: Number, required: true, validate: integerPenceValidator },
    balanceAfterMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: integerPenceValidator,
    },
    currency: { type: String, enum: ["GBP"], default: "GBP", required: true },
    idempotencyKey: { type: String, required: true, trim: true },
    reason: { type: String, required: true, trim: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now, immutable: true },
  },
  { versionKey: false },
);

accountCreditLedgerSchema.index(
  { ownerUserId: 1, idempotencyKey: 1 },
  { unique: true },
);
accountCreditLedgerSchema.index({ ownerUserId: 1, createdAt: -1 });
accountCreditLedgerSchema.index({ type: 1, createdAt: -1 });

export const AccountCreditLedger =
  mongoose.models.AccountCreditLedger ??
  mongoose.model(
    "AccountCreditLedger",
    accountCreditLedgerSchema,
    "account_credit_ledger",
  );
