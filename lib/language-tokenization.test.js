import { describe, expect, it } from "vitest";

import { tokenizeDisplayWords } from "./language-tokenization.js";

describe("tokenizeDisplayWords", () => {
  it("segments unspaced Chinese into lexical words", () => {
    expect(tokenizeDisplayWords("今天天气很好", { languageId: "zh" })).toEqual([
      "今天", "天气", "很好",
    ]);
    expect(tokenizeDisplayWords("一边听音乐", { languageId: "zh" })).toEqual([
      "一边", "听", "音乐",
    ]);
  });

  it("auto-detects Han text and excludes punctuation", () => {
    expect(tokenizeDisplayWords("我想和朋友一起去公园。", { languageId: "auto" })).toEqual([
      "我想", "和", "朋友", "一起去", "公园",
    ]);
  });

  it("preserves whitespace tokenization for other scripts", () => {
    expect(tokenizeDisplayWords("Hello, world! (test)")).toEqual([
      "Hello", "world", "test",
    ]);
  });
});
