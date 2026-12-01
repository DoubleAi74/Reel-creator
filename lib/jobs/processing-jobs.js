import { randomUUID } from "node:crypto";

import {
  PROCESSING_JOB_STATUSES,
  PROCESSING_JOB_TYPES,
  ProcessingJob,
} from "../models/ProcessingJob.js";

export class ProcessingJobError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function validNonEmptyString(value, field) {
  if (typeof value !== "string" || !value.trim() || value.length > 256) {
    throw new ProcessingJobError(`${field} is required.`, "INVALID_JOB_INPUT");
  }
  return value.trim();
}

function normalizedMaxAttempts(value) {
  if (value == null) return 3;
  if (!Number.isInteger(value) || value < 1 || value > 10) {
    throw new ProcessingJobError("maxAttempts must be an integer from 1 to 10.", "INVALID_JOB_INPUT");
  }
  return value;
}

function normalizeRef(value, field) {
  if (value == null) return null;
  return validNonEmptyString(value, field);
}

function inputFingerprint(input) {
  return JSON.stringify({
    inputRef: input.inputRef ?? null,
    inputRevision: input.inputRevision,
    reservationRef: input.reservationRef ?? null,
  });
}

function assertReplayMatches(existing, input) {
  if (inputFingerprint(existing) !== inputFingerprint(input)) {
    throw new ProcessingJobError(
      "Idempotency key is already bound to different job input.",
      "JOB_IDEMPOTENCY_CONFLICT",
    );
  }
}

export async function createProcessingJob(input, { session = null } = {}) {
  const ownerUserId = validNonEmptyString(input?.ownerUserId, "ownerUserId");
  const type = validNonEmptyString(input?.type, "type");
  if (!PROCESSING_JOB_TYPES.includes(type)) {
    throw new ProcessingJobError("Unsupported processing job type.", "INVALID_JOB_TYPE");
  }

  const values = {
    idempotencyKey: validNonEmptyString(input?.idempotencyKey, "idempotencyKey"),
    inputRef: normalizeRef(input?.inputRef, "inputRef"),
    inputRevision: validNonEmptyString(input?.inputRevision, "inputRevision"),
    maxAttempts: normalizedMaxAttempts(input?.maxAttempts),
    ownerUserId,
    outputExpiresAt: input?.outputExpiresAt ?? null,
    reservationRef: normalizeRef(input?.reservationRef, "reservationRef"),
    type,
  };

  // A reservation must be committed in the same transaction as the accepted
  // intent. Otherwise a crash could spend allowance without a recoverable job.
  if (values.reservationRef && (!session || (typeof session.inTransaction === "function" && !session.inTransaction()))) {
    throw new ProcessingJobError("A transaction is required with reservationRef.", "TRANSACTION_REQUIRED");
  }

  try {
    const [job] = await ProcessingJob.create([values], session ? { session } : undefined);
    return job.toObject();
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const existing = await ProcessingJob.findOne({
      ownerUserId: values.ownerUserId,
      type: values.type,
      idempotencyKey: values.idempotencyKey,
    }).session(session).lean();
    if (!existing) throw error;
    assertReplayMatches(existing, values);
    return existing;
  }
}

export async function claimProcessingJob({ now = new Date(), leaseMs = 60_000, types = PROCESSING_JOB_TYPES } = {}) {
  const validTypes = types.filter((type) => PROCESSING_JOB_TYPES.includes(type));
  if (validTypes.length === 0) return null;
  const safeLeaseMs = Math.min(Math.max(Number.isInteger(leaseMs) ? leaseMs : 60_000, 1_000), 15 * 60_000);
  const leaseToken = randomUUID();
  const leaseExpiresAt = new Date(now.getTime() + safeLeaseMs);

  return ProcessingJob.findOneAndUpdate(
    {
      type: { $in: validTypes },
      $or: [
        { status: "queued", $expr: { $lt: ["$attemptCount", "$maxAttempts"] } },
        // Provider work with an ID is deliberately not retried blindly: its
        // outcome must be reconciled instead of producing a duplicate charge.
        { status: "running", leaseExpiresAt: { $lte: now }, providerRequestId: null, $expr: { $lt: ["$attemptCount", "$maxAttempts"] } },
      ],
    },
    {
      $inc: { attemptCount: 1 },
      $set: {
        dispatchStatus: "dispatched",
        heartbeatAt: now,
        leaseExpiresAt,
        leaseToken,
        progressStage: "running",
        safeErrorCode: null,
        startedAt: now,
        status: "running",
      },
    },
    { returnDocument: "after", sort: { createdAt: 1 } },
  ).lean();
}

export async function heartbeatProcessingJob({ jobId, leaseToken, progress = null, progressStage = null, now = new Date(), leaseMs = 60_000 }) {
  const safeProgress = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : null;
  const update = {
    heartbeatAt: now,
    leaseExpiresAt: new Date(now.getTime() + Math.min(Math.max(leaseMs, 1_000), 15 * 60_000)),
  };
  if (safeProgress != null) update.progress = safeProgress;
  if (typeof progressStage === "string" && progressStage.trim()) update.progressStage = progressStage.trim().slice(0, 120);

  return ProcessingJob.findOneAndUpdate(
    { _id: jobId, leaseToken, status: "running" },
    { $set: update },
    { returnDocument: "after" },
  ).lean();
}

export async function setProcessingJobProviderRequest({ jobId, leaseToken, providerRequestId }) {
  return ProcessingJob.findOneAndUpdate(
    { _id: jobId, leaseToken, status: "running", providerRequestId: null },
    { $set: { providerRequestId: validNonEmptyString(providerRequestId, "providerRequestId") } },
    { returnDocument: "after" },
  ).lean();
}

export async function completeProcessingJob({ jobId, leaseToken, outputExpiresAt = null, outputRef = null, now = new Date() }) {
  return ProcessingJob.findOneAndUpdate(
    { _id: jobId, leaseToken, status: "running" },
    {
      $set: {
        completedAt: now,
        leaseExpiresAt: null,
        outputExpiresAt,
        outputRef: normalizeRef(outputRef, "outputRef"),
        outputStatus: outputRef ? "available" : "none",
        progress: 1,
        progressStage: "complete",
        status: "succeeded",
      },
    },
    { returnDocument: "after" },
  ).lean();
}

export async function failProcessingJob({ jobId, leaseToken, safeErrorCode = "processing_failed", now = new Date() }) {
  return ProcessingJob.findOneAndUpdate(
    { _id: jobId, leaseToken, status: "running" },
    { $set: { completedAt: now, leaseExpiresAt: null, safeErrorCode, status: "failed" } },
    { returnDocument: "after" },
  ).lean();
}

export async function cancelProcessingJob({ jobId, ownerUserId, now = new Date() }) {
  const cancelled = await ProcessingJob.findOneAndUpdate(
    { _id: jobId, ownerUserId, status: "queued" },
    { $set: { cancelledAt: now, leaseExpiresAt: null, progressStage: "cancelled", status: "cancelled" } },
    { returnDocument: "after" },
  ).lean();
  if (cancelled) return cancelled;

  // A running provider request may already have completed. Leave it recoverable
  // and let the worker/provider reconciliation honour this request; declaring
  // it cancelled here could hide a billable or successful external outcome.
  return ProcessingJob.findOneAndUpdate(
    { _id: jobId, ownerUserId, status: "running" },
    { $set: { cancellationRequestedAt: now } },
    { returnDocument: "after" },
  ).lean();
}

export async function expireProcessingOutputs({ now = new Date(), limit = 100 } = {}) {
  const safeLimit = Math.min(Math.max(Number.isInteger(limit) ? limit : 100, 1), 1000);
  const candidates = await ProcessingJob.find({ outputStatus: "available", outputExpiresAt: { $lte: now } })
    .sort({ outputExpiresAt: 1 }).limit(safeLimit).select({ _id: 1 }).lean();
  if (candidates.length === 0) return 0;
  const result = await ProcessingJob.updateMany(
    { _id: { $in: candidates.map((job) => job._id) }, outputStatus: "available" },
    { $set: { outputStatus: "expired" } },
  );
  return result.modifiedCount;
}

export async function reconcileExpiredProcessingJobs({ now = new Date() } = {}) {
  // Provider IDs mean a request may have succeeded after the worker died. Do
  // not re-run it. Surface a terminal recoverable failure for operator/provider
  // reconciliation instead.
  const uncertain = await ProcessingJob.updateMany(
    { status: "running", leaseExpiresAt: { $lte: now }, providerRequestId: { $ne: null } },
    { $set: { completedAt: now, leaseExpiresAt: null, safeErrorCode: "uncertain_provider_outcome", status: "failed" } },
  );
  const requeued = await ProcessingJob.updateMany(
    { status: "running", leaseExpiresAt: { $lte: now }, providerRequestId: null, $expr: { $lt: ["$attemptCount", "$maxAttempts"] } },
    { $set: { dispatchStatus: "pending", leaseExpiresAt: null, leaseToken: null, progressStage: "queued", status: "queued" } },
  );
  const exhausted = await ProcessingJob.updateMany(
    { status: "running", leaseExpiresAt: { $lte: now }, providerRequestId: null, $expr: { $gte: ["$attemptCount", "$maxAttempts"] } },
    { $set: { completedAt: now, leaseExpiresAt: null, safeErrorCode: "retry_exhausted", status: "failed" } },
  );
  return { exhausted: exhausted.modifiedCount, requeued: requeued.modifiedCount, uncertain: uncertain.modifiedCount };
}

export function isTerminalProcessingJobStatus(status) {
  return PROCESSING_JOB_STATUSES.includes(status) && ["succeeded", "failed", "cancelled"].includes(status);
}
