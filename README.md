# Reel Creator

Next.js lyric video editor with staged AI transcription, timing, rendering, and
an optional Phase 2 credit dashboard.

Public production preview: [cross-lang.volvox.site](https://cross-lang.volvox.site/).
The editor and real AI Generate + Time workflow are enabled. Accounts, payments,
the durable lesson dashboard and R2-backed persistence remain fail-closed until
their separate production opt-ins and live acceptance checks are complete.

## Development

```bash
npm install
npm run dev
```

Useful checks:

```bash
npm run lint
npm test
```

## Credit Dashboard

The credit layer is behind `CREDITS_ENABLED=false` by default. Before enabling
it, copy `.env.example` to `.env.local`, fill the MongoDB, OpenAI pricing,
password, SumUp, and R2 settings, then follow [CREDITS_SETUP.md](./CREDITS_SETUP.md)
(setup, **sandbox E2E checklist**, backup/R2 lifecycle, deployment order, deletion).

Local Vitest coverage uses mocks/emulators only — see the mocked-infra caveat in
`CREDITS_SETUP.md`. Do not treat a green `npm test` as live payment/R2 validation.

Operational commands:

```bash
npm run credits:db-smoke
npm run credits:r2-smoke
npm run credits:sumup-smoke
npm run credits:payment-audit
npm run credits:r2-reconcile -- --dry-run
npm run credits:ledger-repair
npm run credits:ai-settle-repair
```

Rate-limit defaults (`GEN_RATE_MAX` / `GEN_RATE_WINDOW_SECONDS`) match
`.env.example` (20 / 3600). Limiters are per-process in-memory; see
`CREDITS_SETUP.md` §4 for multi-instance and `X-Forwarded-For` trust notes.

## Session access and verification (B01 / B02)

In legacy mode (`AUTH_ENABLED=false`), assets, processing jobs, cleanup and
saved-generation mutations require the owning session cookie. Knowing an asset ID no longer restores its owner session. A public
lesson remains readable, but its title, deletion and stored audio cannot be changed
by another session. If a cookie is lost, re-upload or reattach the local audio;
account mode supplies verified ownership across devices (see B03 below).

Set `ASSET_READ_SECRET` to a random secret of at least 32 characters on every
production app/worker instance. It encrypts and authenticates 15-minute,
single-asset read tokens used by renders. Render admission fails closed if it is
missing. Development uses an ephemeral process key. Rotation invalidates existing
tokens; deleting session assets also makes outstanding tokens unusable. Raw
`?sessionId=` asset URLs are rejected. Avoid recording token query strings in proxy
access logs. The app no longer logs raw session IDs or session R2 keys in asset
lifecycle messages.

Set `APP_ORIGIN` to the exact public origin, such as `https://app.example.com`
(without a trailing slash), when deploying behind a proxy. Otherwise mutation
origin checks use the HTTP Host and request scheme. These checks do not trust
`X-Forwarded-Host`. Session cookies are HttpOnly, SameSite=Lax, expire after 24 hours
and use Secure in production.

Upload, transcription, render, conversion, video finalisation and generation
mutations have bounded request bodies and per-process rate limits even with
credits disabled. Upload caps still use `MAX_AUDIO_MB`, `MAX_IMAGE_MB` and
`MAX_VIDEO_MB`; transcription reattachment is capped at 26 MiB including multipart
overhead, JSON at 1 MiB. Render allows 10 admissions per 10 minutes per IP/session;
conversion 20; upload and video operations 30; transcription and generation saves
60. Each resource also has a process-wide cap at 20 times its per-client cap.
Configure trusted proxy IP headers; distributed limits, durable queues and customer
allowances remain B05/B06 work. The audio-save password gate remains only in legacy mode. Account mode uses
verified ownership.

Install FFmpeg (`ffmpeg` and `ffprobe`) and the browser test binary, then run:

```bash
npx playwright install chromium
npm run check:ci
```

This runs lint, local unit/integration tests (including disposable MongoDB replica
sets), an isolated `.next-ci` production build, and Chromium smoke tests at desktop
and mobile sizes. `npm run build:ci` and `npm run test:browser` can be run separately.
The smoke server uses port 3100 (`CI_APP_PORT` overrides it), refuses to reuse an
existing server, stores assets in a disposable directory and blanks paid-service
credentials. It leaves a developer's `.next` output alone. GitHub Actions runs the
same sequence. Chromium mobile emulation is not evidence of physical-phone or
Safari compatibility.

The fixture corpus and provenance are in `tests/fixtures/README.md`. The smoke
suite uses the real local upload/asset routes; only the bundled sample's audio is
replaced with a small original musical fixture. `npm run test:live` is an optional
paid diagnostic gated by `RUN_LIVE_PROVIDER_TESTS=1` and `LIVE_APP_URL`; it makes one
Mandarin generation request, compares against the original text, and does not save
or publish the result. It is excluded from default tests and CI. It can expose the
known B08 content-preservation defect; it has not been run for B01/B02.

## Customer identity (B03, opt-in and awaiting hosted verification)

`AUTH_ENABLED=true` enables Auth.js with encrypted JWT cookie sessions, Google
sign-in, `/account` language preferences, server-verified logout and account
deletion. Auth.js was selected by the user on 25 November 2026, replacing the
provisional Clerk integration. `next-auth` is pinned to `5.0.0-beta.32`, the v5
release documented for this integration; it remains a prerelease dependency.

Configure the following in the target environment (never in client code):

- `AUTH_SECRET`: a random secret of at least 32 characters, e.g. generated with
  `openssl rand -base64 32`. All app instances must share it; rotation invalidates
  existing JWT cookies.
- `AUTH_URL`: the canonical origin, e.g. `http://localhost:3000` locally and
  `https://app.example.com` in production. Paths, query strings and credentials
  are rejected; production requires HTTPS except for localhost testing.
- `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`: a Google OAuth web client with the
  exact redirect URI `<AUTH_URL>/api/auth/callback/google`. Configure the consent
  screen and test users for staging. OAuth sign-in and recovery use Google;
  Cross Lang has no password database. Initial sign-in creates a profile.
- `MONGODB_URI` and `MONGODB_DB_NAME`: the profile and revocation database.
  Use MongoDB Atlas or a replica set: deletion finalisation uses a transaction.

The JWT stays in an HttpOnly, SameSite=Lax cookie (Secure over HTTPS). Nothing puts
it in browser local storage. Google access/refresh tokens and email addresses are
not copied into the session or ownership record. Only a validated Google subject
maps to the internal UUID; no automatic email-based account linking is enabled.
Auth.js validates OAuth PKCE and its sign-in/sign-out CSRF tokens.

Each login gets a MongoDB `auth_sessions` grant with an absolute seven-day expiry.
Private requests decrypt/validate the JWT and check its grant; the TTL index is
only garbage collection, not the expiry check. JWT cookie refresh cannot extend
that absolute lifetime. Logout revokes the current grant, including the standard
Auth.js sign-out endpoint, so replaying a copied JWT fails immediately. Other
devices remain signed in. Account deletion revokes all grants for that user.
Client session-update payloads cannot alter identity or roles. The app therefore
still requires MongoDB availability despite using the JWT session strategy.
Roles are server-managed and operator status does not grant content ownership.
Missing configuration or failed verification cannot grant private access.

No OAuth client, production credentials or real sign-in users have been provisioned
by this change. Live Google callback/recovery testing remains pending. Old Clerk
sessions/identities are not silently migrated or linked by email; there was no live
Clerk deployment in this work. Account mode remains off by default.

Run `npm run auth:readiness` before enabling account mode or starting staging OAuth
verification. It loads the normal Next.js environment, validates the account flag,
Auth.js secret, Google client configuration, canonical origin and MongoDB dependency,
then prints the exact Google callback URL without printing credential values. A
non-zero exit means sign-in is not ready. Passing this configuration check does not
replace a real Google login, logout/replay and recovery check on the deployed origin.

Assets and jobs use a reserved account storage namespace. The same identity can
reopen private work from another device; legacy cookies cannot claim this namespace,
even with account mode off. Existing session-owned records are not migrated or
claimed automatically. New saves are private regardless of their title; owners
can publish/unpublish from Lessons. Saved audio is always proxied with `private,
no-store`, including public lessons, so every new request checks current visibility.
Storage privacy, legacy migration and the remaining launch gates still need
verification before account mode is ready for users. See B04 below.

Guests can read public lessons and try the bundled sample locally. Upload,
processing and durable saves require sign-in. Browser draft/audio caches are
cleared at identity changes and logout. Demo edits do not transfer on signup yet.
Preferences are stored but do not override current editor language selections;
learner onboarding applies them in L01/L02.

Account mode never uses the legacy shared balance. Each signed-in user has a
separate transactional wallet and AI usage is attributed and settled against that
owner when `CREDITS_ENABLED=true`. Payment order reads remain owner-scoped.

For testing before a real checkout provider is selected, set
`DUMMY_PAYMENTS_ENABLED=true`. Vercel Preview and Production also require
`PREVIEW_DUMMY_PAYMENTS_ENABLED=true` or
`PRODUCTION_DUMMY_PAYMENTS_ENABLED=true`, respectively. The credit menu then
shows a fixed **Add £5 demo credit** button. It credits only the current account,
is idempotent per button request, and clearly states that no payment was taken.
It does not call SumUp, Stripe or any other payment provider. This is a demo
entitlement mechanism, not evidence of money received and not a paid-launch
checkout. Leave it disabled anywhere unlimited demo credit would be inappropriate.

With `CREDITS_ENABLED=false`, signed-in processing remains server-funded and
subject to the existing admission limits. Do not enable paid launch using the
legacy shared wallet or represent demo credits as purchased funds. The remaining
B05 reservation, fractional-cost and real payment lifecycle work still applies.

Deletion first tombstones the account and hides saved lessons, blocking new private
requests. Busy work returns 409; failed storage cleanup returns 503. The user can
retry DELETE from `/account`; cleanup must succeed before all app sessions are
revoked. The Google account itself is never deleted. Uploaded assets, saved audio, lesson snapshots and completed local job
results are removed. A minimal identity tombstone remains to prevent resurrection;
existing payment/accounting records remain separate. Active-work coordination is
per process. Final JWT revocation and profile deletion commit in one MongoDB
transaction; a failed finalisation keeps cleanup retryable. Distributed deletion
coordination and worker races still require B06 hardening before deployment. Exported/downloaded copies cannot be revoked.

`tests/account-access.test.js` exercises real temporary files and a disposable
MongoDB replica set with mocked external identity/R2 transport. It covers two users,
a second device, forged IDs, private/public lessons, media, saves, order reads,
logout, preferences and retryable deletion. `lib/accounts/jwt-sessions.test.js`
uses the real Auth.js session/CSRF/sign-out handlers and encrypted JWTs against
MongoDB to verify tampering, expiry, copied-token replay and account revocation.

The default `check:ci` also starts a separate account-enabled app on port 3101
(`CI_AUTH_PORT` overrides it) with a disposable replica set and synthetic identities.
Its browser tests use real Auth.js JWT cookies and actual HTTP routes for preferences,
upload, two-account isolation, another device, logout and deletion. Guest sample
and sign-in rendering are also covered. Test tokens are minted offline with a
CI-only secret: these checks do not complete a live Google OAuth callback. No
production/paid credentials are used. Real Google sign-in/recovery, cross-tab
behavior and staging storage must still be verified before enabling account mode
for users. Test setup creates no production bypass route or credentials provider.

References: [Auth.js installation](https://authjs.dev/getting-started/installation),
[JWT session behavior](https://authjs.dev/concepts/session-strategies), and
[Google provider setup](https://authjs.dev/getting-started/providers/google).

## Private saves and publication (B04, visibility controls delivered)

New lessons use `visibility: "private"`, whether saved from the editor or by a
processing job. A title has no effect on publication. The save dialog states the
private default; dashboard cards show Private/Public and owner-only controls.
Publishing asks the owner to confirm that lesson text, translations, source details
and any stored audio will become available to everyone in the public listing and
through the lesson link. Unpublish makes the lesson private again; it does not
delete the owner's lesson or stored audio.

`PATCH /api/dashboard/generations/:id` accepts `title`, `visibility` (`private` or
`public`), or both. Unknown fields/invalid values are rejected. A title-only update
never changes visibility; repeated saves preserve the existing record's visibility.
Save requests cannot opt into publication. Both title and visibility updates require
ownership and include that owner in the database update filter. In account mode,
verified identity supplies ownership. Legacy mode still requires the owning browser
session plus the existing unlock, never the shared password alone. Public readers
cannot rename, publish, unpublish or delete another user's lesson.

All listing, lesson JSON and saved-audio GETs use `Cache-Control: private, no-store`
and `Vary: Cookie`. Public audio no longer redirects to `R2_PUBLIC_BASE_URL`; it is
proxied through the visibility check. After unpublishing, new anonymous/other-user
requests return 404 and public listings omit the lesson. The owner can still open
it. Bytes or project copies already received by someone cannot be recalled.

**Storage deployment requirement:** the R2 bucket holding saved uploads must not
be directly public (including r2.dev access or a public custom domain). The app's
access checks cannot protect a separately public bucket. Old direct CDN links and
previously cached responses need an inventory, access-policy change and cache purge
before rollout. This work changed application behavior only; no bucket permissions,
cache, production objects or live database records were changed.

Compatibility is read-only: a record with no `visibility` field retains the old
`public === true && userTitled === true` interpretation. Explicit new visibility
always takes precedence, and invalid/present values fail closed. Renaming does not
change legacy publication flags. Explicit publish/unpublish writes the new field
and a compatibility `public` mirror. Existing legacy records are not mass-converted,
claimed, relabelled or deleted. Do not roll back to the old title-publishes build:
it could republish a private record on rename. A rollback must preserve the current
permission and publication behavior.

The durable generation envelope now records lesson schema version 1. Existing project
imports already adapt missing project versions as version 1 and reject unsupported
versions. The read-only `npm run b04:legacy-audit` command inventories ownership,
publication, schema, finance links and optional private R2 objects, then produces a
redacted, non-executable ownership/metadata dry-run. It never allocates the shared
wallet or changes data. It also refuses to connect until the requested environment,
configured environment label and expected database—and optional R2 bucket—match. See
[`product-review-artifacts/B04_MIGRATION_RUNBOOK.md`](product-review-artifacts/B04_MIGRATION_RUNBOOK.md).

Remaining B04 work: resolve D5 retention and audio promises, run and review the legacy
inventory against an approved staging clone, create and restore-test native backups,
implement/rehearse the separately reviewed compare-and-set migration, verify private
storage and existing CDN revocation, and test saved cloud audio across real devices.
Reference-only saves still contain lyrics/project/source data without an MP3;
retention guarantees have not changed. The save dialog now requires an explicit
choice between a stored audio copy and a reference-only lesson. Stored-copy wording
does not promise a retention window while D5 is open and tells the owner to keep the
source. Reference-only cards state before opening that playback requires source
access plus re-conversion or re-upload.

Verification: `tests/account-access.test.js` checks new/legacy visibility and
public-to-private metadata/audio access using disposable MongoDB and mocked R2
transport. `tests/browser/accounts.spec.js` saves a named lesson through the real
editor, exercises publish/unpublish controls with real Auth.js JWT cookies, denies
a second account, and checks concurrent title/unpublish HTTP requests. Default CI
uses no live identity, AI, storage or payment credentials.
