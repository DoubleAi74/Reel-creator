import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { initializeDatabaseIndexes } from "../db/bootstrap.js";
import { connectToDatabase, disconnectFromDatabase } from "../db/mongoose.js";
import { ProcessingJob } from "../models/ProcessingJob.js";
import {
  claimProcessingJob,
  completeProcessingJob,
  createProcessingJob,
  expireProcessingOutputs,
  reconcileExpiredProcessingJobs,
  setProcessingJobProviderRequest,
} from "./processing-jobs.js";

const ORIGINAL_MONGODB_URI = process.env.MONGODB_URI;
const ORIGINAL_MONGODB_DB_NAME = process.env.MONGODB_DB_NAME;
const OWNER_A = "00000000-0000-4000-8000-000000000001";
const OWNER_B = "00000000-0000-4000-8000-000000000002";
let replSet;

function jobInput(overrides = {}) {
  return {
    idempotencyKey: "request-1",
    inputRef: "r2://private/acct-a/input.mp3",
    inputRevision: "revision-1",
    ownerUserId: OWNER_A,
    type: "generation",
    ...overrides,
  };
}

describe("durable processing jobs", () => {
  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
    process.env.MONGODB_URI = replSet.getUri();
    process.env.MONGODB_DB_NAME = `processing_jobs_${Date.now()}`;
    await connectToDatabase();
    await initializeDatabaseIndexes();
  }, 60_000);

  beforeEach(async () => {
    await ProcessingJob.deleteMany({});
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await replSet?.stop();
    if (ORIGINAL_MONGODB_URI == null) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = ORIGINAL_MONGODB_URI;
    if (ORIGINAL_MONGODB_DB_NAME == null) delete process.env.MONGODB_DB_NAME;
    else process.env.MONGODB_DB_NAME = ORIGINAL_MONGODB_DB_NAME;
  });

  it("reuses only the same owner's exact idempotent intent", async () => {
    const first = await createProcessingJob(jobInput());
    const replay = await createProcessingJob(jobInput());
    const otherOwner = await createProcessingJob(jobInput({ ownerUserId: OWNER_B }));

    expect(replay._id.toString()).toBe(first._id.toString());
    expect(otherOwner._id.toString()).not.toBe(first._id.toString());
    await expect(createProcessingJob(jobInput({ inputRevision: "revision-2" }))).rejects.toMatchObject({
      code: "JOB_IDEMPOTENCY_CONFLICT",
    });
    expect(await ProcessingJob.countDocuments()).toBe(2);
  });

  it("atomically claims one job and keeps output expiry separate from success", async () => {
    await createProcessingJob(jobInput({ idempotencyKey: "request-claim" }));
    const [first, second] = await Promise.all([claimProcessingJob(), claimProcessingJob()]);
    const claimed = [first, second].filter(Boolean);

    expect(claimed).toHaveLength(1);
    const done = await completeProcessingJob({
      jobId: claimed[0]._id,
      leaseToken: claimed[0].leaseToken,
      outputExpiresAt: new Date("2030-01-01T00:00:00.000Z"),
      outputRef: "r2://private/acct-a/render.mp4",
    });
    expect(done).toMatchObject({ outputStatus: "available", status: "succeeded" });
    expect(await expireProcessingOutputs({ now: new Date("2030-01-02T00:00:00.000Z") })).toBe(1);
    expect(await ProcessingJob.findById(done._id).lean()).toMatchObject({ outputStatus: "expired", status: "succeeded" });
  });

  it("requeues a safe expired lease but never blindly repeats an uncertain provider request", async () => {
    await createProcessingJob(jobInput({ idempotencyKey: "request-retry" }));
    await createProcessingJob(jobInput({ idempotencyKey: "request-uncertain", type: "render" }));
    const safe = await claimProcessingJob();
    const uncertain = await claimProcessingJob();
    await setProcessingJobProviderRequest({
      jobId: uncertain._id,
      leaseToken: uncertain.leaseToken,
      providerRequestId: "provider-request-1",
    });
    const past = new Date(Date.now() - 1_000);
    await ProcessingJob.updateMany({}, { $set: { leaseExpiresAt: past } });

    await expect(reconcileExpiredProcessingJobs()).resolves.toEqual({ exhausted: 0, requeued: 1, uncertain: 1 });
    expect(await ProcessingJob.findById(safe._id).lean()).toMatchObject({ status: "queued" });
    expect(await ProcessingJob.findById(uncertain._id).lean()).toMatchObject({
      safeErrorCode: "uncertain_provider_outcome",
      status: "failed",
    });
  });
});
