import { describe, expect, it } from "vitest";

import {
  buildPageLines,
  buildPageLinesByHeight,
  buildScrollLines,
  calculateLinesPerPage,
  estimateLineWidth,
  estimateWrappedLineHeight,
  fitLayoutScale,
  getTileScaleDefault,
  getTileScaleLimits,
  measureTileWidth,
  prepareBoardLines,
  resolveWordInfo,
  splitWordsIntoRows,
  tokenize,
} from "./word-board";

describe("tokenize", () => {
  it("splits on whitespace and strips punctuation", () => {
    expect(tokenize("Hello, world! (test)")).toEqual(["Hello", "world", "test"]);
  });

  it("handles nullish input", () => {
    expect(tokenize(undefined)).toEqual([]);
    expect(tokenize("")).toEqual([]);
  });

  it("segments unspaced Chinese into lexical word cards", () => {
    expect(tokenize("今天天气很好")).toEqual(["今天", "天气", "很好"]);
  });
});

describe("resolveWordInfo", () => {
  it("prefers explicit gloss/roman on the word", () => {
    const info = resolveWordInfo(
      { text: "आज", gloss: "today", roman: "aaj" },
      { romanization: "x y", translation: "a b" },
      0,
    );
    expect(info).toEqual({ english: "today", original: "आज", roman: "aaj" });
  });

  it("falls back positionally to line romanization/translation", () => {
    const info = resolveWordInfo(
      { text: "से" },
      { romanization: "aaj se", translation: "today from" },
      1,
    );
    expect(info).toEqual({ english: "from", original: "से", roman: "se" });
  });

  it("falls back to the original text for roman when nothing else exists", () => {
    const info = resolveWordInfo({ text: "word" }, {}, 5);
    expect(info).toEqual({ english: "", original: "word", roman: "word" });
  });
});

describe("prepareBoardLines", () => {
  it("builds display lines from words with backrefs", () => {
    const lines = prepareBoardLines([
      {
        id: "l1",
        original: "आज से",
        romanization: "aaj se",
        translation: "today from",
        words: [
          { text: "आज", gloss: "today", roman: "aaj" },
          { text: "से", gloss: "from", roman: "se" },
        ],
      },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0].number).toBe(1);
    expect(lines[0].words[0]).toMatchObject({
      id: "l1-0",
      original: "आज",
      english: "today",
      roman: "aaj",
      wordIndex: 0,
      lineId: "l1",
      lineNumber: 1,
    });
  });

  it("preserves line and word timing metadata", () => {
    const lines = prepareBoardLines([
      {
        id: "l1",
        end: 2.7,
        original: "one two",
        start: 1.2,
        words: [
          { text: "one", start: 1.24, end: 1.52 },
          { text: "two", start: 1.72, end: 2.05 },
        ],
      },
    ]);

    expect(lines[0]).toMatchObject({
      end: 2.7,
      sourceId: "l1",
      start: 1.2,
    });
    expect(lines[0].words[0]).toMatchObject({
      end: 1.52,
      sourceLineId: "l1",
      sourceWordIndex: 0,
      sourceWordKey: "l1:0",
      start: 1.24,
    });
    expect(lines[0].words[1]).toMatchObject({
      end: 2.05,
      sourceLineId: "l1",
      sourceWordIndex: 1,
      sourceWordKey: "l1:1",
      start: 1.72,
    });
  });

  it("keeps repeated same text words distinct with source word keys", () => {
    const lines = prepareBoardLines([
      {
        id: "repeat-line",
        original: "go go",
        words: [
          { text: "go", start: 0.1, end: 0.3 },
          { text: "go", start: 0.4, end: 0.6 },
        ],
      },
    ]);

    expect(lines[0].words.map((word) => word.original)).toEqual(["go", "go"]);
    expect(lines[0].words.map((word) => word.sourceWordKey)).toEqual([
      "repeat-line:0",
      "repeat-line:1",
    ]);
  });

  it("tokenizes original text when a line has no words[]", () => {
    const lines = prepareBoardLines([
      { id: "l1", original: "one two three", words: [] },
    ]);
    expect(lines[0].words.map((w) => w.original)).toEqual([
      "one",
      "two",
      "three",
    ]);
  });

  it("builds separate fallback cards for unspaced Chinese", () => {
    const lines = prepareBoardLines([
      { id: "zh-1", original: "一边听音乐", words: [] },
    ]);
    expect(lines[0].words.map((word) => word.original)).toEqual([
      "一边", "听", "音乐",
    ]);
  });
});

describe("measureTileWidth", () => {
  it("uses the heuristic fallback when no measurer is given", () => {
    const width = measureTileWidth({ original: "ab", english: "x" });
    expect(width).toBeGreaterThanOrEqual(52);
    expect(width).toBeLessThanOrEqual(132);
  });

  it("clamps to the 52-132 range", () => {
    expect(
      measureTileWidth({ original: "veryveryverylongword", english: "alsolong" }),
    ).toBeLessThanOrEqual(132);
    expect(measureTileWidth({ original: "i", english: "" })).toBeGreaterThanOrEqual(52);
  });

  it("uses the injected measurer when supplied", () => {
    const width = measureTileWidth(
      { original: "abc", english: "def" },
      { measureText: (text) => text.length * 10 },
    );
    // max(52, 3*10+22, 3*10+16) = 52
    expect(width).toBe(52);
  });

  it("reserves fixed tile width for the full English label", () => {
    const width = measureTileWidth(
      { original: "学", english: "language" },
      {
        measureText: (text, kind) =>
          kind === "gloss" ? text.length * 10 : text.length * 20,
      },
    );

    // The one-character source only needs the 52px minimum. The English label
    // needs 80px plus its fixed 12px inset, so it must determine the card width.
    expect(width).toBe(92);
  });

  it("uses tighter mobile width limits and padding", () => {
    expect(measureTileWidth({ original: "i", english: "" }, { isMobile: true })).toBe(34);
    expect(
      measureTileWidth(
        { original: "abc", english: "def" },
        { isMobile: true, measureText: (text) => text.length * 10 },
      ),
    ).toBe(45);
    expect(
      measureTileWidth(
        { original: "veryveryverylongword", english: "alsolong" },
        { isMobile: true },
      ),
    ).toBeLessThanOrEqual(108);
  });
});

describe("estimateLineWidth", () => {
  it("sums tile widths plus gaps and padding", () => {
    const line = { words: [{ original: "a" }, { original: "b" }] };
    const width = estimateLineWidth(line, { boardScale: 1, isMobile: false });
    // two tiles >= 52 each + one 5px gap + padding 36
    expect(width).toBeGreaterThan(52 * 2);
  });

  it("uses the mockup's snug mobile tile widths", () => {
    const line = { words: [{ original: "a" }, { original: "b" }] };
    expect(estimateLineWidth(line, { boardScale: 1, isMobile: true })).toBe(79);
  });
});

describe("estimateWrappedLineHeight", () => {
  it("splits words into visual rows when a line is too wide", () => {
    const rows = splitWordsIntoRows(
      Array.from({ length: 8 }, () => ({ original: "word" })),
      {
        availableWidth: 260,
        boardScale: 1,
        tileScale: 1,
      },
    );
    expect(rows.length).toBeGreaterThan(1);
  });

  it("splits mobile rows too, so enlarged tiles do not overflow off the edge", () => {
    const rows = splitWordsIntoRows(
      Array.from({ length: 8 }, () => ({ original: "word" })),
      {
        availableWidth: 200,
        isMobile: true,
        tileScale: 1.28,
      },
    );
    expect(rows.length).toBeGreaterThan(1);
  });

  it("counts wrapped tile rows as taller than one ruled row", () => {
    const line = { words: [{ original: "a" }, { original: "b" }] };
    const height = estimateWrappedLineHeight(line, {
      availableWidth: 100,
      boardScale: 1,
      tileScale: 1,
    });
    // CSS: 60px ruled row + a 40px tile, 3px shadow and 6px wrap gap.
    expect(height).toBe(60 + 40 + 3 + 6);
  });

  it("uses the mobile row rhythm when estimating wrapped mobile lines", () => {
    const line = { words: [{ original: "a" }, { original: "b" }] };
    const height = estimateWrappedLineHeight(line, {
      availableWidth: 70,
      isMobile: true,
      tileScale: 1,
    });
    expect(height).toBeCloseTo(120);
  });
});

describe("fitLayoutScale", () => {
  it("returns tileScale when lines fit", () => {
    const lines = [{ words: [{ original: "a" }] }];
    expect(
      fitLayoutScale(lines, { tileScale: 1, availableWidth: 10000 }),
    ).toBe(1);
  });

  it("shrinks below tileScale when content overflows, bounded by min", () => {
    const lines = [
      { words: Array.from({ length: 30 }, () => ({ original: "word" })) },
    ];
    const scale = fitLayoutScale(lines, {
      tileScale: 1,
      availableWidth: 200,
      isMobile: false,
    });
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThanOrEqual(0.62);
  });

  it("does not shrink below tileScale on mobile", () => {
    const lines = [
      { words: Array.from({ length: 30 }, () => ({ original: "word" })) },
    ];
    expect(
      fitLayoutScale(lines, {
        tileScale: 0.82,
        availableWidth: 200,
        isMobile: true,
      }),
    ).toBe(0.82);
  });
});

describe("tile scale limits", () => {
  it("uses the mockup mobile defaults and keeps desktop unchanged", () => {
    expect(getTileScaleDefault(true)).toBe(0.82);
    expect(getTileScaleLimits(true)).toEqual({ min: 0.64, max: 1 });
    expect(getTileScaleDefault(false)).toBe(1);
    expect(getTileScaleLimits(false)).toEqual({ min: 0.82, max: 1.28 });
  });
});

describe("calculateLinesPerPage", () => {
  it("returns a small count on mobile", () => {
    expect(
      calculateLinesPerPage({ isMobile: true, showRoman: false, lineCount: 10 }),
    ).toBe(4);
    expect(
      calculateLinesPerPage({ isMobile: true, showRoman: true, lineCount: 10 }),
    ).toBe(3);
  });

  it("computes a desktop count >= 1 and capped by line count", () => {
    const count = calculateLinesPerPage({
      isMobile: false,
      showRoman: false,
      tileScale: 1,
      boardScale: 0.823,
      boardWidth: 900,
      lineCount: 8,
    });
    expect(count).toBeGreaterThanOrEqual(1);
    expect(count).toBeLessThanOrEqual(8);
  });

  it("reduces the desktop count when lines wrap", () => {
    const lines = [
      {
        words: Array.from({ length: 8 }, () => ({ original: "word" })),
      },
    ];
    const unwrapped = calculateLinesPerPage({
      isMobile: false,
      showRoman: false,
      tileScale: 1,
      boardScale: 0.823,
      boardWidth: 900,
      lineCount: 8,
    });
    const wrapped = calculateLinesPerPage({
      availableWidth: 260,
      isMobile: false,
      lines,
      showRoman: false,
      tileScale: 1,
      boardScale: 0.823,
      boardWidth: 900,
      lineCount: 8,
    });
    expect(wrapped).toBeLessThan(unwrapped);
  });
});

describe("page/scroll line builders", () => {
  const lines = prepareBoardLines(
    Array.from({ length: 7 }, (_, i) => ({
      id: `l${i}`,
      original: `line ${i}`,
      words: [{ text: `w${i}` }],
    })),
  );

  it("buildPageLines clamps page and slices", () => {
    const result = buildPageLines(lines, { page: 0, linesPerPage: 3 });
    expect(result.pageCount).toBe(3);
    expect(result.lines).toHaveLength(3);
    expect(result.lines[0].number).toBe(1);

    const lastPage = buildPageLines(lines, { page: 99, linesPerPage: 3 });
    expect(lastPage.page).toBe(2);
    expect(lastPage.lines).toHaveLength(1);
    expect(lastPage.lines[0].number).toBe(7);
  });

  it("packs page-mode lines by each line's actual wrapped height", () => {
    const shortLine = (id) => ({
      id,
      original: id,
      words: [{ text: id }],
    });
    const tallLine = {
      id: "tall",
      original: "tall line",
      words: [{ text: "one" }, { text: "two" }],
    };
    const variable = buildPageLinesByHeight(
      [shortLine("a"), shortLine("b"), shortLine("c"), tallLine],
      {
        availableHeight: 180,
        availableWidth: 100,
        boardScale: 1,
        tileScale: 1,
      },
    );

    // Three 60px single rows fit exactly; the 109px wrapped line goes next.
    expect(variable.lines).toHaveLength(3);
    expect(variable.pageCount).toBe(2);
    expect(variable.lines.map((line) => line.original)).toEqual(["a", "b", "c"]);
  });

  it("returns a source-line page map for follow paging", () => {
    const result = buildPageLinesByHeight(lines, {
      availableHeight: 125,
      availableWidth: 400,
      boardScale: 1,
      tileScale: 1,
    });

    // Two 60px rows fit in 125px; preserve the mapping used by audio follow.
    expect(result.pageCount).toBe(4);
    expect(result.sourceLinePageMap.get("l0")).toBe(0);
    expect(result.sourceLinePageMap.get("l2")).toBe(1);
    expect(result.sourceLinePageMap.get("l6")).toBe(3);
  });

  it("buildScrollLines returns every line with stable ids", () => {
    const scroll = buildScrollLines(lines);
    expect(scroll).toHaveLength(7);
    expect(scroll[0].id).toBe("scroll-0");
    expect(scroll[6].number).toBe(7);
  });

  it("buildScrollLines preserves timing metadata and source word keys", () => {
    const source = prepareBoardLines([
      {
        id: "timed-line",
        end: 3,
        original: "same same",
        start: 1,
        words: [
          { text: "same", start: 1.1, end: 1.4 },
          { text: "same", start: 1.5, end: 1.9 },
        ],
      },
    ]);
    const scroll = buildScrollLines(source);

    expect(scroll[0]).toMatchObject({
      id: "scroll-0",
      sourceId: "timed-line",
      start: 1,
      end: 3,
    });
    expect(scroll[0].words.map((word) => word.id)).toEqual([
      "scroll-0-0",
      "scroll-0-1",
    ]);
    expect(scroll[0].words.map((word) => word.sourceWordKey)).toEqual([
      "timed-line:0",
      "timed-line:1",
    ]);
    expect(scroll[0].words.map((word) => [word.start, word.end])).toEqual([
      [1.1, 1.4],
      [1.5, 1.9],
    ]);
  });
});
