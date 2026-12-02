# Cross Lang implementation progress

Status: B01 and B02 complete. B03 in verification; B04 in progress with private publication controls and read-only migration preparation complete; B05 now has account-owned wallets and an explicitly non-monetary demo top-up, while real payment/reservation policy remains open.

Created 23 November 2026. Source baseline: `b140685`. Follow [the implementation plan](IMPLEMENTATION_PLAN.md) for scope, dependencies and acceptance criteria. This tracker records execution; unchecked work is not authorised by the existence of this file.

## Decision register

Record the selected choice, rationale, owner and date before starting dependent work. The plan contains proposed directions, not final vendor or commercial commitments.

| Decision | Status | Choice and rationale | Owner and date |
| --- | --- | --- | --- |
| D1 Launch learner community and language scope | Open | — | — |
| D2 Authentication and recovery | Selected; configuration pending | Auth.js with encrypted JWT cookie sessions, per-session revocation records and Google OAuth as the initial sign-in method. Replaces provisional Clerk. | User instruction, 25 November 2026 |
| D3 Production worker and rendering architecture | Open | — | — |
| D4 Allowance, pricing and failure policy | Open | — | — |
| D5 Audio and export retention promises | Open | — | — |
| D6 Content rights and import/publication scope | Open | — | — |
| D7 Supported platforms and mobile promise | Open | — | — |

## Work package register

Statuses: Not started, In progress, Awaiting decision, In verification, Complete. A work package becomes Complete only when its acceptance evidence is linked.

| ID | Deliverable | Priority | Dependencies | Status |
| --- | --- | --- | --- | --- |
| B01 | Session ownership and endpoint access | P0 | None | Complete |
| B02 | Passing CI and representative fixtures | P0 | None | Complete |
| B03 | Customer identity and permissions | P0 | B01, D2 | In verification |
| B04 | Private persistence and legacy migration | P0 | B03, D5 | In progress |
| B05 | Precise charging and purchaser-owned payments | P0 | B03, D4 | In progress — payment verification hardened; D4 retail policy still required |
| B06 | Durable jobs, storage and recovery | P0 | B03, B05, D3, D5 | In progress — durable job foundation; deployment/storage decisions still required |
| B07 | Reliable MP4 through the customer UI | P0 | B06, D3, D7 | Not started |
| B08 | Language-aware content and completeness | P0 for supported languages | B02; B06 for execution integration | Not started |
| L01 | Immediate short lesson and onboarding | P1 | B04, B08, D1, D6 | Not started |
| L02 | Listening, understanding and phrase controls | P1 | L01, B08 token model | Not started |
| L03 | Practice, saved phrases and review | P1 | L02, B03, B04 | Not started |
| L04 | Device/accessibility polish and learning metrics | P1 | L01–L03 | Not started |
| R01 | Useful learning reel templates | P2 | B07, L02, D6 | Not started |
| R02 | Exact lesson links and guest conversion | P2 | R01, L03, L04 | Not started |
| R03 | Acquisition and retention measurement | P2 | R02, L04 | Not started |
| G01 | Focused learner pilot | Release validation | P0 work, L01–L04 | Not started |
| G02 | Paid launch and operational readiness | Release validation | Required decisions, blockers, learning and pilot gates | Not started |

The rights and worker decisions should be addressed early; their effect on later work does not justify leaving the ownership fix waiting. Reels can be tested after their prerequisites, but must not distract from completing the learning loop.

## Phase gates

### Phase 0

- [x] Two-session recovery exploit no longer works; no owning cookie is issued.
- [x] Wrong-owner and public-read permissions tested across relevant routes.
- [x] Invalid inputs do not launch executable jobs.
- [x] Word-board behaviour established and regression tests repaired.
- [x] Lint, unit/integration baseline and production build pass.
- [x] Paid-provider tests are isolated from default CI.

### Phase 1

- [ ] Account identity, recovery and two-account isolation verified.
- [x] Named private lessons and explicit visibility work (local application/API verification; live storage gate remains open).
- [ ] Migration inventory, backups, dry run and reconciliation recorded.
- [x] Shared balance quarantined from account mode; new account wallets start at zero and no legacy funds are duplicated.
- [ ] Cross-device lesson/audio reopening verified.
- [ ] Fractional usage, reservations and duplicate settlement tested.
- [ ] Purchaser-scoped checkout/order access and payment sandbox lifecycle pass.
- [ ] Worker restart, duplicate submission, overload and provider failure tests pass.
- [ ] Actual UI MP4 export verified against deployed staging on supported devices.
- [ ] Source preservation, segmentation and completeness regressions pass.
- [ ] Public catalogue has native review and documented reuse permission.
- [ ] Legacy export/credit documents reconciled with final decisions.

### Phase 2

- [ ] Guest starts a meaningful phrase without signup, password or processing delay.
- [ ] Language preferences and supported-language limits are clear.
- [ ] Phrase replay, meaning reveal, pronunciation and accessible controls work.
- [ ] Practice outcomes and saved phrases persist without duplication.
- [ ] Due reviews and cross-device resume work.
- [ ] Physical phone and accessibility verification recorded.
- [ ] Learning events reproduce a manually observed journey without private content leakage.

### Phase 3

- [ ] Short reel templates render readable, accurately timed output.
- [ ] Private export does not implicitly publish the lesson.
- [ ] Public share points to the exact phrase and permitted media.
- [ ] Guest practice transfers safely after signup.
- [ ] Unpublish/revocation behaviour tested, including media and metadata expiry.
- [ ] Funnel distinguishes downloads, visits, activation and return.
- [ ] Organic experiment design and posting permissions are recorded before publication.

### Phase 4

- [ ] Pilot recruitment, agreed criteria and observation protocol recorded.
- [ ] First-use completion, later recall and return behaviour evaluated.
- [ ] Pilot defects resolved or explicitly excluded from release scope.
- [ ] Price/allowance offer supported by measured costs and failure policy.
- [ ] Staging end-to-end tests completed with bounded real-service usage.
- [ ] Support, privacy, retention and terms match actual behaviour.
- [ ] Restore, migration recovery, deletion and rollback drills pass.
- [ ] Monitoring thresholds, operator responsibility and release flags documented.
- [ ] Release decision recorded against evidence; deployment remains a separate action.

## Evidence record for each work package

Copy this template when a package starts. Leave future packages untouched rather than marking them complete from related work.

- Work package ID:
- Status:
- Implementer and reviewer:
- Source revision and changed files:
- Decisions resolved:
- Behaviour delivered:
- Acceptance checks and observed results:
- Live-service usage and test-data cleanup:
- Migration, compatibility and rollback implications:
- Remaining issues or scope exclusions:
- Evidence links:
- Completion date and reviewer:

## Deviations and unresolved issues

| Date | Work package | Proposed deviation or issue | Reason and impact | Resolution |
| --- | --- | --- | --- | --- |
| 24 November 2026 | B01 | Production rendering now requires `ASSET_READ_SECRET`; proxy deployments should set `APP_ORIGIN` | Media capabilities must work consistently across instances without revealing the session credential | Documented in README and `.env.example`; no deployed configuration changed |
| 24 November 2026 | B01/B06 | Rate limits are per-process, with a global per-resource cap | This contains request volume locally but does not implement distributed quotas or durable admission | Retained as B06 scope; do not present B01 as complete production abuse protection |
| 24 November 2026 | B02/B08/D6 | Repeated music fixture is an original synthetic melody, without sung words; review narration is internal test evidence | Avoids introducing a commercial recording; vocal repetition and public voice rights need separate evidence | Add a permitted vocal fixture for B08; clear public-demo/marketing rights under D6 |
| 24 November 2026 | B02/B06 | Production build retains a pre-existing missing optional `undici` warning in conversion media fetching | Build succeeds through the existing fallback; DNS-pinned transport must be reviewed before launch | Recorded for conversion/worker hardening; not hidden or reported as a warning-free build |
| 30 November 2026 | B04 | Existing Mongo/R2 credentials are not labelled staging or production | Connecting could read production data while attempting a staging inventory | Audit now fails before connection unless requested environment, configured label, expected database and optional expected bucket match; actual inventory awaits an approved label/target |
| 30 November 2026 | B08/L01 | Generate + Time completion copy reports `Timed 0 of 5` after the timing card and editor correctly report all five lines timed | The generate-phase success message remains visible after the time phase updates separate state; this undermines trust despite correct output | Reproduce/evidence recorded in `LIVE_API_UI_TEST_2026-11-30.md`; fix the cross-phase success summary when B08/L01 starts |

## Next authorised step

B04 private defaults, explicit publication controls, schema-version tagging and redacted inventory/dry-run tooling are implemented. The audit now rejects unlabeled or mismatched targets before connection. Account-owned wallets and a fixed £5 demo-credit control are deployed behind independent fail-closed flags at `https://cross-lang.volvox.site/`; demo credit is not money received and real checkout stays disabled in account mode. Production account, wallet and R2 opt-ins remain off pending credentials and hosted acceptance. Next, create and configure the Google OAuth consent/client after explicit confirmation, identify the existing MongoDB target as approved staging or production, then run live B03 recovery/isolation acceptance before enabling account/demo-wallet flags. D4 real pricing/reservation/refund policy, D5 retention, reviewed ownership/application migration and private cloud storage verification remain open. B06 remains in progress; B07/B08 remain unstarted. No live inventory, migration, external database access or payment-provider call has been performed.

## B05/B06 foundation — in progress, no live billing or worker enabled

- 1 December 2026: Replaced request-local, fire-and-forget SumUp webhook verification with a persisted event claim/lease verifier. Every received event is stored before verification; duplicate events cannot double-credit because the verified top-up and ledger retain their existing transaction/idempotency guards. Provider failures remain retryable records and an operator reconciliation command re-fetches the provider checkout; no webhook body is treated as payment proof. The reconciliation command has not been run against any configured environment.
- Checkout preparation carries the verified account purchaser ID through pending-order reuse/creation, while real account payments remain deliberately unavailable (`account_billing_pending`) until D4 is approved. Legacy shared checkout remains feature-flagged and is not a migration path to account funds.
- 2 December 2026: Added separate account-owned balance and ledger collections. Every wallet mutation requires a Mongo transaction and a verified internal owner UUID; idempotency is scoped to owner plus request key. Account wallets start at zero, never read or migrate the legacy shared balance, reject overdrafts and clamp completed AI settlement at zero while recording any write-off. OpenAI usage records now retain the owner and the transcription pipeline passes that owner through collection and settlement.
- Added a fixed **Add £5 demo credit** path behind `DUMMY_PAYMENTS_ENABLED` plus separate Preview/Production opt-ins. The endpoint derives the owner solely from the authenticated request, accepts a client UUID for retry safety and makes no SumUp, Stripe or other provider request. Desktop and mobile controls hide arbitrary amount entry in demo mode and state both before and after the action that no payment was taken. Real account checkout remains disabled.
- Account-wallet verification passed with clean lint, **89 test files / 549 tests**, a successful isolated production build and **12/12 browser/API checks**. Disposable replica-set tests cover account isolation, idempotent replay, divergence, transaction enforcement, clamp/write-off and owner-scoped AI settlement. The browser check uses real encrypted JWT cookies and actual HTTP routes, proves a guest cannot read a wallet, proves one account remains at £0 while another reaches £10, and exercises the visible demo control. All databases were disposable; no payment provider, external identity, production database, R2 or paid AI call was made.
- Pull request `#21` merged to `main` at `8f3a5075629723fea3c40f09d0443f384e9d80c4`. Both pull-request verification runs, Vercel Preview and post-merge GitHub Actions run `46890857695` passed. Vercel Production reported Ready and visibly identified the custom-domain deployment as that commit. The new account and demo-wallet flags remain disabled, so deployment did not expose the feature or contact the configured MongoDB/SumUp services.
- Read-only configuration inspection found an inherited `MONGODB_URI` and legacy SumUp test variable names in Vercel, but no Auth.js/Google variables and no production account/demo-wallet opt-ins. No value was revealed or changed. The three Google Cloud projects visible to the signed-in operator have no OAuth clients and show that consent configuration is still required. Creating the consent configuration and persistent OAuth client requires explicit operator confirmation; selecting/approving the MongoDB target remains a separate data-environment gate.
- Added an account-owned persistent `ProcessingJob` foundation with immutable owner/type/idempotency/input revision, input/output object references, output expiry distinct from terminal success, bounded attempts, atomic leases/heartbeats, cancellation and safe errors. A reservation reference requires a Mongo transaction so a future D4 reservation and job intent cannot be committed separately. Expired jobs without a provider request ID are requeued; those with a provider request ID fail with `uncertain_provider_outcome` rather than being blindly executed or charged again. Pending dispatch state is persisted for a future worker/outbox dispatcher.
- Focused local evidence: `npm test -- --run lib/jobs/processing-jobs.test.js app/api/webhooks/sumup/route.test.js lib/payments/payment-verification.test.js` passed (**3 files, 10 tests**); focused ESLint passed. Tests use a disposable Mongo replica set and mocked SumUp responses only. No payment API, external worker, R2, production database, migration or deployment was contacted.
- Broad unit run after these focused checks: **85 files / 530 tests passed**. The remaining four failures are all in the concurrently-added `lib/accounts/provider.test.js`: its test setup does not supply the now-required `MONGODB_URI`, so account configuration intentionally fails before its mocked identity path. This is outside B05/B06 ownership and must be repaired by the B03 owner before the full CI gate can pass.
- `npm run lint` and the isolated production build passed after the concurrent build completed. The pre-existing optional `undici` conversion warning remains; it is unrelated to this work and still needs the previously recorded B06 hosting review.
- Remaining D4 decision: choose and approve the retail entitlement unit/allowance, price table and currency conversion source, reservation maximums and cancellation/failure/refund policy. The legacy shared balance is quarantined and will not be assigned to customers. Demo credit may be enabled explicitly for testing, but it is not cash, a purchase or a finished billing design; real account checkout remains disabled.
- Remaining D3/D5 decision: choose a deployed worker/queue, retention periods and object-storage lifecycle/holds. The durable model is intentionally not wired into transcription/render admission yet; the existing in-memory jobs remain unsuitable for production recovery and must not be represented as B06 complete.

## Execution log

- 23 November 2026: Rechecked baseline `b140685`; no tracked changes. Confirmed session adoption in render/transcription, query-session media access, body-session cleanup, public-generation mutation and conversion polling access gaps. Starting regression coverage and boundary fixes.

- 24 November 2026: B01 boundary regressions and full unit/integration suite pass (74 files, 455 tests). Lint passes; isolated production build passes. B02 browser smoke, fixture validation and final review remain in progress. No paid-service calls or live data changes.

- 24 November 2026: Full `npm run check:ci` passed: lint (zero errors/warnings), 75 unit/integration files / 462 tests, isolated production build, and all 7 browser/API checks. A final test-only cleanup-isolation change also passed its targeted suite and lint check. Verified the real rendered file with FFprobe. B01/B02 marked complete against the evidence below.

## B01 acceptance evidence — complete

- Implementer and reviewer: Codex implementation and self-review; no independent human review claimed. Source baseline `b140685`; changes remain local and uncommitted.
- Behaviour delivered: removed render/transcription owner-session adoption; removed body-session cleanup authority and raw session-query asset access; blocked cross-owner saved-generation edits/deletes and final-job-ID reuse; required conversion-job membership before polling/ingestion. Central storage helpers reject unsafe session/asset path segments.
- Media delivery: authenticated-encrypted tokens grant read access to one asset for 15 minutes without exposing the session bearer credential. Worker audio and background delivery use these tokens. Expired/tampered/wrong-asset tokens fail; cleanup invalidates reads by removing assets. Production fails closed without the configured secret.
- Admission: validate project and owned audio/background before creating render jobs. All relevant mutations check origin, enforce actual streamed request-size bounds and apply resource rate limits independently of credit flags. Cookie creation uses HttpOnly, SameSite=Lax and production Secure; cleanup expires the cookie. Active transcription prevents destructive cleanup.
- Redaction: removed upload filename logging and raw session/key logging from session R2 lifecycle messages. Proxy access logs must also redact capability query strings. Shared audio-save password removal remains explicitly deferred until B03 permissions exist.

| Surface | Access rule / evidence |
| --- | --- |
| Upload / background presign | Guest upload creates its own session; bounded and rate-limited; production cookie flags checked in Chromium |
| Asset GET | Owning cookie or single-asset expiring token; raw session query rejected; two real temporary sessions and token expiry/tampering tests |
| Render POST / poll / file | Owned assets before admission; invalid project queues nothing; wrong session denied; real owner render succeeds and file access remains owner-only |
| Transcription POST / poll | No asset-owner lookup/adoption; reattachment creates a fresh owned asset; existing polling owner check retained |
| Generation GET / media GET | Public reads remain supported; private reads still require ownership (existing and new regression suites) |
| Generation PATCH / DELETE / persistence reuse | Public visibility does not grant mutation; owner included in update filters; other-owner final-job reuse denied before audio promotion |
| Conversion POST / poll | Rate/size admission; only admitted job sessions can poll or attach output; queue-rejection logging handles a missing job safely |
| Background video complete | Ownership checked before storage verification/finalisation; anonymous and wrong-owner tests deny storage access |
| Cleanup | Cookie required; payload is never authority; active jobs protected; only current-session assets removed |

- Acceptance evidence: [two-session/storage/token tests](../tests/session-access.test.js), [token tests](../lib/security/asset-read-token.test.js), [admission tests](../lib/security/mutation-guard.test.js), route regression tests, and the [real HTTP/render check](../tests/browser/session-api.spec.js). Full output: [passing CI command](b01-b02-ci.log).
- Actual render: [one-second original-music MP4](b01-owned-render.mp4), [FFprobe result](b01-owned-render-probe.json): H.264, 1080 × 1920, AAC audio, 1.045333-second container duration. This validates the changed backend capability path; it does not complete B07's UI-export/device acceptance.
- Compatibility/rollout: no schema or live-data migration. Lost cookies require re-upload/reattachment; ownerless legacy records remain readable if public but cannot be claimed through the shared unlock. Drain old renders before deployment because legacy session-query URLs are intentionally invalid. Configure `ASSET_READ_SECRET` on all instances and the canonical `APP_ORIGIN` behind proxies. No deployment performed.
- Scope exclusions: recoverable accounts, durable identity revocation, global/distributed quotas, shared billing, title-triggered publication changes and durable jobs remain B03–B06.

## B02 acceptance evidence — complete

- Lint: repaired the three result handlers with stable callbacks usable by both request handlers and polling; reset fullscreen controls on the fullscreen prop transition rather than inside an effect; replaced the brand image with Next Image. Zero lint errors or warnings.
- Word board: confirmed the CSS/model's 60px desktop row, 40px wrapped tile, 3px shadow and 6px gap. Updated stale expected heights, page packing and audio-follow source-page mappings. No layout behaviour changed just to satisfy assertions.
- Fixtures: original review Mandarin audio and exact source text; original repeated musical phrase, silence, ambiguous non-lexical noise, malformed MP3 and deterministic lesson JSON. [Fixture provenance and limits](../tests/fixtures/README.md); [local decoding/upload checks](../tests/fixtures.test.js). The live-provider diagnostic is gated, excluded from default CI, and was not invoked.
- CI: checked in [GitHub Actions workflow](../.github/workflows/ci.yml), `check:ci`, `build:ci`, `test:browser`, and `test:live`. The same local CI command passed. Remote GitHub Actions has not been triggered. Builds use `.next-ci`; the temporary smoke server blanks paid credentials, uses disposable storage and does not reuse another server.
- Automated coverage: **75 unit/integration files, 462 tests; 7 browser/API checks**. Chromium desktop 1440 × 1000 and Pixel 7 mobile emulation. Each viewport covers sample-loading transport, word selection, project import/editing, real upload, server recovery after clearing IndexedDB, playback after reload, and malformed-audio rejection. The seventh check performs real two-session HTTP ownership checks and a real owner MP4 render. Sample audio alone is substituted with the small original music fixture; API ownership and render checks are not mocked.
- Evidence: [full lint/test/build/browser output](b01-b02-ci.log), [final isolated cleanup test](b01-cleanup-isolation.log), [browser suite](../tests/browser/editor.spec.js), [API/render suite](../tests/browser/session-api.spec.js), [test configuration](../playwright.config.mjs), and [operator/test instructions](../README.md).
- Remaining limits: existing optional `undici` build warning recorded above; no physical device, Safari, production hosting or live-provider validation claimed. Native review, sung-repetition quality, public asset rights and actual customer UI export remain later acceptance gates.
- Live-service usage and cleanup: **no paid API, payment, production database or live R2 calls** for B01/B02. API/render tests used disposable local sessions, removed their assets, and shut down their own server. Evidence video/logs retained here; existing developer servers were not stopped.

- 24 November 2026: Continued into B03. Rechecked the existing session boundaries and identified provider choice (D2) as the remaining account-integration decision. Asked for any existing-provider preference; starting provider-independent profiles and ownership permissions. Usage allowance refreshed and work resumed in this chat; no usage-reset automation has been installed.


## B03 acceptance evidence — in verification

- Implementer/reviewer: Codex implementation and self-review; no independent review claimed. Baseline `b140685`, local uncommitted changes.
- D2 selected on 25 November: Auth.js with encrypted JWT cookie sessions; Google OAuth is the initial sign-in method. Replaces the provisional Clerk integration and preserves internal UUID ownership. No OAuth client created or live credentials changed.
- Delivered: server-verified JWT session identities; MongoDB-backed revocation checks; unique user profiles and server-managed roles; account-owned lessons, assets, processing jobs and payment-order fields; central permissions; sign-in/sign-up routes; stored language preferences; logout and retryable deletion.
- Private APIs use verified identity rather than caller-supplied user IDs, session cookies or known asset IDs. Reserved account storage namespaces cannot be claimed through legacy cookies even with accounts disabled. Private saved audio is proxied without shared caching/public redirect. Legacy records are not silently adopted.
- Guest path: public lessons remain readable, and the bundled sample loads locally in account mode. Expensive mutations and durable saves require sign-in. Browser autosave keys are account-specific and draft/audio caches are cleared on identity changes/logout; cross-tab hosted behavior still needs validation.
- Payments: account mode disables the shared checkout/balance and uses a zero-initialised per-account wallet. `CREDITS_ENABLED=true` gates and settles AI usage against that owner. A separately flagged £5 demo-credit button can fund testing without taking payment; real account checkout remains disabled pending D4. Purchaser-owned order reads remain covered.
- Deletion: tombstone and hide lessons first; reject new private requests; wait for existing work; retry failed audio/upload cleanup; erase lesson snapshots and finished local job data; then revoke all app sessions. The Google account is unaffected. Shared conversion results retain other users' membership. Minimal identity tombstones and existing accounting records remain. A local deletion guard also rejects stale profile lookups that complete after deletion starts. Multi-instance admission/deletion coordination and durable recovery are B06 requirements, not delivered here.
- Automated account evidence: [two-account integration tests](../tests/account-access.test.js) use disposable MongoDB and real temporary files/upload, with mocked external identity and R2 transport. Cover concurrent profile creation, another device, forged cookie/owner IDs, guest rejection, assets, render/transcription polling, private/public lessons and media, saving, preferences, logout, order access, deletion retries and provider outages. [Provider adapter tests](../lib/accounts/provider.test.js) verify the decoded-identity boundary and failure behavior; [Auth.js lifecycle tests](../lib/accounts/jwt-sessions.test.js) use real encrypted JWTs and Auth.js handlers to verify revocation, expiry, tampering, CSRF and session-update isolation. [Permissions tests](../lib/accounts/permissions.test.js) cover ownership and role separation; [conversion store tests](../lib/youtube-audio/job-store.test.js) cover deletion without removing another user's result.
- Previous verification (24 November, provisional Clerk): zero lint errors/warnings, 79 files / 487 tests, production build and 7 browser/API checks. [Historical B03 evidence](b03-ci.log). Auth.js verification is recorded below.
- Hosted acceptance still pending: live Google OAuth callbacks/recovery, cross-tab behavior, and private saved-audio reopening/deletion against staging storage. CI now includes a separate account-enabled browser server with real encrypted cookies, disposable MongoDB and synthetic identities; it does not perform a Google login. The Phase 1 account gate remains unchecked until live evidence exists.
- Publication caveat resolved by the B04 visibility changes below: new named saves are private and title edits do not publish. Live storage and migration acceptance still remain open.
- Compatibility: feature flag defaults off. Rebuild for authentication/public-key changes; no database backfill, ownership claim, live migration or production deployment. README and `.env.example` document configuration, disabled payments and rollback limits.
- Live-service use: no paid AI, live identity-provider backend, SumUp, production MongoDB or R2 calls. Test databases/files are disposable; evidence retained locally.

- 24 November 2026: Account foundations and opt-in UI integrated. Original full CI remained green (470 unit/integration tests plus 7 browser/API checks). New account and provider checks passed; fixed deletion visibility and completed-job cleanup; isolated browser autosaves by identity. Final full CI rerun started before recording final counts.

- 24 November 2026: Final B03 local CI passed: 79 files / 487 tests, lint, production build and all 7 desktop/mobile browser/API checks, including real MP4 rendering. Tracker remains **In verification** for D2 and hosted account/recovery acceptance. No live services, migration or deployment performed.

- 25 November 2026: User selected Auth.js with JWT sessions. Replacing Clerk SDK/UI with Auth.js, preserving verified ownership and immediate logout/deletion revocation through MongoDB session grants. Google OAuth is the initial login method; no Google application or credentials have been provisioned. Verification in progress.


### B03 Auth.js/JWT update — 25 November 2026

- D2 resolved to the user's Auth.js/JWT choice. Clerk SDK, provider calls and UI removed. Auth.js v5 is pinned to `5.0.0-beta.32` (prerelease); Google OAuth is the initial sign-in method. No external project or credentials created.
- JWT sessions use Auth.js encryption and HttpOnly/SameSite cookie handling. Tokens are not stored in localStorage. A server-side session grant binds each token to the internal user, provider subject and absolute seven-day expiry. Every private request checks revocation; expired grants are rejected independently of MongoDB TTL cleanup.
- Session updates cannot override identity, ownership or roles. Logout revokes one session, including Auth.js's standard sign-out event; copied cookies fail afterwards. Deletion revokes all of that user's sessions and finalises the profile tombstone atomically in MongoDB. Failed finalisation rolls back revocation so cleanup can be retried. The Google account is unaffected. Account mode requires a replica set/Atlas for this transaction.
- Local tests use real Auth.js encryption, cookie decoding and CSRF/sign-out handling with disposable MongoDB. Added tamper/expiry/unknown-token rejection, no privilege escalation through session updates, cross-device revocation scope and atomic deletion rollback checks.
- Browser verification now has an account-enabled production server in addition to the legacy smoke server. Synthetic JWT cookies exercise actual HTTP ownership, preferences, upload, logout and deletion routes; no test login endpoint or production bypass was introduced. Guest sample playback and the Google sign-in screen are also verified. This does not exercise Google's OAuth callback or account recovery.
- Browser testing exposed and fixed an invisible guest hint and ambiguous language-select labels. Guests no longer see the durable-save control for the local demo.
- Configuration documented in `.env.example` and README: `AUTH_SECRET`, canonical `AUTH_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, MongoDB. These Auth.js settings are absent from the local environment. Account mode stays off until configured and live sign-in/recovery is verified.
- Added `npm run auth:readiness`, which loads the normal application environment, fails closed on a disabled account flag or missing/unsafe Auth.js, Google, origin or MongoDB configuration, and prints the exact callback URL without exposing credential values. A synthetic complete configuration passed; the current local environment correctly fails because `AUTH_ENABLED`, `AUTH_SECRET`, `AUTH_URL`, `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are absent. This preflight does not replace live OAuth verification.
- Final `npm run check:ci` passed: zero lint errors/warnings, **80 files / 497 unit/integration tests**, production build and **10 browser/API checks**, including three account-enabled checks. Evidence: [Auth.js CI output](b03-authjs-ci.log). Existing optional `undici` build warning remains. No live Google, paid AI, payment, production database or R2 calls were made.

- 25 November 2026: Auth.js JWT replacement verified locally; D2 implementation complete, B03 remains **In verification** only for real OAuth/recovery and staging acceptance. Configuration examples and operator instructions updated. No deployment performed.

- 25 November 2026: User authorised B04 private-by-default saves and explicit publish/unpublish controls. Starting independent visibility, owner-only mutations, dashboard controls and access/cache regression coverage. Preserve legacy visibility through a read adapter; no live records will be migrated in this step. Full retention/migration acceptance remains open.


## B04 acceptance evidence — visibility controls complete; remaining package in progress

- Date: 28 November 2026. Implementer/reviewer: Codex implementation and self-review, no independent review claimed. Changes remain local and uncommitted on baseline `b140685`.
- Delivered: new `visibility` field defaults to private, independent of title. Removed the title-to-publication model rule and rename side effect. New saves (including titled and processing-job saves) are private; save payload visibility/public fields do not publish. Existing saves keep their visibility.
- Owner controls: Lessons cards show Private/Public and ownership. Account owners can publish/unpublish directly; publication asks for confirmation and explains exposure of text, translations, source details and stored audio. Only owners see management controls. Shared reading does not grant edit/delete/publication rights. Legacy editing retains both session ownership and unlock requirements.
- Mutation behavior: PATCH validates explicit `title` and/or `visibility`, rejects arbitrary fields, and includes the owner in its atomic update predicate. Rename never writes visibility or legacy publication provenance. Concurrent rename and unpublish leave the lesson private, verified through actual HTTP with real JWT cookies.
- Compatibility: a read adapter preserves historical publication only when the new visibility field is absent. New explicit/private/invalid values cannot fall back to old public flags. Reads do not migrate data; explicit visibility changes update the field and compatibility mirror. No legacy ownership claims or live migrations performed.
- Revocation: listing, lesson JSON and saved-audio responses are `private, no-store` with `Vary: Cookie`; removed all permanent public R2 redirects from saved-lesson media. New non-owner requests are denied after unpublish, while the owner retains access. Existing downloaded copies cannot be recalled.
- Storage limit: application controls do not restrict an independently public R2 bucket or old CDN URLs/caches. Before rollout, inventory and restrict that storage and purge old cached access. No live bucket permissions, CDN state or objects have been changed; full revocation against real hosting is not claimed.
- Tests: added model/compatibility cases, named-private-save and hostile-save-payload checks, owner-only publish/unpublish, anonymous metadata/media/listing access before/after revocation, invalid mutation rejection, legacy-read preservation, and rename safety. Updated old expectations that intentionally required title-triggered publication. Existing owner/session protections remain tested.
- Browser evidence: a real editor import/upload/save produces a named private lesson; cancelled publication leaves it private; confirmed publication exposes it to a second account; only the owner has controls; unpublish removes public reads/listings; concurrent rename/unpublish remains private. Browser authentication uses synthetic, genuinely encrypted JWTs and disposable MongoDB, not a mock permissions endpoint.
- Full verification: `npm run check:ci` passed: **81 test files / 508 unit/integration tests**, zero lint errors/warnings, production build and **11 browser/API checks**. Evidence: [B04 CI log](b04-ci.log). The pre-existing optional `undici` build warning remains. A final helper change also covers Mongoose document inputs; the affected visibility/account suites passed **22 tests** and lint passed again. [Final targeted evidence](b04-final-visibility.log).
- Remaining package scope: D5 retention/audio guarantees; approved staging/live inventory and native backups; ownership application migration; reconciliation/rollback rehearsal; retention holds/reference-aware cleanup; private R2/CDN rollout and real saved-audio cross-device checks. These are not marked complete by the visibility or migration-preparation work.
- Audio persistence is now an explicit save-time choice: either a stored audio copy or a reference-only lesson. The UI makes clear that stored audio has no guaranteed launch retention window while D5 remains open and that a reference-only lesson needs source access plus re-conversion/re-upload before playback. Lessons cards repeat the actual state instead of implying audio is recoverable.
- Live-service usage: no paid AI, live OAuth, payment, production database or R2 requests. All application tests use disposable local state. No deployment or data migration.

- 28 November 2026: Continued B04, completed private-default and publish/unpublish paths, and passed full local CI. Kept the work package In progress for the remaining retention/migration/storage scope, with the requested visibility deliverable complete.

- 29 November 2026: Added lesson schema version 1 and a read-only `b04:legacy-audit` operator command. Inventory reconciles ownership, legacy publication, lesson/project schemas, lifecycle, generation/session R2 objects, shared wallet, orders, usage, refunds, webhooks and ledger links. Dry-run plans preserve publication, accept only reviewed session-to-existing-profile mappings, quarantine unmapped data and never move the shared wallet. Output is redacted and deliberately non-executable; reports and mapping patterns are ignored by Git. Added an operational runbook with backup/restore, review, batching and rollback gates. Targeted audit/R2 checks passed (15 tests). Final verification passed: zero lint errors/warnings, **82 test files / 515 tests**, isolated production build, and **11 browser/API checks**. Inventory and plan modes were also exercised as separate CLI processes against a disposable MongoDB database; counts reconciled, one metadata operation was proposed, content/identifiers stayed redacted and the wallet stayed quarantined. The previously recorded optional `undici` build warning remains. No environment credentials were used and no external data was read or changed.

- 30 November 2026: Inspected configuration names only and found Mongo/R2 credentials in `.env.local` without an explicit staging/production designation; no connection was attempted. Added a fail-closed target guard requiring `--environment`, `B04_DATA_ENVIRONMENT`, an exact expected database and, for R2 scans, an exact expected bucket. Reports include only hashed target references. The current unlabeled configuration was rejected before connection; a disposable staging-labelled MongoDB rehearsal passed with reconciled/redacted output. Full verification passed with clean lint and **83 test files / 521 tests**. No external data or service was read or changed.

- 30 November 2026: Completed a computer-use run with the configured OpenAI credential and the 11-second Mandarin fixture. The run isolated MongoDB in a disposable replica set and disabled accounts, credits, R2, YouTube conversion and payments. Upload, language selection, two real app AI requests, five-line translation/romanization, five-line timing, playback reset and word-board reveal all worked; both AI routes returned HTTP 200 and the browser console was clean. Found a stale success-message counter (`Timed 0 of 5`) despite correct 5/5 timing. No Atlas/R2/payment data was accessed and nothing was saved or published. Evidence: [live API UI test](LIVE_API_UI_TEST_2026-11-30.md).

- 30 November 2026: Corrected Chinese Word Board granularity after the live run showed whole phrases as cards. Added shared lexical segmentation for unspaced Chinese/Japanese text, supplied exact tokens to the OpenAI word-meaning request and rejected responses that merge/split them. Imported Chinese without word metadata uses the same fallback. A second isolated real-OpenAI computer-use run produced **21 separate lexical cards across five lines**, with individual glosses and pinyin; both AI phases returned HTTP 200. Full `npm run check:ci` passed with **84 test files / 527 tests**, production build and **11 browser/API checks**. The first CI attempt was correctly stopped by generated `.next-live-*` files; those isolated-output directories are now ignored by Git and lint. Evidence: [corrected card screenshot](chinese-word-cards-2026-11-30.jpg).

- 1 December 2026: Continued B03/B04 while B05/B06 ran in a separate chat. Added credential-safe account readiness preflight and four unit checks; the relevant identity/visibility suites passed **39 tests** and changed-file lint passed. A fresh isolated production build succeeded, retaining the recorded optional `undici` warning. All **4 account browser checks** passed against the rebuilt bundle, including two-account isolation, another-device recovery, copied-token revocation, private saves, explicit audio-persistence wording and publish/unpublish revocation. No external identity, database, R2, payment or AI service was contacted. B03 remains In verification for real Google OAuth on an approved deployed origin; B04 remains In progress for D5 and approved staging inventory/storage/migration work.

- 1 December 2026: Prepared a safe internet preview path on `codex/public-preview`. Repaired the B03 provider fixture after MongoDB became a required Auth.js dependency; the broad suite now passes **86 files / 534 tests**. The isolated production build passes. Playwright was updated to allow an explicitly configured installed Chromium executable; all **11 browser/API checks** pass on desktop, mobile emulation and account mode. Added fail-closed Vercel Preview guards: inherited account, credit/payment and R2 settings are ignored unless `PREVIEW_AUTH_ENABLED`, `PREVIEW_CREDITS_ENABLED` or `PREVIEW_R2_ENABLED` is separately opted in. This allows real AI-backed preview testing without exposing legacy billing or unlabeled persistence. The existing Vercel project and Git connection were identified; no production deployment, payment or external database/storage call had been made at the time of this entry.

- 1 December 2026: Deployed commit `0479abd` as a Vercel branch preview and received successful Vercel and GitHub Actions checks. The remote CI gate passed **87 files / 538 tests**, build and **11 browser/API checks**. Computer-use verification on the deployed URL uploaded the 11-second Mandarin fixture and completed a bounded real OpenAI Generate + Time run: five translated lines, five timed lines and separate lexical Chinese cards were visible. Credits/checkout, accounts and R2 remained disabled by preview guards; no database, storage or payment service was contacted. Added equivalent production opt-in guards (`PRODUCTION_AUTH_ENABLED`, `PRODUCTION_CREDITS_ENABLED`, `PRODUCTION_R2_ENABLED`) before public promotion so inherited legacy variables cannot activate unverified systems. Evidence: [deployed preview screenshot](public-preview-live-2026-12-01.png).

- 2 December 2026: Merged pull request `#19` to `main` at `3efa2be9419ceddc0a18434dc00b1e442326691a` and promoted the guarded build to the public custom domain `https://cross-lang.volvox.site/`. GitHub Actions run `46565977659` and the Vercel production deployment both completed successfully; the anonymous origin returns HTTP 200 without Vercel access protection. Production computer-use verification uploaded `mandarin.mp3` and visibly rendered individual Chinese cards in the Word Board. A bounded direct production smoke call then exercised the same deployed API with the fixture: Generate returned HTTP 200 in **15.7 seconds** with **5 translated/romanized lines**; Time returned HTTP 200 in **3.1 seconds** with **5/5 lines timed**. Read-only safety probes confirmed credits disabled, account/Auth routes disabled, the durable dashboard disabled and background storage in local mode; no MongoDB, R2 or payment request was made. Evidence: [production screenshot](production-live-2026-12-02.jpg). This is a functional public AI editor preview, not yet a full account/persistence/payment launch.

- 2 December 2026: Fixed clipped English labels in the Word Board. The tile-width calculator was reading a misspelled property and therefore reserved width only for the source-language word; it now measures both the source word and English gloss while keeping the resulting card dimensions fixed during reveal. Long labels that reach the width cap wrap inside the card. Added a direct width regression and browser assertions that every English label stays within its card on desktop and Pixel 7. Verification passed with clean lint, **87 test files / 542 tests**, production build and **11 browser/API checks**. Pull request `#20` was merged to `main` at `6bc5c5da733b70de59b9b206c2a3261b6f8615ce`; Vercel production and GitHub Actions run `46854698128` succeeded. Computer-use verification measured all 335 English labels with zero overflow; [live evidence](word-board-translation-fix-live-2026-12-02.jpg) includes the formerly clipped “electricity” card.
