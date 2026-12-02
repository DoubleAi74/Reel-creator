import mongoose from "mongoose";

const accountBalanceSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true, immutable: true },
    amountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Account balance must be integer pence.",
      },
    },
    currency: { type: String, enum: ["GBP"], default: "GBP", required: true },
    updatedAt: { type: Date, default: Date.now, required: true },
  },
  { versionKey: false },
);

export const AccountBalance =
  mongoose.models.AccountBalance ??
  mongoose.model("AccountBalance", accountBalanceSchema, "account_balances");
