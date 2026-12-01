# B04 legacy inventory and migration runbook

Status: tooling prepared and locally verified on 29 November 2026. No live inventory,
backup, ownership mapping, database write, R2 write, permission change or migration
has been performed.

## Safety boundary

`npm run b04:legacy-audit` has only `inventory` and `plan` modes. Both read data;
neither updates it. Reports contain counts and 16-character SHA-256 references, not
lesson text, titles, raw database IDs, account IDs, session IDs, payment references or
object keys. A plan is intentionally non-executable. It describes atomic preconditions,
field changes, rollback fields and batches so an operator can review policy before a
separate apply tool exists.

The shared wallet is always reported as quarantined. It is never copied or allocated.
Session-owned private records without an approved mapping remain quarantined. Legacy
publication is preserved exactly: only `public === true && userTitled === true` becomes
explicitly public; every other missing-visibility record becomes private.

## 1. Choose the environment deliberately

Run against a documented staging clone first. Confirm the database URI and R2 bucket
out of band; do not infer them from a developer shell. Restrict the operator account to
read-only access for inventory and plan creation. Save reports outside the repository,
with mode `0600`; `--output` refuses to overwrite an existing file.

The command fails before connecting unless all target guards match. Configure these in
the operator environment (not by guessing from the URI):

```sh
B04_DATA_ENVIRONMENT=staging
B04_EXPECTED_DATABASE_NAME=approved_staging_database
B04_EXPECTED_R2_BUCKET_NAME=approved_private_staging_bucket
```

`B04_EXPECTED_R2_BUCKET_NAME` is required only for `--include-r2`. The report records
hashed target references so reviewers can compare runs without disclosing names.

```sh
npm run b04:legacy-audit -- inventory --environment=staging \
  --output=/secure/path/b04-legacy-inventory.json
```

Add `--include-r2 --r2-limit=1000` only after confirming the private bucket. This scans
both `generations/` and `session-assets/`. A result equal to the requested limit must be
treated as potentially truncated and rerun with an approved higher or paginated
operator process before reconciliation is accepted.

## 2. Review the inventory

Reconciliation totals for ownership, visibility, lesson schema and project schema must
equal the generation count. Payment ownership totals must equal the payment-order
count. Review every conflict category, especially missing profile owners, broken
ledger/order links, missing usage pipelines, unsupported schemas, missing audio objects
and orphan objects. Session-asset counts are inventory only because those objects are
not durable account lessons.

Do not proceed if the shared balance count is not exactly one, if the wallet owner is
unresolved, or if database and object-storage scope are incomplete. D5 retention must
be selected before deciding whether any unreferenced object is eligible for deletion.

## 3. Create and verify backups

Create native, point-in-time database and private-object-storage backups using the
hosting provider's supported procedure. Record immutable backup identifiers, timestamps,
collection/object counts, encryption location and retention. Restore both backups into
an isolated environment and verify representative private/public lessons, ledger links
and audio bytes. A report from this tool is not a backup.

No apply implementation may run unless a verified backup reference is supplied and the
restore rehearsal is recorded. Rollback must restore only fields changed by migration;
it must not overwrite customer edits or ledger entries created after the migration
window.

## 4. Prepare reviewed ownership mappings

Keep the mapping file outside source control with restrictive permissions:

```json
{
  "ownershipMappings": [
    { "sessionId": "verified legacy session", "userId": "existing internal profile" }
  ]
}
```

Every target must already exist in `user_profiles`. Establish identity through a
documented operator review or a later possession-and-identity claim flow. Asset IDs,
lesson titles, public URLs and knowledge of content are not proof of ownership.
Contradictory mappings fail; unused mappings and missing target profiles are conflicts.

## 5. Generate the dry-run plan

```sh
npm run b04:legacy-audit -- plan \
  --environment=staging \
  --mapping=/secure/path/legacy.ownership-map.json \
  --backup-id=verified-provider-backup-id \
  --batch-size=100 \
  --output=/secure/path/b04-legacy-plan.json
```

Review conflict counts, every mutation class and the proposed batch sizes. Re-running
against unchanged data must produce the same fingerprints (apart from `generatedAt`).
After equivalent state is present, a dry run must propose zero operations.

## 6. Requirements before an apply tool is built

- Resolve D5 retention and the single shared-wallet owner/operator treatment.
- Capture a complete staging inventory, verified backups and restore evidence.
- Obtain a second-person review of mappings and conflicts.
- Implement compare-and-set writes using the stated preconditions; never apply the
  redacted report as a database command.
- Re-read each batch after writing and reconcile totals before continuing.
- Stop on conflicts; do not guess, duplicate funds, republish, delete or auto-claim.
- Rehearse interruption, retry and field-scoped rollback against the staging clone.
- Verify private R2/CDN policy and cross-device audio reads before production rollout.

Production execution, CDN changes and deletion remain separate, explicitly authorised
operations.
