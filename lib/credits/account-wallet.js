import mongoose from "mongoose";

import { connectToDatabase } from "../db/mongoose.js";
import { AccountBalance } from "../models/AccountBalance.js";
import { AccountCreditLedger } from "../models/AccountCreditLedger.js";

const USER_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function requireOwnerUserId(ownerUserId) {
  if (typeof ownerUserId !== "string" || !USER_ID.test(ownerUserId)) {
    throw new Error("A valid account owner is required for this wallet operation.");
  }
  return ownerUserId;
}

function normalizeForStableJson(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeForStableJson(item));
  }
  if (value && typeof value === "object" && value.constructor === Object) {
    return Object.keys(value)
      .sort()
      .reduce((normalized, key) => {
        normalized[key] = normalizeForStableJson(value[key]);
        return normalized;
      }, {});
  }
  return value;
}

function stableJsonStringify(value) {
  return JSON.stringify(normalizeForStableJson(value ?? {}));
}

function staticLedgerMetadata(metadata) {
  const { settlementMode: _settlementMode, writeOffMinor: _writeOffMinor, ...rest } =
    metadata ?? {};
  return rest;
}

function assertReplayMatches(existing, input) {
  const expectedMetadata = {
    ...input.metadata,
    requestedAmountMinor: input.amountMinor,
  };
  if (
    existing.type !== input.type ||
    existing.reason !== input.reason ||
    (existing.metadata?.settlementMode === "clamp") !== (input.mode === "clamp") ||
    stableJsonStringify(staticLedgerMetadata(existing.metadata)) !==
      stableJsonStringify(expectedMetadata)
  ) {
    const error = new Error("Account wallet replay does not match the original operation.");
    error.code = "ACCOUNT_WALLET_REPLAY_DIVERGENCE";
    throw error;
  }
}

export async function ensureAccountBalance(ownerUserId, { session = null } = {}) {
  const owner = requireOwnerUserId(ownerUserId);
  await connectToDatabase();

  return AccountBalance.findOneAndUpdate(
    { _id: owner },
    {
      $setOnInsert: {
        _id: owner,
        amountMinor: 0,
        currency: "GBP",
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after", session, upsert: true },
  ).lean();
}

export async function getAccountBalance(ownerUserId) {
  return ensureAccountBalance(ownerUserId);
}

export async function applyAccountWalletChange({
  amountMinor,
  idempotencyKey,
  metadata = {},
  mode = "reject",
  ownerUserId,
  reason,
  session,
  type,
}) {
  const owner = requireOwnerUserId(ownerUserId);
  if (!session?.inTransaction?.()) {
    throw new Error("Account wallet changes require a MongoDB transaction.");
  }
  if (!Number.isInteger(amountMinor) || amountMinor === 0) {
    throw new Error("Account wallet amount must be non-zero integer pence.");
  }
  if (typeof idempotencyKey !== "string" || !idempotencyKey.trim()) {
    throw new Error("Account wallet idempotency key is required.");
  }
  if (typeof reason !== "string" || !reason.trim()) {
    throw new Error("Account wallet reason is required.");
  }
  if (!["reject", "clamp"].includes(mode) || (mode === "clamp" && amountMinor > 0)) {
    throw new Error("Unsupported account wallet settlement mode.");
  }

  const existing = await AccountCreditLedger.findOne({
    ownerUserId: owner,
    idempotencyKey,
  }).session(session).lean();
  if (existing) {
    assertReplayMatches(existing, { amountMinor, metadata, mode, reason, type });
    const balance = await ensureAccountBalance(owner, { session });
    return {
      applied: false,
      balance,
      debitMinor: Math.max(0, -existing.amountMinor),
      ledger: existing,
      writeOffMinor: existing.metadata?.writeOffMinor ?? 0,
    };
  }

  const balance = await ensureAccountBalance(owner, { session });
  const requestedDebitMinor = Math.max(0, -amountMinor);
  const debitMinor =
    mode === "clamp"
      ? Math.min(requestedDebitMinor, balance.amountMinor)
      : requestedDebitMinor;
  if (mode === "reject" && requestedDebitMinor > balance.amountMinor) {
    const error = new Error("Insufficient account credit balance.");
    error.code = "INSUFFICIENT_BALANCE";
    throw error;
  }

  const appliedAmountMinor = amountMinor < 0 ? -debitMinor : amountMinor;
  const balanceAfterMinor = balance.amountMinor + appliedAmountMinor;
  const writeOffMinor = requestedDebitMinor - debitMinor;
  const [ledger] = await AccountCreditLedger.create(
    [{
      amountMinor: appliedAmountMinor,
      balanceAfterMinor,
      currency: "GBP",
      idempotencyKey,
      metadata: {
        ...metadata,
        requestedAmountMinor: amountMinor,
        ...(mode === "clamp" ? { settlementMode: "clamp", writeOffMinor } : {}),
      },
      ownerUserId: owner,
      reason,
      type,
    }],
    { session },
  );

  const updatedBalance = await AccountBalance.findOneAndUpdate(
    amountMinor < 0
      ? { _id: owner, amountMinor: { $gte: debitMinor } }
      : { _id: owner },
    {
      $inc: { amountMinor: appliedAmountMinor },
      $set: { currency: "GBP", updatedAt: new Date() },
    },
    { returnDocument: "after", session },
  ).lean();
  if (!updatedBalance) {
    throw new Error("Account balance changed during settlement; retry the operation.");
  }

  return {
    applied: true,
    balance: updatedBalance,
    debitMinor,
    ledger: ledger.toObject(),
    writeOffMinor,
  };
}

export async function runAccountWalletTransaction(callback) {
  await connectToDatabase();
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
