import mongoose from "mongoose";

export const PROCESSING_JOB_TYPES = [
  "import",
  "generation",
  "timing",
  "render",
  "payment_verification",
];

export const PROCESSING_JOB_STATUSES = ["queued", "running", "succeeded", "failed", "cancelled"];
export const PROCESSING_DISPATCH_STATUSES = ["pending", "dispatched"];
export const PROCESSING_OUTPUT_STATUSES = ["none", "available", "expired", "missing"];

const nonNegativeInteger = {
  validator: (value) => Number.isInteger(value) && value >= 0,
  message: "Processing job count fields must be non-negative integers.",
};

const processingJobSchema = new mongoose.Schema(
  {
    ownerUserId: { type: String, required: true, immutable: true, index: true },
    type: { type: String, enum: PROCESSING_JOB_TYPES, required: true, immutable: true },
    idempotencyKey: { type: String, required: true, immutable: true, trim: true },
    inputRevision: { type: String, required: true, immutable: true, trim: true },
    // References only: actual media belongs in object storage, never process-local /tmp.
    inputRef: { type: String, default: null, trim: true },
    outputRef: { type: String, default: null, trim: true },
    outputStatus: { type: String, enum: PROCESSING_OUTPUT_STATUSES, default: "none", required: true },
    outputExpiresAt: { type: Date, default: null },
    reservationRef: { type: String, default: null, immutable: true, trim: true },
    providerRequestId: { type: String, default: null, trim: true },
    status: { type: String, enum: PROCESSING_JOB_STATUSES, default: "queued", required: true },
    dispatchStatus: { type: String, enum: PROCESSING_DISPATCH_STATUSES, default: "pending", required: true },
    progressStage: { type: String, default: "queued", trim: true },
    progress: { type: Number, default: 0, min: 0, max: 1 },
    attemptCount: { type: Number, default: 0, validate: nonNegativeInteger, required: true },
    maxAttempts: { type: Number, default: 3, min: 1, validate: nonNegativeInteger, required: true },
    leaseToken: { type: String, default: null, trim: true },
    leaseExpiresAt: { type: Date, default: null },
    heartbeatAt: { type: Date, default: null },
    safeErrorCode: { type: String, default: null, trim: true },
    createdAt: { type: Date, default: Date.now, immutable: true },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationRequestedAt: { type: Date, default: null },
  },
  { versionKey: false },
);

// An idempotency key is scoped to a customer and kind. It must never allow a
// private import or render from one owner to be reused by another.
processingJobSchema.index({ ownerUserId: 1, type: 1, idempotencyKey: 1 }, { unique: true });
processingJobSchema.index({ status: 1, dispatchStatus: 1, createdAt: 1 });
processingJobSchema.index({ status: 1, leaseExpiresAt: 1 });
processingJobSchema.index({ ownerUserId: 1, createdAt: -1 });
processingJobSchema.index({ outputStatus: 1, outputExpiresAt: 1 });

export const ProcessingJob =
  mongoose.models.ProcessingJob ??
  mongoose.model("ProcessingJob", processingJobSchema, "processing_jobs");
