# B02 audio fixtures

These are local test inputs, not a public sample catalogue. No commercial song is added to this corpus.

- `mandarin.mp3`: the original synthetic narration created for the 23 November product review, copied without modification from `product-review-artifacts/mandarin.mp3`. `mandarin.txt` is the expected source text, including 的 in the first sentence. The app's observed generated output is **not** the expected transcript. Voice/tool publication rights still need the D6 review before use in marketing or the public demo.
- `repeated-phrase.mp3`: two identical, original three-note musical phrases, generated mathematically with a pause between repetitions. No singing or intelligible speech; expected transcript is empty. This tests repeated audio structure without introducing licensed recordings. A human-sung repeated-lyric fixture remains desirable for B08's completeness evaluation.
- `silence.mp3`: two seconds of silence; no words expected.
- `ambiguous.mp3`: deterministic quiet noise and formant-like bursts; no lexical source text. An empty/uncertain result is appropriate; invented confident lyrics are not.
- `malformed.mp3`: plain text with an MP3 extension; upload must reject it.
- `lesson.json`: original short Mandarin project with explicit word/gloss entries for deterministic browser tests. It exercises the editor; it is not an AI-quality assertion.

The new melody, noise, silence, lesson text and fixture generator are original work for this repository and may be reused with the project. Regenerate the three synthetic audio files using `python3 scripts/create-test-fixtures.py` (requires FFmpeg). The Mandarin narration is retained as review evidence; do not infer a commercial voice licence from its presence here.

Default tests validate local media handling and editor behaviour. They never call a paid transcription or conversion service. `npm run test:live` is a separately gated, explicitly configured diagnostic; it is not part of CI and its results do not silently redefine the expected text.
