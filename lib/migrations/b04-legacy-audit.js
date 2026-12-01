import { createHash } from "node:crypto";

import { CURRENT_LESSON_SCHEMA_VERSION } from "../generations/schema-version.js";

export const B04_AUDIT_VERSION = "b04-legacy-audit/v1";

function reference(value) {
  if (value == null || value === "") return null;
  return createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
}

function increment(target, key, amount = 1) {
  target[key] = (target[key] || 0) + amount;
}

function idOf(document) {
  return document?._id?.toString?.() ?? String(document?._id ?? "");
}

function hasOwn(document, key) {
  return Object.prototype.hasOwnProperty.call(document ?? {}, key);
}

function generationOwnerKind(generation) {
  const hasUser = typeof generation.ownerUserId === "string" && generation.ownerUserId.length > 0;
  const hasSession = generation.ownerScope?.type === "session" &&
    typeof generation.ownerScope?.sessionId === "string" && generation.ownerScope.sessionId.length > 0;
  if (hasUser && hasSession) return "conflict";
  if (hasUser) return "account";
  if (hasSession) return "session";
  return "unowned";
}

function generationVisibilityKind(generation) {
  if (hasOwn(generation, "visibility")) {
    if (generation.visibility === "public") return "explicitPublic";
    if (generation.visibility === "private") return "explicitPrivate";
    return "explicitInvalid";
  }
  return generation.public === true && generation.userTitled === true
    ? "legacyPublic"
    : "legacyPrivate";
}

function lessonSchemaKind(generation) {
  if (!hasOwn(generation, "schemaVersion")) return "missing";
  if (generation.schemaVersion === CURRENT_LESSON_SCHEMA_VERSION) return "current";
  return "unsupported";
}

function projectSchemaKind(generation) {
  const project = generation.snapshot?.project;
  if (!project || typeof project !== "object") return "missing";
  if (!hasOwn(project, "version")) return "legacyUnversioned";
  if (project.version === 1) return "v1";
  return "unsupported";
}

function classifyR2(generation) {
  if (generation.r2Status === "created" && generation.r2ObjectKey) return "createdWithKey";
  if (generation.r2Status === "created") return "createdMissingKey";
  if (generation.r2ObjectKey) return "keyWithoutCreatedStatus";
  return generation.r2Status || "missingStatus";
}

function makeConflict(code, document, details = {}) {
  return { code, documentRef: reference(idOf(document)), ...details };
}

export function buildB04Inventory({
  balances = [], creditLedgers = [], generations = [], paymentOrders = [],
  refunds = [], usageRecords = [], userProfiles = [], webhookEvents = [],
  r2GenerationKeys = null, r2SessionKeys = null, r2ScanLimit = null,
  generatedAt = new Date(),
} = {}) {
  const ownership = {};
  const visibility = {};
  const lessonSchema = {};
  const projectSchema = {};
  const audio = {};
  const lifecycle = {};
  const sourceTypes = {};
  const conflicts = [];
  const generationIds = new Set(generations.map(idOf));
  const pipelineIds = new Set(generations.map((item) => item.pipelineRunId).filter(Boolean));
  const paymentIds = new Set(paymentOrders.map(idOf));
  const profileIds = new Set(userProfiles.map(idOf));
  const referencedObjectKeys = new Set();

  for (const generation of generations) {
    const ownerKind = generationOwnerKind(generation);
    increment(ownership, ownerKind);
    increment(visibility, generationVisibilityKind(generation));
    increment(lessonSchema, lessonSchemaKind(generation));
    increment(projectSchema, projectSchemaKind(generation));
    increment(audio, classifyR2(generation));
    increment(lifecycle, generation.deletedAt ? "deleted" : generation.saved === true ? "saved" : "unsaved");
    increment(sourceTypes, generation.sourceType || "missing");
    if (generation.r2ObjectKey) referencedObjectKeys.add(generation.r2ObjectKey);
    if (ownerKind === "conflict") conflicts.push(makeConflict("generation_owner_conflict", generation));
    if (ownerKind === "account" && !profileIds.has(generation.ownerUserId)) {
      conflicts.push(makeConflict("generation_owner_profile_missing", generation, {
        ownerRef: reference(generation.ownerUserId),
      }));
    }
    if (!generation.snapshot || typeof generation.snapshot !== "object") {
      conflicts.push(makeConflict("generation_snapshot_missing", generation));
    }
  }

  const ledger = {
    total: creditLedgers.length,
    generationLinked: 0,
    generationLinkMissing: 0,
    paymentLinked: 0,
    paymentLinkMissing: 0,
    unlinked: 0,
  };
  for (const entry of creditLedgers) {
    const generationId = entry.generationId?.toString?.() ?? entry.generationId;
    const paymentId = entry.paymentOrderId?.toString?.() ?? entry.paymentOrderId;
    if (generationId) {
      if (generationIds.has(String(generationId))) ledger.generationLinked += 1;
      else {
        ledger.generationLinkMissing += 1;
        conflicts.push(makeConflict("ledger_generation_missing", entry, { generationRef: reference(generationId) }));
      }
    }
    if (paymentId) {
      if (paymentIds.has(String(paymentId))) ledger.paymentLinked += 1;
      else {
        ledger.paymentLinkMissing += 1;
        conflicts.push(makeConflict("ledger_payment_missing", entry, { paymentRef: reference(paymentId) }));
      }
    }
    if (!generationId && !paymentId) ledger.unlinked += 1;
  }

  const usage = { total: usageRecords.length, pipelineMatched: 0, pipelineMissing: 0 };
  for (const record of usageRecords) {
    if (pipelineIds.has(record.pipelineRunId)) usage.pipelineMatched += 1;
    else {
      usage.pipelineMissing += 1;
      conflicts.push(makeConflict("usage_pipeline_missing", record, {
        pipelineRef: reference(record.pipelineRunId),
      }));
    }
  }

  const orders = { total: paymentOrders.length, accountOwned: 0, legacyUnowned: 0, ownerProfileMissing: 0 };
  for (const order of paymentOrders) {
    if (!order.ownerUserId) orders.legacyUnowned += 1;
    else if (profileIds.has(order.ownerUserId)) orders.accountOwned += 1;
    else {
      orders.ownerProfileMissing += 1;
      conflicts.push(makeConflict("payment_owner_profile_missing", order, {
        ownerRef: reference(order.ownerUserId),
      }));
    }
  }

  const refundLinksMissing = refunds.filter((item) => {
    const paymentId = item.paymentOrderId?.toString?.() ?? item.paymentOrderId;
    return !paymentId || !paymentIds.has(String(paymentId));
  });
  const webhookLinksMissing = webhookEvents.filter((item) => {
    const paymentId = item.paymentOrderId?.toString?.() ?? item.paymentOrderId;
    return paymentId && !paymentIds.has(String(paymentId));
  });
  for (const item of refundLinksMissing) conflicts.push(makeConflict("refund_payment_missing", item));
  for (const item of webhookLinksMissing) conflicts.push(makeConflict("webhook_payment_missing", item));

  let objectStorage = {
    scanPerformed: false,
    databaseReferences: referencedObjectKeys.size,
    note: "R2 was not scanned; object counts cover database references only.",
  };
  if (Array.isArray(r2GenerationKeys)) {
    const storedKeys = new Set(r2GenerationKeys);
    const missing = [...referencedObjectKeys].filter((key) => !storedKeys.has(key));
    const orphan = r2GenerationKeys.filter((key) => !referencedObjectKeys.has(key));
    objectStorage = {
      scanPerformed: true,
      databaseReferences: referencedObjectKeys.size,
      generationObjectsFound: r2GenerationKeys.length,
      generationLimitReached: Number.isInteger(r2ScanLimit) && r2GenerationKeys.length >= r2ScanLimit,
      referencedFound: referencedObjectKeys.size - missing.length,
      referencedMissing: missing.length,
      orphanGenerationObjects: orphan.length,
      missingRefs: missing.map(reference).sort(),
      orphanRefs: orphan.map(reference).sort(),
      sessionAssetObjectsFound: Array.isArray(r2SessionKeys) ? r2SessionKeys.length : null,
      sessionAssetLimitReached: Array.isArray(r2SessionKeys) && Number.isInteger(r2ScanLimit)
        ? r2SessionKeys.length >= r2ScanLimit : null,
      sessionAssetSampleRefs: Array.isArray(r2SessionKeys)
        ? r2SessionKeys.slice(0, 20).map(reference).sort() : [],
    };
  }

  const sharedBalances = balances.filter((item) => idOf(item) === "shared");
  return {
    auditVersion: B04_AUDIT_VERSION,
    generatedAt: new Date(generatedAt).toISOString(),
    readOnly: true,
    privacy: { rawIdsIncluded: false, contentIncluded: false, objectKeysIncluded: false },
    counts: {
      profiles: userProfiles.length,
      generations: generations.length,
      ownership,
      visibility,
      lessonSchema,
      projectSchema,
      lifecycle,
      sourceTypes,
      audio,
      paymentOrders: orders,
      ledger,
      usage,
      refunds: { total: refunds.length, paymentLinkMissing: refundLinksMissing.length },
      webhookEvents: { total: webhookEvents.length, paymentLinkMissing: webhookLinksMissing.length },
      balances: { total: balances.length, shared: sharedBalances.length },
    },
    sharedWallet: {
      present: sharedBalances.length === 1,
      balanceMinor: sharedBalances.length === 1 && Number.isInteger(sharedBalances[0].amountMinor)
        ? sharedBalances[0].amountMinor : null,
      currency: sharedBalances.length === 1 ? sharedBalances[0].currency ?? null : null,
      migrationAction: "quarantine_for_owner_decision",
    },
    objectStorage,
    conflicts: conflicts.sort((left, right) =>
      `${left.code}:${left.documentRef}`.localeCompare(`${right.code}:${right.documentRef}`)),
    reconciliation: {
      generationTotal: Object.values(ownership).reduce((sum, count) => sum + count, 0),
      visibilityTotal: Object.values(visibility).reduce((sum, count) => sum + count, 0),
      lessonSchemaTotal: Object.values(lessonSchema).reduce((sum, count) => sum + count, 0),
      projectSchemaTotal: Object.values(projectSchema).reduce((sum, count) => sum + count, 0),
      paymentOrderTotal: orders.accountOwned + orders.legacyUnowned + orders.ownerProfileMissing,
      conflictCount: conflicts.length,
    },
  };
}

function normalizeOwnershipMappings(mappings) {
  if (mappings == null) return [];
  if (!Array.isArray(mappings)) throw new Error("ownershipMappings must be an array.");
  const seen = new Map();
  for (const [index, mapping] of mappings.entries()) {
    if (!mapping || typeof mapping !== "object" ||
        typeof mapping.sessionId !== "string" || !mapping.sessionId ||
        typeof mapping.userId !== "string" || !mapping.userId) {
      throw new Error(`ownershipMappings[${index}] must contain non-empty sessionId and userId strings.`);
    }
    const existing = seen.get(mapping.sessionId);
    if (existing && existing !== mapping.userId) {
      throw new Error(`Session ${reference(mapping.sessionId)} maps to more than one user.`);
    }
    seen.set(mapping.sessionId, mapping.userId);
  }
  return [...seen].map(([sessionId, userId]) => ({ sessionId, userId }));
}

function operationFingerprint(operation) {
  return createHash("sha256").update(JSON.stringify(operation)).digest("hex");
}

export function buildB04MigrationPlan({
  generations = [], ownershipMappings = [], userProfiles = [], backupId = null,
  generatedAt = new Date(), batchSize = 100,
} = {}) {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) {
    throw new Error("batchSize must be an integer from 1 to 1000.");
  }
  const mappings = normalizeOwnershipMappings(ownershipMappings);
  const mappingBySession = new Map(mappings.map((item) => [item.sessionId, item.userId]));
  const profileIds = new Set(userProfiles.map(idOf));
  const operations = [];
  const conflicts = [];

  for (const generation of generations) {
    const documentId = idOf(generation);
    if (!documentId) {
      conflicts.push({ code: "generation_id_missing", documentRef: null });
      continue;
    }
    const changes = {};
    const preconditions = [];
    const rollbackFields = [];
    if (!hasOwn(generation, "visibility")) {
      preconditions.push("visibility_field_missing");
      changes.visibility = generation.public === true && generation.userTitled === true ? "public" : "private";
      changes.visibilityChangedAt = null;
      rollbackFields.push("visibility", "visibilityChangedAt");
    }
    if (!hasOwn(generation, "schemaVersion")) {
      preconditions.push("schema_version_field_missing");
      changes.schemaVersion = CURRENT_LESSON_SCHEMA_VERSION;
      rollbackFields.push("schemaVersion");
    } else if (generation.schemaVersion !== CURRENT_LESSON_SCHEMA_VERSION) {
      conflicts.push(makeConflict("lesson_schema_unsupported", generation, {
        schemaVersion: generation.schemaVersion ?? null,
      }));
    }
    const ownerKind = generationOwnerKind(generation);
    if (ownerKind === "conflict") conflicts.push(makeConflict("generation_owner_conflict", generation));
    if (ownerKind === "session") {
      const sessionId = generation.ownerScope.sessionId;
      const userId = mappingBySession.get(sessionId);
      if (userId) {
        if (!profileIds.has(userId)) {
          conflicts.push(makeConflict("ownership_target_profile_missing", generation, {
            ownerRef: reference(userId), sessionRef: reference(sessionId),
          }));
        } else {
          preconditions.push("owner_user_missing", "session_owner_matches_reviewed_mapping");
          changes.ownerUserRef = reference(userId);
          changes.ownerScope = "clear_after_atomic_owner_assignment";
          rollbackFields.push("ownerUserId", "ownerScope");
        }
      }
    }
    if (Object.keys(changes).length > 0) {
      const operation = {
        collection: "generations",
        documentRef: reference(documentId),
        preconditions,
        changes,
        rollback: {
          source: "verified_pre_migration_backup",
          fields: [...new Set(rollbackFields)],
        },
      };
      operations.push({ ...operation, fingerprint: operationFingerprint(operation) });
    }
  }

  for (const mapping of mappings) {
    const matches = generations.filter((generation) =>
      generation.ownerScope?.type === "session" && generation.ownerScope.sessionId === mapping.sessionId);
    if (matches.length === 0) {
      conflicts.push({
        code: "ownership_mapping_unused",
        documentRef: null,
        ownerRef: reference(mapping.userId),
        sessionRef: reference(mapping.sessionId),
      });
    }
  }

  const sortedOperations = operations.sort((left, right) =>
    left.fingerprint.localeCompare(right.fingerprint));
  const batches = [];
  for (let index = 0; index < sortedOperations.length; index += batchSize) {
    batches.push(sortedOperations.slice(index, index + batchSize).map((item) => item.fingerprint));
  }
  return {
    planVersion: "b04-generation-migration/v1",
    generatedAt: new Date(generatedAt).toISOString(),
    dryRun: true,
    applySupported: false,
    backup: {
      supplied: typeof backupId === "string" && backupId.trim().length > 0,
      backupRef: typeof backupId === "string" && backupId.trim() ? reference(backupId.trim()) : null,
      requiredBeforeApply: true,
      note: "Use a verified native database/object-storage backup. This report is not a backup.",
    },
    safety: {
      rawIdentifiersIncluded: false,
      executableOperationsIncluded: false,
      sharedWalletAction: "none",
      unownedPrivateAction: "quarantine",
      ownerMappingSource: "reviewed_session_to_verified_profile_file",
      publicChoicePolicy: "preserve_legacy_choice",
    },
    summary: {
      generationCount: generations.length,
      operationCount: sortedOperations.length,
      batchCount: batches.length,
      conflictCount: conflicts.length,
      mappedSessionCount: new Set(mappings.map((item) => item.sessionId)).size,
    },
    batches,
    operations: sortedOperations,
    conflicts: conflicts.sort((left, right) =>
      `${left.code}:${left.documentRef ?? ""}`.localeCompare(`${right.code}:${right.documentRef ?? ""}`)),
  };
}
