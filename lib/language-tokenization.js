const BASIC_SURROUNDING_PUNCTUATION = /[.,!?;:()]/g;
const HAN_SCRIPT = /\p{Script=Han}/u;
const JAPANESE_SCRIPT = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

function whitespaceTokens(value) {
  return String(value ?? "")
    .replace(BASIC_SURROUNDING_PUNCTUATION, "")
    .split(/\s+/)
    .filter(Boolean);
}

function segmentationLocale(value, languageId) {
  if (languageId === "zh") return "zh";
  if (languageId === "ja") return "ja";
  if (JAPANESE_SCRIPT.test(value)) return "ja";
  if (HAN_SCRIPT.test(value)) return "zh";
  return null;
}

export function tokenizeDisplayWords(value, { languageId = "auto" } = {}) {
  const text = String(value ?? "").trim();
  if (!text) return [];

  const locale = segmentationLocale(text, languageId);
  if (!locale || typeof Intl?.Segmenter !== "function") {
    return whitespaceTokens(text);
  }

  const words = [...new Intl.Segmenter(locale, { granularity: "word" }).segment(text)]
    .filter((part) => part.isWordLike)
    .map((part) => part.segment.trim())
    .filter(Boolean);

  return words.length > 0 ? words : whitespaceTokens(text);
}
