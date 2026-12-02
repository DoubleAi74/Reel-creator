import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { initializeDatabaseIndexes } from "../db/bootstrap.js";
import {
  connectToDatabase,
  disconnectFromDatabase,
} from "../db/mongoose.js";
import { AccountBalance } from "../models/AccountBalance.js";
import { AccountCreditLedger } from "../models/AccountCreditLedger.js";
import { UsageRecord } from "../models/UsageRecord.js";
import {
  applyAccountWalletChange,
  getAccountBalance,
  runAccountWalletTransaction,
} from "./account-wallet.js";
import { getBalance, settlePhase } from "./credit-service.js";

const ALICE = "a1111111-1111-4111-8111-111111111111";
const BOB = "b2222222-2222-4222-8222-222222222222";
const ORIGINAL_MONGODB_URI = process.env.MONGODB_URI;
const ORIGINAL_MONGODB_DB_NAME = process.env.MONGODB_DB_NAME;
const ORIGINAL_AUTH_ENABLED = process.env.AUTH_ENABLED;
const ORIGINAL_CREDITS_ENABLED = process.env.CREDITS_ENABLED;

let replSet;

function change(overrides = {}) {
  return {
    amountMinor: 500,
    idempotencyKey: "dummy_top_up:11111111-1111-4111-8111-111111111111",
    metadata: { source: "dummy_button" },
    ownerUserId: ALICE,
    reason: "Dummy credit button",
    type: "TOP_UP",
    ...overrides,
  };
}

describe("account wallet", () => {
  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    process.env.MONGODB_URI = replSet.getUri();
    process.env.MONGODB_DB_NAME = `account_wallet_${Date.now()}`;
    process.env.AUTH_ENABLED = "true";
    process.env.CREDITS_ENABLED = "true";
    await connectToDatabase();
    await initializeDatabaseIndexes();
  }, 60_000);

  beforeEach(async () => {
    await Promise.all([
      AccountBalance.deleteMany({}),
      AccountCreditLedger.deleteMany({}),
      UsageRecord.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await replSet?.stop();

    if (ORIGINAL_MONGODB_URI == null) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = ORIGINAL_MONGODB_URI;
    if (ORIGINAL_MONGODB_DB_NAME == null) delete process.env.MONGODB_DB_NAME;
    else process.env.MONGODB_DB_NAME = ORIGINAL_MONGODB_DB_NAME;
    if (ORIGINAL_AUTH_ENABLED == null) delete process.env.AUTH_ENABLED;
    else process.env.AUTH_ENABLED = ORIGINAL_AUTH_ENABLED;
    if (ORIGINAL_CREDITS_ENABLED == null) delete process.env.CREDITS_ENABLED;
    else process.env.CREDITS_ENABLED = ORIGINAL_CREDITS_ENABLED;
  });

  it("applies a top-up once and isolates every account balance and ledger", async () => {
    const first = await runAccountWalletTransaction((session) =>
      applyAccountWalletChange(change({ session })),
    );
    const replay = await runAccountWalletTransaction((session) =>
      applyAccountWalletChange(change({ session })),
    );

    expect(first).toMatchObject({ applied: true, balance: { amountMinor: 500 } });
    expect(replay).toMatchObject({ applied: false, balance: { amountMinor: 500 } });
    expect((await getAccountBalance(BOB)).amountMinor).toBe(0);
    expect(await AccountCreditLedger.countDocuments({ ownerUserId: ALICE })).toBe(1);
    expect(await AccountCreditLedger.countDocuments({ ownerUserId: BOB })).toBe(0);
  });

  it("rejects a divergent replay without changing the balance", async () => {
    await runAccountWalletTransaction((session) =>
      applyAccountWalletChange(change({ session })),
    );

    await expect(
      runAccountWalletTransaction((session) =>
        applyAccountWalletChange(change({ amountMinor: 600, session })),
      ),
    ).rejects.toMatchObject({ code: "ACCOUNT_WALLET_REPLAY_DIVERGENCE" });
    await expect(
      runAccountWalletTransaction((session) =>
        applyAccountWalletChange(
          change({ metadata: { source: "different_source" }, session }),
        ),
      ),
    ).rejects.toMatchObject({ code: "ACCOUNT_WALLET_REPLAY_DIVERGENCE" });
    expect((await getAccountBalance(ALICE)).amountMinor).toBe(500);
  });

  it("clamps an AI debit to zero and records the unrecovered cost", async () => {
    await runAccountWalletTransaction((session) =>
      applyAccountWalletChange(change({ session })),
    );

    const settled = await runAccountWalletTransaction((session) =>
      applyAccountWalletChange(
        change({
          amountMinor: -650,
          idempotencyKey: "ai_debit:job-1:transcribe",
          mode: "clamp",
          reason: "AI transcribe phase",
          session,
          type: "AI_TRANSCRIBE",
        }),
      ),
    );

    expect(settled).toMatchObject({
      balance: { amountMinor: 0 },
      debitMinor: 500,
      writeOffMinor: 150,
    });
    expect((await getAccountBalance(ALICE)).amountMinor).toBe(0);
  });

  it("settles recorded AI usage against only the job owner's wallet", async () => {
    await runAccountWalletTransaction((session) =>
      applyAccountWalletChange(change({ session })),
    );
    const usage = await UsageRecord.create({
      billingUnit: "transcribe",
      callId: "account-job:transcribe:1",
      endpointKind: "responses",
      inputTokens: 10,
      jobId: "account-job",
      model: "gpt-4o",
      outputTokens: 5,
      ownerUserId: ALICE,
      phase: "transcribe",
      pipelineRunId: "account-run",
      priceTableVersion: "test-prices",
      rawCostMicros: 500_000,
      totalTokens: 15,
      usageType: "tokens",
    });

    const result = await settlePhase({
      jobId: "account-job",
      ownerUserId: ALICE,
      phase: "transcribe",
      pipelineRunId: "account-run",
      usageRecords: [usage.toObject()],
    });

    expect(result).toMatchObject({ applied: true, debitMinor: 1, settled: true });
    await expect(getBalance({ ownerUserId: ALICE })).resolves.toMatchObject({
      balanceMinor: 499,
      enabled: true,
    });
    expect((await getAccountBalance(BOB)).amountMinor).toBe(0);
    expect(
      await AccountCreditLedger.countDocuments({
        ownerUserId: ALICE,
        type: "AI_TRANSCRIBE",
      }),
    ).toBe(1);
  });

  it("requires an active transaction for every wallet mutation", async () => {
    await expect(applyAccountWalletChange(change())).rejects.toThrow(
      "require a MongoDB transaction",
    );
  });
});
