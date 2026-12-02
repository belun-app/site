import { describe, expect, it } from "vitest";
import {
  OCR_LANGUAGES,
  TESSERACT_SCRIPT_URL,
  TESSERACT_VERSION,
  averageConfidence,
  cleanOcrText,
  confidenceBand,
  joinOcrPages,
  layoutToPsm,
  looksLightOnDark,
  luminanceHistogram,
  ocrFileName,
  ocrLanguageParam,
  otsuThreshold,
  planOcrScale,
  preprocessPixels,
  resolveOcrLanguages,
  summarizeOcrText,
  tesseractScriptUrl,
} from "./image-to-text-ocr.js";

// Tesseract (WASM, loaded from a CDN) runs in the mount; everything decided before
// and after recognition is tested here on tiny synthetic RGBA buffers.

/** n RGBA pixels of the same colour. */
function pixels(...runs: [number, [number, number, number]][]): Uint8ClampedArray {
  const out: number[] = [];
  for (const [n, [r, g, b]] of runs) for (let i = 0; i < n; i++) out.push(r, g, b, 255);
  return Uint8ClampedArray.from(out);
}

describe("languages and modes", () => {
  it("drops unknown codes and duplicates, keeping order", () => {
    expect(resolveOcrLanguages(["rus", "xxx", "rus", "eng"])).toEqual(["rus", "eng"]);
    expect(ocrLanguageParam(["ukr", "eng"])).toBe("ukr+eng");
  });

  it("falls back to English for an empty or all-unknown list", () => {
    expect(resolveOcrLanguages([])).toEqual(["eng"]);
    expect(ocrLanguageParam(["klingon"])).toBe("eng");
  });

  it("builds the Tesseract.js script URL from a version and a CDN base", () => {
    expect(TESSERACT_SCRIPT_URL).toBe(
      `https://cdn.jsdelivr.net/npm/tesseract.js@${TESSERACT_VERSION}/dist/tesseract.min.js`,
    );
    expect(tesseractScriptUrl("7.0.0", "https://static.example.com/vendor/")).toBe(
      "https://static.example.com/vendor/tesseract.js@7.0.0/dist/tesseract.min.js",
    );
  });

  it("has unique language codes", () => {
    const codes = OCR_LANGUAGES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("maps layouts to Tesseract page segmentation modes", () => {
    expect(layoutToPsm("auto")).toBe("3");
    expect(layoutToPsm("column")).toBe("4");
    expect(layoutToPsm("block")).toBe("6");
    expect(layoutToPsm("line")).toBe("7");
    expect(layoutToPsm("sparse")).toBe("11");
  });
});

describe("planOcrScale", () => {
  it("upscales so the short side reaches 1400 px", () => {
    // 700x500: factor 1400/500 = 2.8 -> 1960x1400
    expect(planOcrScale(700, 500)).toEqual({
      width: 1960,
      height: 1400,
      factor: 2.8,
      upscaled: true,
      downscaled: false,
    });
  });

  it("caps the long side at 3500 px after upscaling", () => {
    // 3000x1000: 1.4 -> long side 4200 -> factor 1.4·3500/4200 = 1.1667 -> 3500x1167
    const p = planOcrScale(3000, 1000);
    expect([p.width, p.height]).toEqual([3500, 1167]);
    expect(p.factor).toBeCloseTo(7 / 6);
    expect(p.upscaled).toBe(true);
  });

  it("downscales big photos", () => {
    // 8000x6000 -> 3500/8000 = 0.4375 -> 3500x2625
    expect(planOcrScale(8000, 6000)).toMatchObject({
      width: 3500,
      height: 2625,
      downscaled: true,
      upscaled: false,
    });
  });

  it("leaves small images alone when upscaling is off", () => {
    expect(planOcrScale(700, 500, { upscale: false })).toEqual({
      width: 700,
      height: 500,
      factor: 1,
      upscaled: false,
      downscaled: false,
    });
  });

  it("treats zero/NaN sizes as 1 px instead of throwing", () => {
    expect(planOcrScale(0, Number.NaN)).toMatchObject({ width: 1400, height: 1400 });
  });
});

describe("luminance, Otsu and polarity", () => {
  it("bins Rec. 601 luminance", () => {
    const h = luminanceHistogram(
      pixels([1, [255, 255, 255]], [1, [0, 0, 0]], [1, [128, 128, 128]], [1, [255, 0, 0]]),
    );
    expect(h[255]).toBe(1);
    expect(h[0]).toBe(1);
    expect(h[128]).toBe(1);
    expect(h[76]).toBe(1); // 255·0.299 = 76.2
    expect(h.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it("finds the split of a two-peak histogram", () => {
    const h = new Array(256).fill(0);
    h[20] = 50;
    h[200] = 50;
    // every split between the peaks has the same variance; the first one wins
    expect(otsuThreshold(h)).toBe(20);
  });

  it("returns 128 for empty or single-bin histograms", () => {
    expect(otsuThreshold(new Array(256).fill(0))).toBe(128);
    const one = new Array(256).fill(0);
    one[40] = 10;
    expect(otsuThreshold(one)).toBe(128);
  });

  it("detects light-on-dark pages by majority below the split", () => {
    const dark = new Array(256).fill(0);
    dark[20] = 70;
    dark[220] = 30;
    expect(looksLightOnDark(dark)).toBe(true);
    const light = new Array(256).fill(0);
    light[20] = 30;
    light[220] = 70;
    expect(looksLightOnDark(light)).toBe(false);
  });
});

describe("preprocessPixels", () => {
  it("is a no-op without options", () => {
    const data = pixels([1, [10, 20, 30]]);
    preprocessPixels(data);
    expect([...data]).toEqual([10, 20, 30, 255]);
  });

  it("inverts to grey and leaves alpha alone", () => {
    const data = Uint8ClampedArray.from([255, 0, 0, 77]);
    preprocessPixels(data, { invert: true });
    // y = 76.245 -> 255 - 76.245 = 178.755 -> 179
    expect([...data]).toEqual([179, 179, 179, 77]);
  });

  it("stretches the 2nd–98th percentile range to 0–255", () => {
    // 50 px at luminance 50, 50 px at 150: clip = 2 -> low 50, high 150
    const data = pixels([50, [50, 50, 50]], [50, [150, 150, 150]]);
    preprocessPixels(data, { boost: true });
    expect([data[0], data[1], data[2]]).toEqual([0, 0, 0]);
    expect(data[data.length - 4]).toBe(255);
  });

  it("does not stretch a nearly flat image", () => {
    const data = pixels([10, [100, 100, 100]]);
    preprocessPixels(data, { boost: true });
    expect(data[0]).toBe(100);
  });
});

describe("cleanOcrText", () => {
  it("removes invisible characters and normalises line endings", () => {
    expect(cleanOcrText("Hel­lo​ wor﻿ld\r\n")).toBe("Hello world");
  });

  it("re-joins words hyphenated across lines (Latin, Cyrillic, Unicode hyphen)", () => {
    expect(cleanOcrText("inter-\nnational")).toBe("international");
    expect(cleanOcrText("пере-\nнос")).toBe("перенос");
    expect(cleanOcrText("co‐\noperate")).toBe("cooperate");
    expect(cleanOcrText("trailing-   \nspace")).toBe("trailingspace");
  });

  it("unwraps lines inside a paragraph but keeps sentence ends and list items", () => {
    expect(cleanOcrText("This is a line\nthat continues.\nNew sentence here")).toBe(
      "This is a line that continues.\nNew sentence here",
    );
    expect(cleanOcrText("Items\n- one\n- two\n1. three")).toBe("Items\n- one\n- two\n1. three");
  });

  it("keeps paragraphs and caps blank runs at one empty line", () => {
    expect(cleanOcrText("a\nb\n\n\n\nc")).toBe("a b\n\nc");
  });

  it("tidies spacing around punctuation and brackets", () => {
    expect(cleanOcrText("Hello  ,  world ( x ) !")).toBe("Hello, world (x)!");
    expect(cleanOcrText("a   )")).toBe("a)");
    expect(cleanOcrText("tabs\t\t\n")).toBe("tabs");
  });

  it("runs in linear time on long runs of spaces", () => {
    const n = 40_000;
    const spaces = " ".repeat(n);
    expect(cleanOcrText(`a${spaces}b`)).toBe("a b");
    expect(cleanOcrText(`a${spaces}b`, { tidySpacing: false })).toBe(`a${spaces}b`);
    expect(cleanOcrText(`a${spaces},`)).toBe("a,");
    expect(cleanOcrText(`a${" ".repeat(n)}b)`)).toBe(`a${" ".repeat(n)}b)`);
    expect(cleanOcrText(`a${spaces}\nb`)).toBe("a b");
  }, 20_000);

  it("can switch every step off", () => {
    expect(
      cleanOcrText("a  ,\nb-\nc", { unwrapLines: false, dehyphenate: false, tidySpacing: false }),
    ).toBe("a  ,\nb-\nc");
  });

  it("returns empty for blank input", () => {
    expect(cleanOcrText("")).toBe("");
    expect(cleanOcrText(" \n\n ​")).toBe("");
  });

  it("keeps a compound hyphen at a line break without inserting a space", () => {
    expect(cleanOcrText("Jean-\nPaul")).toBe("Jean-Paul");
  });
});

describe("summarizeOcrText", () => {
  it("counts characters, words, lines and paragraphs", () => {
    // "Hello world"(11) + 2 + "Second para"(11) + 1 + "line"(4) = 29; minus 2 spaces and 3 newlines = 24
    expect(summarizeOcrText("Hello world\n\nSecond para\nline")).toEqual({
      characters: 29,
      charactersNoSpaces: 24,
      words: 5,
      lines: 3,
      paragraphs: 2,
    });
  });

  it("returns zeros for whitespace", () => {
    expect(summarizeOcrText(" \n ")).toEqual({
      characters: 0,
      charactersNoSpaces: 0,
      words: 0,
      lines: 0,
      paragraphs: 0,
    });
  });
});

describe("confidence, names and pages", () => {
  it("buckets confidence at 88 and 75", () => {
    expect(confidenceBand(88)).toBe("high");
    expect(confidenceBand(87.9)).toBe("medium");
    expect(confidenceBand(75)).toBe("medium");
    expect(confidenceBand(74.9)).toBe("low");
    expect(confidenceBand(Number.NaN)).toBe("low");
  });

  it("names the text file after the image", () => {
    expect(ocrFileName("photo.JPG")).toBe("photo.txt");
    expect(ocrFileName("scan")).toBe("scan.txt");
    expect(ocrFileName("")).toBe("ocr.txt");
  });

  it("joins pages with headers only when there are several", () => {
    expect(joinOcrPages([])).toBe("");
    expect(
      joinOcrPages([
        { name: "a.png", text: "  one  ", confidence: 90 },
        { name: "b.png", text: "  ", confidence: 0 },
      ]),
    ).toBe("one");
    expect(
      joinOcrPages([
        { name: "a.png", text: "one", confidence: 90 },
        { name: "b.png", text: "two\n", confidence: 80 },
      ]),
    ).toBe("=== a.png ===\n\none\n\n=== b.png ===\n\ntwo");
  });

  it("weights average confidence by text length", () => {
    // (4·90 + 1·40) / 5 = 80; empty and NaN pages are ignored
    expect(
      averageConfidence([
        { name: "a", text: "abcd", confidence: 90 },
        { name: "b", text: "x", confidence: 40 },
        { name: "c", text: "", confidence: 10 },
        { name: "d", text: "zzz", confidence: Number.NaN },
      ]),
    ).toBe(80);
    expect(averageConfidence([])).toBe(0);
  });
});
