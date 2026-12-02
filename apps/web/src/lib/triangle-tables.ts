import { formatNumber } from "@belun/tool-engines/_num";
import {
  type TriangleField,
  type TriangleInput,
  type TriangleMode,
  type TriangleResult,
  type TriangleSteps,
  calculateTriangle,
  exactArea,
  formatSurd,
  solveTriangle,
  triangleSteps,
} from "@belun/tool-engines/math/triangle";

/**
 * Reference tables for the triangle calculator pages. Every number printed on those pages is
 * produced by the real engine at build time rather than typed in, so a table cannot silently
 * disagree with the calculator sitting above it — a wrong entry fails the build, not the reader.
 */

export interface TriangleRow {
  a: number;
  b: number;
  c: number;
  area: number;
  perimeter: number;
  angleA: number;
  angleB: number;
  angleC: number;
  heightA: number;
  shape: "equilateral" | "isosceles" | "scalene";
  angleType: "right" | "acute" | "obtuse";
  /** "12√5" when the area has a root, null when it is a plain number. */
  exact: string | null;
}

function solve(a: number, b: number, c: number): TriangleRow {
  const r = calculateTriangle(a, b, c);
  if (!r.valid) throw new Error(`triangle-tables: ${a}/${b}/${c} → ${r.error}`);
  const exact = exactArea(a, b, c);
  return {
    a,
    b,
    c,
    exact: exact ? formatSurd(exact) : null,
    area: r.area,
    perimeter: r.perimeter,
    angleA: r.angleA,
    angleB: r.angleB,
    angleC: r.angleC,
    heightA: r.heightA,
    shape: r.shape,
    angleType: r.angleType,
  };
}

/** Round to at most `digits` decimals and drop trailing zeros — 6, not 6.00. */
function trim(value: number, digits = 2): number {
  return Number(value.toFixed(digits));
}

/** Russian decimal comma, the way a school textbook writes it. */
export function ru(value: number, digits = 2): string {
  return trim(value, digits).toLocaleString("ru-RU", { maximumFractionDigits: digits });
}

/** Angle in degrees, two decimals, with the degree sign. */
export function deg(value: number): string {
  return `${ru(value, 2)}°`;
}

/**
 * Triangles people actually type in: the Pythagorean 3-4-5 family, textbook scalene sets,
 * isosceles and equilateral cases, and one obtuse set so every classification appears.
 */
export const COMMON: TriangleRow[] = [
  solve(3, 4, 5),
  solve(5, 12, 13),
  solve(6, 8, 10),
  solve(8, 15, 17),
  solve(7, 24, 25),
  solve(6, 6, 6),
  solve(10, 10, 10),
  solve(5, 5, 6),
  solve(5, 5, 8),
  solve(13, 13, 10),
  solve(7, 8, 9),
  solve(4, 5, 6),
  solve(10, 12, 15),
  solve(2, 3, 4),
  solve(3, 5, 7),
  solve(2, 5, 6),
];

/**
 * The eight primitive Pythagorean triples with a hypotenuse up to 60, by hypotenuse. The
 * 3-4-5 among them is the builder's trick for squaring a corner without a square.
 */
export const PYTHAGOREAN: TriangleRow[] = [
  solve(3, 4, 5),
  solve(5, 12, 13),
  solve(8, 15, 17),
  solve(7, 24, 25),
  solve(20, 21, 29),
  solve(12, 35, 37),
  solve(9, 40, 41),
  solve(28, 45, 53),
];

/** Triples that violate the triangle inequality, with the sum that fails. */
export const IMPOSSIBLE: { a: number; b: number; c: number; why: string }[] = [
  [1, 2, 10],
  [2, 3, 5],
  [4, 4, 9],
  [1, 1, 3],
].map(([a, b, c]) => {
  if (calculateTriangle(a, b, c).valid) throw new Error(`triangle-tables: ${a}/${b}/${c} exists`);
  const sum = a + b;
  const why = sum === c ? `а нужно строго больше ${c}` : `а это меньше ${c}`;
  return { a, b, c, why: `${a} + ${b} = ${sum}, ${why}` };
});

/** One case of the calculator with numbers, solved by the engine. */
export interface SolvedExample {
  input: TriangleInput;
  /** What a `TriangleExample` button loads. */
  q: string;
  solutions: TriangleResult[];
  area: number;
}

export function example(
  mode: TriangleMode,
  values: Partial<Record<TriangleField, number>>,
): SolvedExample {
  const input: TriangleInput = { mode, ...values };
  const r = solveTriangle(input);
  if (!r.valid) throw new Error(`triangle-tables: ${mode} ${JSON.stringify(values)} → ${r.code}`);
  const q = new URLSearchParams({
    t: mode,
    ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])),
  }).toString();
  return { input, q, solutions: r.solutions, area: r.solutions[0]?.area ?? r.area ?? Number.NaN };
}

/** The written solution of an example, the same text the calculator shows. */
export function writtenSolution(e: SolvedExample, lang: "en" | "ru", index = 0): TriangleSteps {
  const steps = triangleSteps(e.input, e.solutions[index], {
    lang,
    solutions: e.solutions,
    index,
  });
  if (!steps) throw new Error(`triangle-tables: no steps for ${e.q}`);
  return steps;
}

/** The examples of the reference tables and of the solved problems, on both pages. */
export const EXAMPLES = {
  sss: example("sss", { a: 7, b: 8, c: 9 }),
  sas: example("sas", { a: 4, b: 6, C: 60 }),
  asa: example("asa", { c: 6, A: 45, B: 60 }),
  aas: example("aas", { a: 5, A: 30, B: 105 }),
  ssa: example("ssa", { a: 6, b: 8, A: 35 }),
  rightLegs: example("right", { a: 3, b: 4 }),
  rightAngle: example("right", { c: 10, A: 30 }),
  right45: example("right", { a: 5, A: 45 }),
  isoSides: example("iso", { a: 6, b: 5 }),
  isoHeight: example("iso", { h: 4, B: 40 }),
  equiSide: example("equi", { a: 6 }),
  equiArea: example("equi", { S: 10 }),
  coords: example("coords", { x1: 0, y1: 0, x2: 4, y2: 0, x3: 0, y3: 3 }),
  base: example("base", { a: 10, h: 4 }),
  halfAngle: example("sas", { a: 6, b: 8, C: 30 }),
  heron: example("sss", { a: 3, b: 4, c: 5 }),
  byCosine: example("sas", { a: 5, b: 6, C: (Math.acos(0.6) * 180) / Math.PI }),
};

const isExact = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-7;

/** Numbers of the tables in the page language: "≈ 5.29" or "= 5", as the number is rounded or not. */
export function answers(lang: "en" | "ru") {
  const num = (v: number) => formatNumber(v, lang, { maxDecimals: 2 });
  const eq = (v: number) => `${isExact(v) ? "=" : "≈"} ${num(v)}`;
  return {
    num,
    eq,
    eqDeg: (v: number) => `${eq(v)}°`,
    deg: (v: number) => `${num(v)}°`,
    /** "S = 12√5 ≈ 26.83" or "S = 6". */
    area: (e: SolvedExample) => {
      const exact = e.solutions[0] ? writtenSolution(e, lang).exactArea : null;
      return exact ? `S = ${exact} ≈ ${num(e.area)}` : `S ${eq(e.area)}`;
    },
  };
}

/** Side b and angle A fixed, side a grows: no triangle, one right, two, then one. */
export const SSA_B = 8;
export const SSA_ANGLE = 30;
export const SSA_ROWS: { a: number; q: string; solutions: TriangleResult[] }[] = [
  3, 4, 5, 8, 10,
].map((a) => {
  const r = solveTriangle({ mode: "ssa", a, b: SSA_B, A: SSA_ANGLE });
  if (!r.valid && r.code !== "no-solution") throw new Error(`triangle-tables: ssa ${a}: ${r.code}`);
  return {
    a,
    q: new URLSearchParams({
      t: "ssa",
      a: String(a),
      b: String(SSA_B),
      A: String(SSA_ANGLE),
    }).toString(),
    solutions: r.valid ? r.solutions : [],
  };
});
