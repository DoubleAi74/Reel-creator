# Cross Lang implementation plan

Status: Proposed. Implementation has not started.

Prepared 23 November 2026 from the [product review](product-review.html) and [live test evidence](test-results.json), against source commit `b140685`. The user has authorised planning only. This document does not authorise code changes, migrations, infrastructure provisioning, payments, publication or deployment.

Cross Lang should help learners understand personally interesting audio, practise useful phrases and remember them. Reels should introduce new people to specific lessons and let learners share a discovery. Deliver the launch blockers first, then a complete learning journey, then acquisition through reels. Keep the existing editor as a studio for preparing and correcting material.

## Scope and planning assumptions

The proposed first release is a responsive web learning experience with reliable downloadable MP4 reels. Retain Next.js, MongoDB, R2, Remotion and the existing service integrations unless a focused architecture decision establishes a reason to replace one. A native mobile app, a public social feed, unlimited processing, advanced creator tools and broad language expansion are outside this release.

Start with one supported language community, English explanations and a small reviewed catalogue. Build language fields so another explanation language can be added later. The launch language is undecided; the existing Hindi material makes a useful evaluation candidate, not evidence of demand. The Chinese segmentation failure must be fixed before Chinese is described as supported. Unsupported imports should be clearly experimental or unavailable, never silently equivalent to supported languages.

Phase gates describe evidence required to proceed, not calendar promises. Product decisions belong to the product owner; engineering and QA roles below identify responsibilities rather than assigned people. Re-estimate each work package after the foundation decisions and hosting spike. Do not hide uncertainty inside a fixed delivery date.

## Baseline and implications

| Evidence | Implementation consequence |
| --- | --- |
| A render request with a known test audio ID issued its owning session cookie; another test file became readable | Fix ownership recovery immediately, before exposing more users |
| Mandarin sentences became single vocabulary tiles; a known spoken character was omitted | Replace whitespace-only segmentation and preserve source evidence |
| Hindi generation omitted content recognised by the timing pass, while reporting high confidence | Add completeness checks independent of alignment confidence |
| Server MP4 export worked; the actual Export button failed with “Invalid state” | Validate and replace the customer flow; do not assume its precise failure cause |
| Approximately 2.12p estimated AI cost produced 1p of debits; the Hindi run charged zero | Preserve fractional usage, separate costs from retail pricing and reserve quota |
| Shared wallet/password and browser-session ownership | Introduce customer identity and migrate legacy resources deliberately |
| Naming a saved project makes it public | Separate title, ownership and visibility |
| Production build passed; 3 word-board tests and 4 lint errors failed | Establish a passing CI baseline with meaningful regression coverage |
| Private save/read/audio and browser recovery worked | Preserve these behaviours while changing ownership and persistence |

These are two short live inputs, not a language benchmark. The review did not validate physical phones, a deployed rendering worker, load behaviour or payment lifecycle. Those become explicit release tests below.

## Decisions to settle before dependent work

| ID | Decision | Proposed direction | Needed before |
| --- | --- | --- | --- |
| D1 | First learner community and supported languages | Interview one community; evaluate Hindi and Chinese fixtures; launch only languages that meet quality gates | Reviewed catalogue and public positioning |
| D2 | Authentication provider and recovery | A maintained identity provider, verified account identity, secure server sessions and account recovery; avoid inventing password storage | Account integration |
| D3 | Production job execution | Durable jobs with a worker capable of FFmpeg/Chromium, or a compatible managed renderer; benchmark a worker and the previously proposed Remotion Lambda option | Render and processing deployment |
| D4 | Retail allowance and failure policy | Clear processing allowances; internal costs stored precisely; release reservations for system failures and do not charge for unusable exports | Wallet schema, checkout and pricing UI |
| D5 | Storage and recovery promises | Private saved lessons with durable audio where permitted; separate retention for temporary uploads, saved audio and export files | Lifecycle jobs and customer copy |
| D6 | Rights and import scope | Reviewed, rights-cleared public examples; decide permitted private imports and public audio reuse with qualified advice | Public catalogue, YouTube positioning and reel publication |
| D7 | Initial platform promise | Responsive web learning on desktop and phones; downloadable MP4 on supported browsers; no screen-recording requirement | Device matrix and release messaging |

The older [Lambda plan](../Current%20.md%20docs/REMOTION_LAMBDA_EXPORT_PLAN.md) is deferred and includes shared-balance, non-refundable-debit, 15-minute output retention and desktop/native split assumptions. This proposal reopens reliable MP4 export as a priority, but does not silently approve AWS, reuse its prices or adopt its commercial policy. After D3–D7 are resolved, reconcile that plan and its progress file with the selected design. Preserve historical decisions as history, not competing active instructions.

## Delivery order and dependencies

| Phase | Work packages | Exit gate |
| --- | --- | --- |
| 0. Contain risks and establish a baseline | B01–B02 | Ownership regression closed; CI baseline understood and passing |
| 1. Make the product safe and dependable | B03–B08 | Accounts, private persistence, billing, content quality and real UI export verified in staging |
| 2. Deliver a complete learning experience | L01–L04 | Learners complete a short lesson, save phrases and return to practise |
| 3. Connect reels to learning | R01–R03 | Reliable share output and an attributable path into a specific lesson |
| 4. Validate paid release | G01–G02 | Pilot evidence, payment validation, support and operational readiness |

Dependency sequence: B01 → B03 → B04; B03 → B05 → B06 → B07; B02 → B08; B04 + B08 → L01/L02 → L03 → L04; B07 + L02 + rights decision → R01/R02 → R03; all required gates → G02.

B02 and the content evaluation preparation can proceed independently after implementation is authorised. Rights and hosting decisions should be resolved early because they affect later scope. Independence here describes task dependencies, not a request to create additional agents.

## Phase 0 Contain risks and establish a baseline

### B01 Close session recovery and access bypasses

Priority: P0. Dependency: none. Responsible role: backend engineering, verified by QA.

1. Remove asset-ID-based adoption of an owning session from render and transcription entry points. An absent or mismatched identity must fail without issuing another identity’s cookie.
2. Audit upload, asset, generation, render, transcription, conversion, cleanup and background-video endpoints. Separate permission to read a public lesson from permission to edit, delete, process or spend against it.
3. Replace raw `sessionId` media query access with a narrowly scoped, expiring signed asset capability for trusted rendering, or authenticated delivery. Scope worker access to the required asset and purpose, not an entire user.
4. Validate input before admitting work. Add rate and size controls to upload, conversion and rendering, independent of whether the credits feature is enabled. A disabled billing flag must not disable security.
5. Review cookie lifetime, Secure/HttpOnly/SameSite settings, session revocation, browser-origin protections for mutations and log redaction. Remove the built-in audio-save password fallback when account permissions replace it.

Touchpoints: `app/api/render/route.js`, `app/api/ai/transcribe/route.js`, `app/api/assets/[assetId]/route.js`, `lib/files.js`, `lib/generations/visibility.js`, `lib/credits/unlock-cookie.js`, `lib/generations/save-audio-password.js` and all corresponding mutation routes.

Acceptance: repeat the review’s test using two disposable sessions and two assets. A caller with one known asset ID receives no owning-session cookie and cannot read another asset. Test anonymous, wrong-owner, expired-token, public-read and owner-write cases. Invalid render projects create no executable jobs. Never use existing customer content for these tests.

### B02 Restore CI and create reliable test fixtures

Priority: P0. Dependency: none.

Resolve the three `lib/word-board.test.js` failures by deciding intended wrapping/pagination behaviour and verifying actual layouts; do not simply copy current output into assertions. Repair the Effect Event misuse in `components/editor-shell.js` and effect-state issue in `components/preview-stage.js`. Address or document the image warning.

Create checked-in, small, rights-cleared fixtures: the original Mandarin narration/transcript from the review, a repeated-phrase music fixture with permission, silence, ambiguous audio and malformed media. Preserve exact expected source text. Separate unit/emulated tests from explicitly invoked live-provider tests. Default CI must not require paid keys or a production database.

Add CI commands for lint, tests and production build, plus a small browser smoke suite for sample loading, word selection, audio recovery and project editing. Build in an isolated directory or configured output directory so a running developer server is not disrupted.

Acceptance: lint has no errors, the intended test baseline passes, production build passes, and a fixture failure points to a user-visible behaviour. Record browser/device coverage separately from unit counts.

## Phase 1 Resolve the launch blockers

### B03 Establish customer identity and permissions

Priority: P0. Dependencies: B01, D2.

Add an identity adapter that yields a verified `userId` on the server, a user profile containing study/explanation language preferences, and explicit roles for ordinary users and operators. Keep reviewed samples available without signup; require identity before durable personal saves, costly private processing and purchases. Use a guest capability only for scoped demo state.

Add `ownerUserId` to lessons, assets, jobs, saved learning items and payment orders. Centralise read/write permission checks. Public lesson access must not grant modification or billing rights. Make account recovery, logout, session revocation and account deletion coherent across storage and jobs. Operator access must be separate from the old shared generation password.

Acceptance: two accounts remain isolated across every API, IDs cannot substitute for identity, public viewing cannot change the original, logout invalidates access, and an account can reopen its private work on another device.

### B04 Make persistence private and migrate legacy data

Priority: P0. Dependencies: B03, D5.

1. Introduce independent `title` and `visibility` fields; private is the default. Stop deriving publication from a non-empty title in the model and save routes. Make publish/unpublish explicit and show what becomes accessible.
2. Make durable saves include a documented audio-retention choice. Represent reference-only lessons honestly and show what is required to restore playback before the learner opens them.
3. Version the lesson/project schema; retain an adapter for existing JSON. Preserve original text, styles, timing and source references. Keep local recovery as a cache, not ownership proof.
4. Prepare a read-only migration inventory and backup: shared wallet, session-owned generations, public cards, assets, orders, usage and ledger links. Produce reconciliation counts before any write.
5. Do not allocate the shared balance to every new user. Resolve its owner or operator account explicitly. Do not claim legacy work using an asset ID or title. Use verified operator mapping or a reviewed possession-and-identity claim flow. Unmapped private data remains quarantined and recoverable.
6. Preserve existing publication choices until the owner’s migration policy is settled; report them for review. Do not silently republish private records or mass-delete old assets.
7. Implement idempotent, versioned migrations with dry-run output, conflict reporting, batched execution and before/after verification. Make cleanup respect references, active jobs and retention holds.

Touchpoints: `lib/models/Generation.js`, `lib/generations/*`, `lib/r2/*`, `lib/client-audio-store.js`, `lib/autosave.js`, dashboard routes and save UI.

Acceptance: a named private lesson stays private, public access is explicitly revocable, audio reopens cross-device, old JSON imports safely, repeated migration runs make no duplicates, and inventory totals reconcile. A migration rollback must preserve new customer ownership and ledger history.

### B05 Repair charging and payment ownership

Priority: P0. Dependencies: B03, D4.

Separate three concepts: provider cost, retail entitlement/price, and money received. Record precise internal usage using integer micro-units with an explicit currency and price-table version. Define currency conversion rather than relabelling provider prices as GBP. Review active rates before enabling charges.

For cost-based debits, carry fractional amounts forward across phases and runs per account; round only at the defined settlement boundary without erasing the remainder. If retail allowances replace these debits, map them explicitly to billable minutes or actions while retaining actual cost records. A displayed allowance and a cash balance must not be conflated.

Reserve a server-calculated maximum allowance before accepting expensive work. Use a transaction to create the job intent and reservation together. Settle once, release unused amounts and follow the agreed failure policy. Retried requests must reuse the same reservation. Define cancellation and uncertain-provider-completion treatment; do not promise exactly-once external execution where the provider cannot guarantee it.

Scope checkout reuse and order retrieval to the authenticated purchaser. Currently reuse searches by amount/currency, so adding a user balance alone is insufficient. Bind verified SumUp payments and refunds to that purchaser; preserve amount, currency, merchant and reference verification. Persist webhook events and process through a durable verifier rather than fire-and-forget work after returning the response. Reconciliation must work even if the browser never visits the payment return page.

Touchpoints: `lib/models/Balance.js`, `CreditLedger.js`, `PaymentOrder.js`, `UsageRecord.js`, `lib/credits/credit-service.js`, `lib/payments/*`, credit/order/webhook routes and repair scripts.

Acceptance: repeated sub-penny work accumulates according to the chosen policy; duplicate submissions/webhooks cannot double-charge or double-credit; concurrent jobs cannot overspend available allowance; a second user cannot reuse another user’s checkout. Sandbox tests cover success, failure, cancellation, delayed/duplicate events, mismatch, refund and reconciliation. Live checkout testing is a separately planned operation, never a default test.

### B06 Make jobs and media durable

Priority: P0. Dependencies: B03, B05, D3, D5.

Introduce persistent processing jobs for imports, generation, timing, render and payment verification. Each job stores owner, type, input revision, idempotency key, status, progress stage, reservation reference, attempt count, lease, heartbeat, timestamps, safe error and output references. Enforce unique owner/type/idempotency combinations and bounded admission.

Use states such as `queued`, `running`, `succeeded`, `failed`, `cancelled`, with output expiry represented separately. Claim work atomically with a lease. An expired lease may be reclaimed only under a defined retry policy; record provider request IDs and uncertain outcomes to avoid blind duplicate calls. Use a transactional outbox or an equivalent recoverable dispatch mechanism so committing a reservation cannot lose the job.

Store inputs/outputs in object storage with ownership metadata and signed access. Stop depending on isolate-local `/tmp` or process memory for recovery. Keep local disk only as worker scratch space. Scope deduplication to the owner unless sharing cached public material is explicitly permitted; a global conversion fingerprint must not merge private ownership.

Add per-account limits, shared rate limiting, queue ceilings, bounded retries, cancellation, orphan reconciliation and progress recovery after reload. Maintain authenticated status polling initially; streaming updates can wait.

Acceptance: terminate a staging worker mid-job, reclaim its lease and reach a terminal state without duplicate billing. Poll from another app instance. Test full queues, repeated submissions, object expiry, missing media and provider timeouts. Every accepted job becomes recoverable or explicitly failed.

### B07 Deliver MP4 through the real customer flow

Priority: P0. Dependencies: B06, D3, D7.

Run a bounded architecture spike comparing the existing render worker approach with the old Lambda proposal. Measure real deployment support for fonts, FFmpeg, Chromium, video backgrounds, signed media access, cold start, concurrency and cost for 15-, 30- and 60-second fixtures. Verify current vendor requirements during the spike; do not adopt historical prices or SDK assumptions.

Implement a renderer interface behind the durable job API. Make standard 1080 × 1920, 30fps, H.264/AAC MP4 the initial contract. Bundle browser binaries and fonts at deployment rather than downloading them on first customer use. Preserve the existing timing compensation only after alignment validation. Select a supported initial set of backgrounds; clearly disable unsupported combinations.

Replace the main Export button’s tab-recording path with estimate → start job → progress → download/retry. Record a project revision so subsequent edits do not change an in-flight export. Let the user leave the page and return. Retain completed files for the agreed window and show expiry before it happens. Regeneration must be explicit, including any cost.

Do not ask customers to share a browser tab or crop their screen recording. Transparent/chroma output remains an advanced deferred feature. Capture the underlying “Invalid state” failure for diagnostics, but the new path does not depend on proving that specific cause.

Acceptance: actual UI export succeeds on the supported desktop and phone browser matrix against deployed staging. Verify file dimensions, codecs, duration, audio presence and multilingual glyphs; inspect beginning, middle and end for clipping and audio/text drift. Test denied access, worker failure, cancellation, reload, retry, expiry and failed-download recovery. A server-only smoke test is insufficient.

### B08 Make content complete and language-aware

Priority: P0 for advertised languages. Dependencies: B02; B06 for durable execution integration.

Preserve immutable raw transcription and its evidence separately from cleaned display text. Make every correction traceable; do not silently paraphrase what was spoken. Keep line revisions and mappings through translation, timing and manual edits.

Replace whitespace-only segmentation with a per-language strategy. Store stable token IDs and source spans, document whether offsets use Unicode code points or another representation, and test Unicode normalisation and combining marks. Represent words and multiword learning phrases separately. Chinese must segment meaningful vocabulary rather than entire sentences; do not substitute arbitrary character splitting. Map pinyin/romanisation, contextual meanings and timing to these spans.

Compare generated lesson coverage against timing transcript evidence and speech regions. Detect missing phrases, unrepresented repetitions, suspicious long gaps and unmatched evidence. Instrumental sections must not produce false missing-text warnings. Separate transcription confidence, alignment confidence and completeness. When uncertain, retain the source, flag the specific passage and offer correction/reprocessing; do not return a reassuring global “Done” label alone.

Create a native-reviewed evaluation set per launch language covering normal speech, sung speech, repeated choruses, noise, clipped starts, code switching, idioms and silence. Include the exact Mandarin omission and Hindi missing-phrase regression. Measure transcription edits, omission rate, boundary quality, meaning correctness and alignment error independently. Review results by language, not only aggregate averages.

Touchpoints: `lib/ai/openai-lyrics.js`, `lib/lyric-quality.js`, `lib/lyric-timing.js`, `lib/word-board.js`, `lib/word-meanings.js`, project validation and word-board UI.

Acceptance: the known source `今天的天气很好` is preserved or visibly flagged; `我想和朋友一起去公园` contains meaningful word units; known missing phrases trigger a completeness warning. Correcting text invalidates dependent annotations predictably. Freeze a reviewed holdout set and quality thresholds before release; no known critical omission or meaning error may remain in the public starter catalogue.

## Phase 2 Complete the learning experience

### L01 Make the first minute useful

Dependencies: B04, B08, D1, D6.

Create a learner home with “Try a short lesson,” study-language choice and an optional import action. Provide three to five reviewed, rights-cleared 20–40 second examples for the launch community. Precompute their annotations so starting a demo requires no paid API call, signup or password. Start at the meaningful phrase instead of 41 seconds before it.

Persist study and explanation languages in the profile and lesson. For the initial English-only explanation scope, say so clearly. Default personal imports to auto-detection with confirmation when ambiguous. Show estimated processing cost/time, supported formats and progress in ordinary language. Add commonly used phone formats only after probing, normalisation, limits and adversarial media validation are implemented.

Move JSON, pipeline phases and layout controls into an advanced studio. Extract focused workflow hooks/components from `editor-shell.js` as each feature changes; avoid a large unrelated rewrite. Keep backward links to existing projects.

Acceptance: a new guest can hear a phrase and reveal its meaning without setup; restarting a demo is immediate; empty/error states lead to a useful next action. Instrument time to first phrase interaction and first exercise completion.

### L02 Turn the word board into a phrase lesson

Dependencies: L01 and token model from B08.

Use one prominent active phrase with original script, independently revealable pronunciation and natural translation. Tapping a word opens contextual meaning, pronunciation, replay and save. Add phrase looping, short pre/post-roll, pause-after-phrase and pitch-preserving playback speeds. Give controls descriptive visible names; replace “F” and “Rm.” Preserve keyboard navigation, readable focus states and accessible names.

Explain a small number of useful constructions, idioms and poetic expressions. Distinguish literal meaning, natural translation and a conversational paraphrase. Tie explanations to source spans and a revision so they do not silently drift after edits. Avoid turning every phrase into an excessive AI explanation.

Acceptance: selection, playback and highlighting agree across line changes; phrase replay excludes adjacent speech where timing permits; uncertain timing is surfaced. Native readers can inspect original script without forced romanisation. Phone controls remain usable at large text sizes and in portrait/landscape.

### L03 Add practice and saved phrases

Dependencies: L02, B03/B04.

Implement three bounded exercises from reviewed lesson content: hear and choose the missing word, reconstruct a short phrase, and recall the meaning before revealing it. Use small, validated answer sets and accept documented equivalent answers. Avoid automatic exercises from uncertain passages. Preserve context and replay after mistakes.

Store saved phrases by owner, lesson revision and phrase ID, with a source-text/audio snapshot or a recoverable version reference. Save progress after each answer. Define a simple versioned review schedule using performance and due dates; keep it deterministic and configurable initially rather than adding a complex adaptive model.

Provide “Saved phrases,” “Due for review,” and “Continue learning.” Do not equate time spent or tiles tapped with mastery. Handle edits, deletions, revoked public lessons, expired audio and offline interruptions without orphaning the learner’s state or exposing removed material.

Acceptance: a learner completes practice, returns later and sees the correct due items on another device. Repeated answer submissions do not duplicate progress. A mistake schedules an appropriate retry. Account deletion removes or anonymises learning data under the defined retention policy.

### L04 Polish the complete journey and measure it

Dependencies: L01–L03.

Test a responsive learning path on physical iOS Safari and Android Chrome plus supported desktop browsers. Cover touch targets, screen readers, keyboard use, focus trapping, reduced motion, zoom, loading/error states and audio interruption. Optimise waveform/font loading and lesson payloads against a defined low-end device/network fixture.

Define events with stable IDs and a schema version: `demo_started`, `phrase_played`, `meaning_revealed`, `exercise_completed`, `phrase_saved`, `review_completed`, `lesson_resumed`. Do not log raw private lyrics, uploaded media URLs, passwords or authentication tokens. Separate guests, signed-in users, operator traffic and test sessions. Respect the chosen analytics consent policy.

Define activation as completing a short lesson exercise and saving a phrase. Report time to activation, completion, second-session return and review participation by cohort. Validate event deduplication and offline/retry delivery before interpreting funnels.

Acceptance: the complete learn/save/return path works on the device matrix; instrumentation can reproduce a manually observed session; no severe accessibility or task-completion issue remains.

## Phase 3 Use reels to attract learners

### R01 Create useful short learning reels

Dependencies: B07, L02, D6.

Add “Share this phrase” after a useful interaction or lesson completion. Offer two or three templates: phrase plus natural meaning, a short meaning-reveal challenge, and a pronunciation or expression insight. Start with 10–30 second clips, a readable original script, optional romanisation, translation, source attribution where required and a restrained Cross Lang call to action.

Derive safe layout margins from the chosen target platforms during implementation. Test long text, non-Latin scripts, RTL scripts if supported, background contrast and the actual downloaded file on a phone. Show a preview and the sharing rights/visibility implications before creating a public lesson. Exporting a private file must not silently publish its source lesson.

Acceptance: a learner can create a readable reel from an existing phrase without entering the studio. The output contains no private account data or unrelated content. Reels use only material allowed for that sharing mode; uncertain rights block public distribution without blocking private learning.

### R02 Send viewers to the exact lesson

Dependencies: R01, L03/L04.

Create an explicit published lesson snapshot and stable share slug with revocation. A link opens the relevant phrase, a playable permitted excerpt and one short practice action. Use platform-appropriate link placement; a URL or QR printed in a video is not automatically clickable. Provide a copyable caption/link and attribution parameters.

Keep preview text and social metadata free of private source information. Allow a useful guest exercise before signup. On signup, transfer guest progress through a scoped claim mechanism rather than adopting arbitrary session data. Rate-limit public access and keep public lesson reads distinct from private asset URLs. Prevent link previews and crawlers from firing billable processing.

Acceptance: a fresh mobile browser reaches the intended phrase from the share link, completes an exercise and can save after signup. Unpublished links stop serving protected content; cached metadata and media expiry follow the documented revocation policy. Requests never reveal the author’s wallet or private library.

### R03 Measure acquisition and retention together

Dependencies: R02, L04.

Add `share_created`, `share_downloaded`, `share_link_opened`, attributed `lesson_started`, `exercise_completed`, `signup_completed` and later `review_completed` events. A download is not proof of posting; an impression is not a learner. Deduplicate repeat opens and remove bots/previews from the main conversion funnel.

Run a small organic experiment with a reviewed set of clips and one variable at a time: hook, template or call to action. Track production effort and compute cost as well as engagement. Compare the number of viewers reaching a learning action and returning later. Decide whether shares predominantly come from learners or from operator-produced marketing; support both without conflating their funnels.

Acceptance: each clip has a traceable lesson destination and cohort; reports distinguish views, visits, activated learners, returning learners and paying users. Any posting campaign requires its own publication instructions; implementing this feature does not authorise posting to social accounts.

## Phase 4 Validate and release

### G01 Run a focused learner pilot

Dependencies: all P0 work and L01–L04; include reels after R01/R02 are ready.

Recruit 10–15 people from the chosen learner community and observe first use. Run the pilot for at least two weeks so returning behaviour can be observed. Ask participants to explain a phrase they learned, then check recall in a later session. Record where they need help and why they return or stop; do not rely only on satisfaction scores.

Proposed decision thresholds, to agree before recruitment: at least 8 of 10 observed first sessions complete the short lesson without facilitator intervention; median time to that completion under five minutes; zero unresolved ownership, payment or data-loss defects. Measure day-7 return and successful recall as directional evidence, not statistically established market benchmarks from such a small cohort. Any critical content error blocks that lesson/language until corrected.

If activation fails, fix the first lesson. If activation succeeds but return is weak, improve practice and lesson choice before adding acquisition volume. Validate willingness to pay with a concrete offer only after the product provides repeat value.

### G02 Complete the paid launch gate

Dependencies: B01–B08, L01–L04, D1–D7 and pilot findings. R01–R03 are required before treating organic reels as a validated acquisition channel.

Prepare a simple allowance-based offer after costs are measured. Show included usage, overage behaviour, storage/retention, cancellation and failure treatment. Publish accurate support, privacy and terms information; avoid promising fluent language learning from song translation alone. Test payment/account support procedures and provide an operator lookup by safe job/order reference.

Run an end-to-end staging release candidate with real configured services and a capped test budget. Verify two-account isolation, webhook reconciliation, a worker restart, deletion, backup restore, public-link revocation and the full mobile lesson/export journey. Test expected initial concurrency and overload recovery. Set alerts for elevated errors, stuck jobs, payment mismatches and unusual spend; record thresholds and responsible operator.

Deploy by feature flags and small cohorts, retaining a known-good artifact. Monitor the first customer cohort before widening access. Keep generation, rendering and new checkouts independently stoppable without disabling ownership checks or losing existing work. Roll back application behaviour using compatible schemas; repair financial discrepancies with compensating ledger entries, never by deleting accounting history.

Acceptance: the signed release checklist contains actual evidence for every required gate. No unchecked item is implied complete by a build passing. Public marketing claims match tested languages, devices and capabilities.

## Proposed data and API contracts

Names below are design targets. Extend existing schemas where semantics fit; do not create duplicate stores merely to match the names.

| Entity | Required fields and invariants |
| --- | --- |
| User | Verified identity ID, preferences, status, creation/deletion timestamps |
| Lesson and revision | Owner, independent visibility/title, source/explanation languages, source and retention metadata, original transcript, immutable revision, phrase/token annotations and quality flags |
| Asset | Owner, object key, media metadata, validation status, retention class, expiry, rights/reference information, reference count or equivalent deletion safety |
| Processing job | Owner, type, input revision, unique request key, reservation, state, lease/heartbeat, attempt history, output references and safe errors |
| Wallet and usage | Owner, precise balance/remainder or entitlement units, reserved amount, immutable ledger, currency and pricing versions; never client-controlled costs |
| Payment order | Purchaser, provider reference, amount/currency/merchant, verification state and idempotent credit/refund links |
| Saved phrase | Owner, lesson/revision/phrase IDs, permitted source context, saved date and recoverable media reference |
| Review state and attempt | Owner, saved phrase, scheduling version, due date, outcome, unique attempt ID; independent from other learners |
| Published lesson/share | Author, permitted immutable lesson revision, slug, visibility, revocation and attribution metadata |

Use a common error envelope such as `{code, message, retryable, correlationId}` with no internal secrets. Start-job responses include job ID and status; polling includes stage, progress when meaningful, safe retry guidance and result references. Return conflict/reused results for duplicate request keys. Quota denial creates no provider work. Worker-only routes require separate scoped credentials.

Learning endpoints should support lesson reads, phrase saving, practice attempts and due reviews. Treat the exact URL layout as an implementation decision; keep ownership and version rules identical across endpoints. Public shares use their own read contract, never a serialised private lesson record with fields removed ad hoc.

## Verification and release evidence

| Layer | Required coverage |
| --- | --- |
| Unit | Unicode spans, segmentation/merge invariants, pricing accumulation, review scheduling, visibility and validators |
| Integration | Ownership across routes, ledger/reservation races, job recovery, payment reconciliation, storage retention and migration idempotency |
| Browser | Guest sample → learn → signup/save → reload/cross-device; actual UI export; explicit publish/unpublish; actionable failures |
| Language QA | Native-reviewed source/meaning/segmentation/alignment, repeated material and the review regressions, frozen holdout samples |
| Real services | Separate staging credentials and budget; AI, conversion, R2, worker rendering and payment sandbox; no mocks presented as live validation |
| Operations | Restore drill, failed migration recovery, expired worker lease, object cleanup, provider outage, queue overload and account deletion |

For every work package, record changed files, meaningful checks, observed results, unresolved limitations, migration implications and rollout flags in the progress tracker. Test targeted behaviour first; broaden to CI and full staging workflows at the phase gate. Do not add tests that merely restate reversible cosmetic changes.

## Implementation handoff

When implementation is separately authorised, read this plan, the progress tracker, the original review, current repository guidance and the affected code. Recheck source drift before choosing a task. Start with B01 and B02; do not begin feature expansion while the ownership regression remains open. Resolve only the decisions needed for the next work package, documenting tradeoffs and final choices.

Keep changes in reviewable commits organised around user-visible behaviour. Prepare migrations and deployment artifacts with dry runs before applying them. Update documentation as choices become final, particularly the old export and credit plans. Do not mark any phase complete until its exit evidence exists. No implementation task is complete as of this document’s creation.
