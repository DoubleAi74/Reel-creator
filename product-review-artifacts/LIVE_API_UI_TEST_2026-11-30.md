# Live AI UI test — 30 November 2026

## Scope and isolation

This was a real computer-use run through the local Cross Lang UI with the configured
OpenAI credential. The input was the repository's non-sensitive 11-second Mandarin
fixture (`tests/fixtures/mandarin.mp3`). To avoid touching an unidentified live target,
the server used a disposable MongoDB replica set and explicitly disabled accounts,
credits, R2, YouTube conversion and all SumUp keys. No configured Atlas database, R2
bucket, identity provider or payment endpoint was read or changed.

Credential presence was checked without printing values. `.env.local` contains OpenAI,
YouTube conversion, Atlas MongoDB, R2, SumUp test and SumUp live credentials. Credits
are enabled and SumUp mode is `live` in that file. Google OAuth/Auth.js credentials are
not present. MongoDB and R2 do not have the B04 staging/production target labels, so the
legacy audit correctly remains blocked from connecting.

## Observed flow

1. Opened the real editor at `http://127.0.0.1:3120`.
2. Uploaded the Mandarin MP3 through **Choose MP3**; UI reported `00:11 · ready`.
3. Selected **Chinese** and ran **Generate + Time**.
4. Two application calls to `POST /api/ai/transcribe` returned HTTP 200 in 19.4s and
   2.5s. The UI produced five source lines with English translations, romanization and
   word-board meanings.
5. Timing produced five finite starts: 0.00s, 1.86s, 4.86s, 6.24s and 8.22s.
6. Playback advanced through the translated preview and reset to 0.00s at the end.
7. Selecting a word-board tile revealed its gloss, romanization, source phrase and
   full translation. Browser console inspection showed no warnings or errors.

## Finding

The generated data is correct, but the completion copy is internally inconsistent.
The pipeline card says **5 of 5 lyric lines timed** and the Lyrics editor says
**5 timed · 0 untimed**, while the persistent generation success message still says
**Timed 0 of 5 lines (0 measured)**. This is stale state from the generate phase: the
later time phase updates `autoTimingState` but does not replace the earlier
`autoLyricsState.message`. It is a presentation defect, not a failed timing request.

## Chinese word-card correction

The first live run exposed a second learning defect: the meanings prompt required
whitespace tokenization, so an unspaced Chinese line became one phrase-sized card.
The implementation now uses deterministic lexical segmentation for Chinese/Japanese
scripts, sends the exact tokens to the meanings call and rejects responses that merge
or split them. The same segmentation is the fallback for imported Chinese text without
word metadata.

A second isolated computer-use run made real OpenAI calls through the corrected app.
Both app phases returned HTTP 200 in 13.3s and 2.3s. The five lines produced 21
separate lexical cards, including `今天`, `天气`, `很好`, `朋友`, `音乐`, `语言` and
`认识`, each with its own contextual English gloss and pinyin. Full CI then passed:
84 test files / 527 tests, production build and 11 browser/API checks. The existing
optional `undici` build warning remains.

## Evidence

- [Completed pipeline screenshot](live-ai-pipeline-2026-11-30.jpg)
- [Word-board screenshot](live-ai-word-board-2026-11-30.jpg)
- [Corrected Chinese word cards](chinese-word-cards-2026-11-30.jpg)

No save, publish, export, payment, external storage or production-data action was
performed.
