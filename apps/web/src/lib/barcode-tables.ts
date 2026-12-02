/**
 * Tables of the barcode pages. Every number comes from the engine at build time; a row whose
 * value the engine refuses fails the build.
 */
import {
  BARCODE_SAMPLES,
  type BarcodeResult,
  type BarcodeSymbology,
  GS1_PREFIXES,
  PRINT_SPECS,
  SHEETS,
  aiSpecs,
  code128Meaning,
  compressUpcA,
  drawBarcode,
  drawingToSvg,
  explainCode128,
  fitLabel,
  generateBarcode,
  gs1CheckDigit,
  gs1CheckSteps,
  gtinForms,
  priceCheckDigit,
  readBack,
  scanContrast,
  snapModule,
  weightLabel,
} from "@belun/tool-engines/utility/barcode-generator";
import { BARCODE_NAMES } from "./barcode-names";

export { BARCODE_NAMES, BARCODE_SAMPLES };

function must(
  value: string,
  symbology: BarcodeSymbology,
  options?: Parameters<typeof generateBarcode>[2],
): BarcodeResult {
  const r = generateBarcode(value, symbology, options);
  if (!r.ok) throw new Error(`barcode-tables: ${symbology} ${value}: ${r.errorCode}`);
  const back = readBack(r, drawBarcode(r, { module: 3, barHeight: 60 }));
  if (!back?.same) throw new Error(`barcode-tables: ${symbology} ${value} does not read back`);
  return r;
}

const modules = (r: BarcodeResult) => r.widths.reduce((a, b) => a + b, 0);
/** Modules with both quiet zones. */
const total = (r: BarcodeResult) => modules(r) + r.quietZoneModules + r.quietZoneRightModules;

/** A small inline picture of a barcode for a table. */
export function picture(value: string, symbology: BarcodeSymbology, label: string): string {
  const r = must(value, symbology);
  return drawingToSvg(drawBarcode(r, { module: 1, barHeight: 36, fontSize: 11 }), { label });
}

/** The same values in every Code 128 set: width in modules, or null when the set cannot. */
export function code128SetRows(values: string[]) {
  return values.map((value) => {
    const width = (set: "A" | "B" | "C") => {
      const r = generateBarcode(value, "code128", { set });
      return r.ok ? total(r) : null;
    };
    const auto = must(value, "code128");
    const used = [
      ...new Set(
        explainCode128(auto.symbols ?? [])
          .steps.filter((s) => ["data", "start"].includes(s.kind))
          .map((s) => s.set),
      ),
    ].join(" + ");
    return {
      value,
      a: width("A"),
      b: width("B"),
      c: width("C"),
      auto: total(auto),
      mm: (total(auto) * 0.33).toFixed(1),
      used,
    };
  });
}

/** One value, symbol by symbol. */
export function code128Worked(value: string) {
  const r = must(value, "code128");
  const e = explainCode128(r.symbols ?? []);
  return { ...e, symbols: e.steps.length, modules: modules(r), total: total(r) };
}

/** The printed Code 128 table: value, meaning in each set. */
export const CODE128_TABLE = Array.from({ length: 107 }, (_, value) => ({
  value,
  a: code128Meaning(value, "A"),
  b: code128Meaning(value, "B"),
  c: code128Meaning(value, "C"),
}));

export function checkWorked(data: string) {
  const s = gs1CheckSteps(data);
  return {
    ...s,
    data,
    full: data + s.check,
    expr: s.steps.map((x) => `${x.digit}×${x.weight}`).join(" + "),
    ten: Math.ceil(s.sum / 10) * 10,
  };
}

/** Every form of a number; the engine checks each one draws the number it claims. */
export function formsRow(digits: string) {
  const f = gtinForms(digits);
  if (!f) throw new Error(`barcode-tables: ${digits} is not a GTIN`);
  if (f.upca) must(f.upca, "upca");
  if (f.ean13) must(f.ean13, "ean13");
  if (f.upce) must(f.upce, "upce");
  return f;
}

const X = 0.33;
const ROWS: Array<{ s: BarcodeSymbology; check: "auto" | "optional" | "none" }> = [
  { s: "code128", check: "auto" },
  { s: "gs1128", check: "auto" },
  { s: "ean13", check: "auto" },
  { s: "ean8", check: "auto" },
  { s: "upca", check: "auto" },
  { s: "upce", check: "auto" },
  { s: "isbn", check: "auto" },
  { s: "itf14", check: "auto" },
  { s: "itf", check: "optional" },
  { s: "code39", check: "optional" },
  { s: "code93", check: "auto" },
  { s: "codabar", check: "none" },
  { s: "msi", check: "auto" },
  { s: "pharmacode", check: "none" },
];

export const FORMAT_ROWS = ROWS.map(({ s, check }) => {
  const r = must(BARCODE_SAMPLES[s], s);
  const x = PRINT_SPECS[s]?.target ?? X;
  return {
    id: s,
    name: BARCODE_NAMES[s],
    sample: BARCODE_SAMPLES[s],
    encoded: r.text,
    check,
    modules: Math.round(total(r)),
    mm: (total(r) * x).toFixed(0),
  };
});

/** How wide ten digits come out in each format that can hold them, at a 0.33 mm module. */
export const TEN_DIGITS = (["code128", "itf", "code93", "code39", "codabar", "msi"] as const)
  .map((s) => {
    const r = must("1234567890", s);
    return { name: BARCODE_NAMES[s], modules: total(r), mm: (total(r) * X).toFixed(1) };
  })
  .sort((a, b) => a.modules - b.modules);

const ean = must("4006381333931", "ean13");

/** GS1 size limits, and what they become in whole printer dots. */
export const SIZE_ROWS = (["ean13", "upca", "ean8", "upce", "itf14", "gs1128"] as const).map(
  (s) => {
    const spec = PRINT_SPECS[s];
    if (!spec) throw new Error(s);
    return {
      name: BARCODE_NAMES[s],
      ...spec,
      heightMin: spec.heights[0],
      heightTarget: spec.heights[1],
    };
  },
);

export const DPI_ROWS = [203, 300, 600, 1200].map((dpi) => {
  const at = (x: number) => snapModule(x, dpi);
  // The fewest whole dots that stay at or above the GS1 minimum for a checkout.
  let min = at(0.264);
  if (min.xMm < 0.264) min = { dots: min.dots + 1, xMm: ((min.dots + 1) * 25.4) / dpi };
  const target = at(0.33);
  return {
    dpi,
    minDots: min.dots,
    minX: min.xMm.toFixed(3),
    minWidth: (min.xMm * 113).toFixed(1),
    dots: target.dots,
    x: target.xMm.toFixed(3),
    pct: Math.round((target.xMm / 0.33) * 100),
    width: (target.xMm * 113).toFixed(1),
  };
});

/** EAN-13 with the smallest quiet zones GS1 allows (11 + 95 + 7 modules). */
export const EAN_MIN_MODULES = modules(ean) + 11 + 7;

export const MAGNIFICATION = [80, 100, 150, 200].map((pct) => {
  const x = (0.33 * pct) / 100;
  return {
    pct,
    x: x.toFixed(3),
    width: (x * EAN_MIN_MODULES).toFixed(2),
    height: (Math.round(22.85 * pct + 1e-6) / 100).toFixed(2),
  };
});

/** Colour pairs: how a red-light scanner grades them, and whether the decoder reads them. */
export const COLOUR_ROWS = [
  ["#000000", "#ffffff"],
  ["#1d4ed8", "#ffffff"],
  ["#0f5132", "#ffffff"],
  ["#000000", "#dc2626"],
  ["#000000", "#facc15"],
  ["#000000", "#c69c6d"],
  ["#7c2d12", "#ffffff"],
  ["#dc2626", "#ffffff"],
  ["#f97316", "#ffffff"],
  ["#000000", "#1d4ed8"],
  ["#ffffff", "#000000"],
].map(([color, background]) => {
  const { contrast, grade, reason } = scanContrast(color, background);
  const r = must("4006381333931", "ean13");
  const back = readBack(r, drawBarcode(r, { module: 2, barHeight: 40 }), color, background);
  return { color, background, contrast, grade, reason, reads: !!back?.same && grade !== "F" };
});

/** Common application identifiers, formats and FNC1 from the GS1 list. */
export const AI_ROWS = [
  "00",
  "01",
  "02",
  "10",
  "11",
  "15",
  "17",
  "21",
  "30",
  "37",
  "240",
  "310n",
  "320n",
  "392n",
  "400",
  "410",
  "414",
  "420",
  "8005",
  "8020",
  "91",
].map((ai) => {
  const spec = aiSpecs().get(ai.replace("n", "0"));
  if (!spec) throw new Error(`barcode-tables: AI ${ai}`);
  return { ai, title: spec.title, format: spec.format, fnc1: spec.needsFnc1 };
});

export const AI_COUNT = aiSpecs().size;

const withCheck = (data: string) => data + gs1CheckDigit(data);
const GS1_EXAMPLES = {
  carton: `(02)${withCheck("0952123454321")}(17)261231(37)24(10)ABC123`,
  pallet: `(00)${withCheck("09521234000000001")}`,
  weight: `(01)${withCheck("9952123454321")}(3103)001250(15)261231`,
};
export const GS1_ROWS = Object.entries(GS1_EXAMPLES).map(([id, value]) => {
  const r = must(value, "gs1128");
  return { id, value: r.text, symbols: r.symbols?.length ?? 0, mm: (total(r) * 0.495).toFixed(1) };
});

/** The random-weight label worked through. */
export function weightWorked(
  item: string,
  price: string,
  layout: Parameters<typeof weightLabel>[0] = "upca",
  prefix?: string,
) {
  const w = weightLabel(layout, item, price, prefix);
  if (!w) throw new Error("barcode-tables: weight label");
  must(w.digits, w.symbology);
  return { ...w, priceCheck: priceCheckDigit(price), check: w.digits.slice(-1) };
}

/** Label sheets: does an EAN-13 and a 10-character Code 128 fit, and at what bar width. */
export const SHEET_ROWS = SHEETS.map((s) => {
  const fit = (value: string, symbology: BarcodeSymbology) => {
    const f = fitLabel(must(value, symbology), s.label, 300);
    return f ? f.xMm.toFixed(3) : null;
  };
  const eanX = fit("4006381333931", "ean13");
  return {
    ...s,
    per: s.cols * s.rows,
    ean: eanX,
    eanOk: eanX !== null && Number(eanX) >= 0.264,
    code128: fit("WH3-A102-7", "code128"),
  };
});

/** Values on one label: the bar width a printer gives them, null when they do not fit. */
export function fitRows(sheetId: string, values: Array<[string, BarcodeSymbology]>) {
  const sheet = SHEETS.find((s) => s.id === sheetId);
  if (!sheet) throw new Error(`barcode-tables: sheet ${sheetId}`);
  return values.map(([value, symbology]) => {
    const r = must(value, symbology);
    const at = (dpi: number) => {
      const fit = fitLabel(r, sheet.label, dpi);
      return fit && { xMm: fit.xMm, dots: fit.dots, mm: fit.xMm * total(r) };
    };
    return { value, name: BARCODE_NAMES[symbology], dpi203: at(203), dpi300: at(300) };
  });
}

/** Prefixes as the GS1 organisation's country names. */
export function prefixRows(lang: "en" | "ru") {
  const display = new Intl.DisplayNames([lang], { type: "region" });
  const pad = (n: number) => String(n).padStart(3, "0");
  return GS1_PREFIXES.map((p) => ({
    range: p.from === p.to ? pad(p.from) : `${pad(p.from)}–${pad(p.to)}`,
    name: p.regions.map((r) => display.of(r) ?? r).join(", "),
  }));
}

/** UPC-A numbers that shorten to UPC-E, checked both ways. */
export function upceRow(upca: string) {
  const short = compressUpcA(upca);
  if (!short) throw new Error(`barcode-tables: ${upca} has no UPC-E`);
  must(short, "upce");
  return { upca, upce: short };
}
