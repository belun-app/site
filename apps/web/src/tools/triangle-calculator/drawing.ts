import {
  type Point,
  type TriangleResult,
  type Vertices,
  triangleGeometry,
} from "@belun/tool-engines/math/triangle";

const SVG_NS = "http://www.w3.org/2000/svg";
const W = 320;
const H = 240;
const PAD = 36;

/** Extra lines of the drawing; the colours match the checkbox legend in TriangleTool.astro. */
export type Overlay = "heights" | "medians" | "bisectors" | "incircle" | "circumcircle";

export const OVERLAY_COLORS: Record<Overlay, string> = {
  heights: "#0284c7",
  medians: "#16a34a",
  bisectors: "#d97706",
  incircle: "#7c3aed",
  circumcircle: "#db2777",
};

export interface DrawingOptions {
  overlays: ReadonlySet<Overlay>;
  label: string;
  angle: (degrees: number) => string;
  side: (length: number) => string;
  vertices?: Vertices;
}

type Attrs = Record<string, string | number>;

function node(name: string, attrs: Attrs, content?: string): SVGElement {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, v] of Object.entries(attrs)) {
    el.setAttribute(key, typeof v === "number" ? String(Math.round(v * 100) / 100) : v);
  }
  if (content !== undefined) el.textContent = content;
  return el;
}

/** The triangle to scale. In coordinate mode the vertices keep their real orientation. */
export function drawTriangle(r: TriangleResult, options: DrawingOptions): SVGElement {
  const { overlays } = options;
  const g = triangleGeometry(r, options.vertices);

  const box: Point[] = [g.A, g.B, g.C];
  if (overlays.has("heights")) box.push(g.feet.A, g.feet.B, g.feet.C);
  if (overlays.has("circumcircle")) {
    const { x, y } = g.circumcenter;
    const R = g.circumradius;
    box.push({ x: x - R, y: y - R }, { x: x + R, y: y + R });
  }
  const xs = box.map((p) => p.x);
  const ys = box.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX || 1;
  const spanY = Math.max(...ys) - minY || 1;
  const k = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY);
  const offX = (W - spanX * k) / 2;
  const offY = (H - spanY * k) / 2;
  const P = (p: Point): Point => ({
    x: offX + (p.x - minX) * k,
    y: H - (offY + (p.y - minY) * k),
  });
  const A = P(g.A);
  const B = P(g.B);
  const C = P(g.C);
  const G = P(g.centroid);
  const I = P(g.incenter);

  const svg = node("svg", {
    viewBox: `0 0 ${W} ${H}`,
    class: "w-full max-w-sm h-auto text-zinc-900 dark:text-zinc-100",
    role: "img",
    "aria-label": options.label,
    "font-family": "system-ui, sans-serif",
  });
  const line = (p: Point, q: Point, color: string, dash = "") =>
    svg.appendChild(
      node("line", {
        x1: p.x,
        y1: p.y,
        x2: q.x,
        y2: q.y,
        stroke: color,
        "stroke-width": 1.25,
        ...(dash ? { "stroke-dasharray": dash } : {}),
      }),
    );

  svg.appendChild(
    node("polygon", {
      points: [A, B, C].map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" "),
      fill: "currentColor",
      "fill-opacity": "0.06",
      stroke: "currentColor",
      "stroke-width": 2,
      "stroke-linejoin": "round",
    }),
  );

  if (overlays.has("heights")) {
    for (const [v, f, q, s] of [
      ["A", g.feet.A, g.B, g.C],
      ["B", g.feet.B, g.C, g.A],
      ["C", g.feet.C, g.A, g.B],
    ] as const) {
      const from = { A, B, C }[v];
      line(from, P(f), OVERLAY_COLORS.heights);
      // An obtuse triangle: the foot is on the extended side, so draw the extension too.
      const len = Math.hypot(s.x - q.x, s.y - q.y);
      const t = ((f.x - q.x) * (s.x - q.x) + (f.y - q.y) * (s.y - q.y)) / (len * len);
      if (t < -1e-6) line(P(q), P(f), OVERLAY_COLORS.heights, "3 3");
      if (t > 1 + 1e-6) line(P(s), P(f), OVERLAY_COLORS.heights, "3 3");
    }
  }
  if (overlays.has("medians")) {
    line(A, P(g.middles.A), OVERLAY_COLORS.medians);
    line(B, P(g.middles.B), OVERLAY_COLORS.medians);
    line(C, P(g.middles.C), OVERLAY_COLORS.medians);
  }
  if (overlays.has("bisectors")) {
    line(A, P(g.bisectorFeet.A), OVERLAY_COLORS.bisectors);
    line(B, P(g.bisectorFeet.B), OVERLAY_COLORS.bisectors);
    line(C, P(g.bisectorFeet.C), OVERLAY_COLORS.bisectors);
  }
  for (const [name, center, radius] of [
    ["incircle", g.incenter, g.inradius],
    ["circumcircle", g.circumcenter, g.circumradius],
  ] as const) {
    if (!overlays.has(name)) continue;
    const at = P(center);
    svg.appendChild(
      node("circle", {
        cx: at.x,
        cy: at.y,
        r: radius * k,
        fill: "none",
        stroke: OVERLAY_COLORS[name],
        "stroke-width": 1.25,
      }),
    );
    svg.appendChild(node("circle", { cx: at.x, cy: at.y, r: 1.75, fill: OVERLAY_COLORS[name] }));
  }

  // Angle marks: an arc, or a square when the angle is right.
  const mark = (v: Point, p: Point, q: Point, degrees: number) => {
    const lp = Math.hypot(p.x - v.x, p.y - v.y);
    const lq = Math.hypot(q.x - v.x, q.y - v.y);
    const size = Math.min(13, 0.3 * lp, 0.3 * lq);
    if (!(size > 2)) return;
    const u = { x: ((p.x - v.x) / lp) * size, y: ((p.y - v.y) / lp) * size };
    const w = { x: ((q.x - v.x) / lq) * size, y: ((q.y - v.y) / lq) * size };
    const at = (d: Point) => `${(v.x + d.x).toFixed(2)} ${(v.y + d.y).toFixed(2)}`;
    const sweep = u.x * w.y - u.y * w.x > 0 ? 1 : 0;
    const path =
      degrees === 90
        ? `M${at(u)} L${at({ x: u.x + w.x, y: u.y + w.y })} L${at(w)}`
        : `M${at(u)} A${size.toFixed(2)} ${size.toFixed(2)} 0 0 ${sweep} ${at(w)}`;
    svg.appendChild(
      node("path", {
        d: path,
        fill: "none",
        stroke: "currentColor",
        "stroke-opacity": "0.6",
        "stroke-width": 1,
      }),
    );
  };
  mark(A, B, C, r.angleA);
  mark(B, C, A, r.angleB);
  mark(C, A, B, r.angleC);

  /** A point pushed `d` px away from the centroid (outside the triangle). */
  const away = (p: Point, d: number): Point => {
    const dx = p.x - G.x;
    const dy = p.y - G.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * d, y: p.y + (dy / len) * d };
  };
  const label = (p: Point, text: string, size: number, extra: Attrs = {}) =>
    svg.appendChild(
      node(
        "text",
        {
          x: p.x,
          y: p.y,
          "text-anchor": "middle",
          "dominant-baseline": "middle",
          fill: "currentColor",
          "font-size": size,
          ...extra,
        },
        text,
      ),
    );
  for (const [name, p, degrees] of [
    ["A", A, r.angleA],
    ["B", B, r.angleB],
    ["C", C, r.angleC],
  ] as const) {
    label(away(p, 16), name, 13, { "font-weight": "600" });
    // Along the bisector, far enough in for the text to fit between the sides.
    const text = options.angle(degrees);
    const reach = Math.hypot(I.x - p.x, I.y - p.y) || 1;
    const fit = (text.length * 2.9 + 2) / Math.tan((degrees * Math.PI) / 360) + 4;
    // Not past the middle of the way, where the other labels are.
    const d = Math.min(Math.max(24, fit), Math.max(24, reach * 0.6));
    const at = { x: p.x + ((I.x - p.x) / reach) * d, y: p.y + ((I.y - p.y) / reach) * d };
    label(at, text, 10, { "fill-opacity": "0.75" });
  }
  // Sides at their midpoints, outside: a = BC, b = CA, c = AB. The text is pushed out
  // along the side's normal, further when it would lie across the side.
  for (const [name, p, q, length] of [
    ["a", B, C, r.a],
    ["b", C, A, r.b],
    ["c", A, B, r.c],
  ] as const) {
    const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    const text = `${name} = ${options.side(length)}`;
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    let n = { x: -(q.y - p.y) / len, y: (q.x - p.x) / len };
    if ((mid.x - G.x) * n.x + (mid.y - G.y) * n.y < 0) n = { x: -n.x, y: -n.y };
    const half = (text.length * 5.8) / 2;
    const d = 12 + Math.abs(n.x) * half * 0.9;
    const x = Math.min(W - half - 2, Math.max(half + 2, mid.x + n.x * d));
    label({ x, y: Math.min(H - 8, Math.max(8, mid.y + n.y * d)) }, text, 11);
  }
  return svg;
}

/** The drawing as a standalone file: black lines on white, whatever the page theme is. */
export function svgFile(svg: Element): string {
  const copy = svg.cloneNode(true) as Element;
  copy.setAttribute("xmlns", SVG_NS);
  copy.setAttribute("width", String(W * 3));
  copy.setAttribute("height", String(H * 3));
  copy.setAttribute("color", "#18181b");
  copy.removeAttribute("class");
  copy.insertBefore(node("rect", { width: W, height: H, fill: "#ffffff" }), copy.firstChild);
  return new XMLSerializer().serializeToString(copy);
}

/** The same picture as a PNG; rejects when the browser cannot rasterise it. */
export async function pngFile(svg: Element): Promise<Blob> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgFile(svg))}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = W * 4;
  canvas.height = H * 4;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))), "image/png");
  });
}
