import { describe, expect, it } from "vitest";

import { buildB04Inventory, buildB04MigrationPlan } from "./b04-legacy-audit.js";

const generatedAt = new Date("2026-11-29T00:00:00.000Z");

function fixture() {
  return {
    balances: [{ _id: "shared", amountMinor: 725, currency: "GBP" }],
    creditLedgers: [
      { _id: "ledger-linked", generationId: "gen-private", paymentOrderId: "order-owned" },
      { _id: "ledger-broken", generationId: "missing-generation" },
    ],
    generations: [
      {
        _id: "gen-public", ownerScope: { type: "session", sessionId: "session-alpha" },
        public: true, userTitled: true, saved: true, snapshot: { project: { version: 1 } },
        pipelineRunId: "pipeline-public", r2Status: "created",
        r2ObjectKey: "generations/gen-public/audio.mp3", sourceType: "upload",
      },
      {
        _id: "gen-private", ownerScope: { type: "session", sessionId: "session-beta" },
        public: false, userTitled: true, saved: true, snapshot: { project: {} },
        pipelineRunId: "pipeline-private", r2Status: "create_failed", sourceType: "youtube",
      },
      {
        _id: "gen-current", ownerUserId: "user-one", visibility: "private", schemaVersion: 1,
        saved: true, snapshot: { project: { version: 1 } }, pipelineRunId: "pipeline-current",
        r2Status: "created", r2ObjectKey: "generations/gen-current/audio.mp3", sourceType: "upload",
      },
    ],
    paymentOrders: [
      { _id: "order-owned", ownerUserId: "user-one" },
      { _id: "order-legacy", ownerUserId: null },
    ],
    refunds: [{ _id: "refund-broken", paymentOrderId: "missing-order" }],
    usageRecords: [
      { _id: "usage-linked", pipelineRunId: "pipeline-current" },
      { _id: "usage-broken", pipelineRunId: "pipeline-missing" },
    ],
    userProfiles: [{ _id: "user-one" }],
    webhookEvents: [{ _id: "webhook-broken", paymentOrderId: "missing-order" }],
    r2GenerationKeys: [
      "generations/gen-public/audio.mp3", "generations/orphan/audio.mp3",
    ],
    r2SessionKeys: ["session-assets/session-alpha/video/asset-secret.mp4"],
    r2ScanLimit: 2,
  };
}

describe("B04 legacy inventory", () => {
  it("reconciles legacy ownership, publication, schemas, finance links, and private storage", () => {
    const report = buildB04Inventory({ ...fixture(), generatedAt });

    expect(report.readOnly).toBe(true);
    expect(report.counts.generations).toBe(3);
    expect(report.counts.ownership).toEqual({ session: 2, account: 1 });
    expect(report.counts.visibility).toEqual({ legacyPublic: 1, legacyPrivate: 1, explicitPrivate: 1 });
    expect(report.counts.lessonSchema).toEqual({ missing: 2, current: 1 });
    expect(report.reconciliation).toMatchObject({
      generationTotal: 3, visibilityTotal: 3, lessonSchemaTotal: 3, projectSchemaTotal: 3,
      paymentOrderTotal: 2,
    });
    expect(report.sharedWallet).toMatchObject({
      present: true, balanceMinor: 725, migrationAction: "quarantine_for_owner_decision",
    });
    expect(report.objectStorage).toMatchObject({
      scanPerformed: true, generationObjectsFound: 2, referencedFound: 1,
      referencedMissing: 1, orphanGenerationObjects: 1, sessionAssetObjectsFound: 1,
      generationLimitReached: true, sessionAssetLimitReached: false,
    });
    expect(report.conflicts.map((item) => item.code)).toEqual(expect.arrayContaining([
      "ledger_generation_missing", "refund_payment_missing", "usage_pipeline_missing",
      "webhook_payment_missing",
    ]));
  });

  it("does not include raw IDs, object keys, or content in the report", () => {
    const json = JSON.stringify(buildB04Inventory({ ...fixture(), generatedAt }));

    for (const secret of [
      "session-alpha", "session-beta", "user-one", "asset-secret", "gen-public",
      "pipeline-missing", "missing-order", "generations/orphan/audio.mp3",
    ]) {
      expect(json).not.toContain(secret);
    }
  });
});

describe("B04 migration dry run", () => {
  it("preserves legacy publication, maps only to verified profiles, and emits no executable identifiers", () => {
    const source = fixture();
    const report = buildB04MigrationPlan({
      generations: source.generations,
      userProfiles: source.userProfiles,
      ownershipMappings: [
        { sessionId: "session-alpha", userId: "user-one" },
        { sessionId: "session-beta", userId: "missing-user" },
        { sessionId: "unused-session", userId: "user-one" },
      ],
      backupId: "backup-private-identifier",
      batchSize: 2,
      generatedAt,
    });

    expect(report).toMatchObject({ dryRun: true, applySupported: false });
    expect(report.safety).toMatchObject({
      rawIdentifiersIncluded: false, executableOperationsIncluded: false,
      sharedWalletAction: "none", unownedPrivateAction: "quarantine",
      publicChoicePolicy: "preserve_legacy_choice",
    });
    expect(report.backup).toMatchObject({ supplied: true, requiredBeforeApply: true });
    expect(report.backup.backupRef).toMatch(/^[a-f0-9]{16}$/);
    expect(report.summary).toMatchObject({ generationCount: 3, operationCount: 2, batchCount: 1 });
    expect(report.operations.map((item) => item.changes.visibility).sort()).toEqual(["private", "public"]);
    expect(report.operations.find((item) => item.changes.visibility === "public").changes).toMatchObject({
      schemaVersion: 1, ownerScope: "clear_after_atomic_owner_assignment",
    });
    expect(report.conflicts.map((item) => item.code)).toEqual(expect.arrayContaining([
      "ownership_target_profile_missing", "ownership_mapping_unused",
    ]));

    const json = JSON.stringify(report);
    for (const secret of [
      "session-alpha", "session-beta", "unused-session", "user-one", "missing-user",
      "gen-public", "gen-private", "backup-private-identifier",
    ]) {
      expect(json).not.toContain(secret);
    }
  });

  it("is stable and proposes no work after the same migration state is present", () => {
    const migrated = [{
      _id: "already-migrated", ownerUserId: "user-one", ownerScope: null,
      visibility: "public", schemaVersion: 1, public: true, userTitled: true,
    }];
    const input = { generations: migrated, userProfiles: [{ _id: "user-one" }], generatedAt };

    expect(buildB04MigrationPlan(input)).toEqual(buildB04MigrationPlan(input));
    expect(buildB04MigrationPlan(input).summary.operationCount).toBe(0);
  });

  it("rejects contradictory ownership mappings", () => {
    expect(() => buildB04MigrationPlan({
      generations: [],
      ownershipMappings: [
        { sessionId: "same-session", userId: "first-user" },
        { sessionId: "same-session", userId: "second-user" },
      ],
    })).toThrow(/maps to more than one user/);
  });
});
