import {
  ANGLE_UNITS,
  type AngleUnit,
  TRIANGLE_MODE_FIELDS,
  type TriangleField,
  type TriangleInput,
  type TriangleMode,
  type TriangleResult,
  type TriangleSteps,
  type Vertices,
  formatAngle,
  formatSolutionText,
  formatTriangleValue,
  parseAngle,
  parseLength,
  solveTriangle,
  splitUnit,
  triangleSteps,
} from "@belun/tool-engines/math/triangle";
import { copyText, showCopyResult } from "../../lib/copy";
import { bindArrowStep, pageLang, parseNum, readNum, writeNum } from "../../lib/num";
import { type Overlay, drawTriangle, pngFile, svgFile } from "./drawing";

const MODES = Object.keys(TRIANGLE_MODE_FIELDS) as TriangleMode[];
/** Cases where the user picks which fields to fill: leftovers from another case would confuse. */
const ANY_FIELDS_MODES: readonly TriangleMode[] = ["right", "iso", "equi"];
const ANGLE_FIELDS: readonly TriangleField[] = ["A", "B", "C"];
const COORD_FIELDS: readonly TriangleField[] = ["x1", "y1", "x2", "y2", "x3", "y3"];

const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
const camel = (code: string) => code.split("-").map(cap).join("");

/**
 * Texts come from the page (`data-msg-*`, `data-label-*`, `data-hint-*` on the
 * tool root), so the engine's codes are shown in the page language.
 *
 * A triangle can be loaded from the address (`#t=sss&a=7&b=8&c=9`, the "copy link"
 * button; `&s=2` for the second of two triangles) and from `[data-tri-example]` buttons anywhere on the page.
 */
export function mount(container: HTMLElement, _lang = "en"): void {
  const lang = pageLang();
  const modeEl = container.querySelector<HTMLSelectElement>("[data-mode]");
  const hintEl = container.querySelector<HTMLElement>("[data-mode-hint]");
  const btnCalc = container.querySelector<HTMLButtonElement>("[data-btn-calculate]");
  const resultEl = container.querySelector<HTMLElement>("[data-result]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const solutionsEl = container.querySelector<HTMLElement>("[data-solutions]");
  const drawingEl = container.querySelector<HTMLElement>("[data-drawing]");
  const unitEl = container.querySelector<HTMLSelectElement>("[data-angle-unit]");
  const stepsBoxEl = container.querySelector<HTMLElement>("[data-steps-box]");
  const stepsEl = container.querySelector<HTMLElement>("[data-steps]");
  const exactEl = container.querySelector<HTMLElement>("[data-area-exact]");

  if (!btnCalc || !resultEl || !errorEl) return;

  const inputs = new Map<TriangleField, HTMLInputElement>();
  for (const box of container.querySelectorAll<HTMLElement>("[data-field]")) {
    const input = box.querySelector("input");
    if (input) inputs.set(box.dataset.field as TriangleField, input);
  }

  const text = (key: string, fallback = "") => container.dataset[key] ?? fallback;
  const get = (attr: string) => resultEl.querySelector<HTMLElement>(`[${attr}]`);
  const fmt = (n: number, decimals = 4) => formatTriangleValue(n, lang, decimals);

  let solutions: TriangleResult[] = [];
  let vertices: Vertices | undefined;
  let solved: TriangleInput | null = null;
  let steps: TriangleSteps | null = null;
  let shown = 0;
  let lastField: HTMLInputElement | null = null;

  function mode(): TriangleMode {
    const m = modeEl?.value as TriangleMode | undefined;
    return m && MODES.includes(m) ? m : "sss";
  }

  function unit(): AngleUnit {
    const u = unitEl?.value as AngleUnit | undefined;
    return u && ANGLE_UNITS.includes(u) ? u : "deg";
  }
  const deg = (n: number) => formatAngle(n, unit(), lang);

  const readField = (field: TriangleField): number => {
    const raw = inputs.get(field)?.value;
    if (ANGLE_FIELDS.includes(field)) return parseAngle(raw, lang);
    return parseLength(raw, lang, field === "S");
  };

  function applyMode() {
    const m = mode();
    const fields = TRIANGLE_MODE_FIELDS[m];
    for (const [field, input] of inputs) {
      const box = input.closest<HTMLElement>("[data-field]");
      box?.classList.toggle("hidden", !fields.includes(field));
      const label = box?.querySelector<HTMLElement>("[data-field-label]");
      if (label) {
        const own = label.dataset[m] ?? label.dataset.default ?? "";
        label.textContent = own;
        input.setAttribute("aria-label", label.dataset[m] ?? input.dataset.aria ?? own);
      }
      input.removeAttribute("aria-invalid");
    }
    container.querySelector("[data-fields-main]")?.classList.toggle("hidden", m === "coords");
    container.querySelector("[data-fields-coords]")?.classList.toggle("hidden", m !== "coords");
    for (const key of container.querySelectorAll("[data-insert-angle]")) {
      key.classList.toggle("hidden", !fields.some((f) => ANGLE_FIELDS.includes(f)));
    }
    if (hintEl) hintEl.textContent = text(`hint${cap(m)}`);
    resultEl?.classList.add("hidden");
    errorEl?.classList.add("hidden");
  }

  function showError(message: string) {
    if (!errorEl || !resultEl) return;
    errorEl.textContent = message;
    errorEl.classList.remove("hidden");
    resultEl.classList.add("hidden");
  }

  /** `silent`: called while typing after a result is on screen — never pops an error. */
  function calculate(silent = false) {
    if (!errorEl || !resultEl) return;
    const m = mode();
    const input: TriangleInput = { mode: m };
    let unreadable = false;
    const units = new Set<string>();
    const withUnit: HTMLInputElement[] = [];
    for (const field of TRIANGLE_MODE_FIELDS[m]) {
      const el = inputs.get(field);
      const raw = el?.value.trim() ?? "";
      el?.removeAttribute("aria-invalid");
      if (raw === "" || !el) continue;
      const value = readField(field);
      const unit = ANGLE_FIELDS.includes(field) ? null : splitUnit(raw, field === "S").unit;
      if (unit) {
        units.add(unit);
        withUnit.push(el);
      }
      if (Number.isNaN(value)) {
        unreadable = true;
        if (!silent) el.setAttribute("aria-invalid", "true");
      }
      input[field] = value;
    }

    const result = solveTriangle(input);
    // "3 cm" and "4 m" are not 3 and 4 of anything.
    const mixed = units.size > 1;
    if (unreadable || mixed || !result.valid) {
      if (silent) {
        resultEl.classList.add("hidden");
        return;
      }
      if (unreadable) {
        showError(text("msgUnreadable"));
        return;
      }
      if (mixed || result.valid) {
        for (const el of withUnit) el.setAttribute("aria-invalid", "true");
        showError(text("msgMixedUnits"));
        return;
      }
      const key = `msg${camel(result.code)}`;
      showError(text(`${key}${cap(m)}`, text(key, result.error)));
      return;
    }

    solutions = result.solutions;
    vertices = result.vertices;
    solved = input;
    shown = 0;
    errorEl.classList.add("hidden");
    resultEl.classList.remove("hidden");
    for (const el of resultEl.querySelectorAll("[data-triangle-only]")) {
      el.classList.toggle("hidden", solutions.length === 0);
    }
    renderSolutions();
    if (solutions.length > 0) render(solutions[0]);
    else renderArea(result.area ?? Number.NaN);
  }

  function renderSolutions() {
    if (!solutionsEl) return;
    solutionsEl.classList.toggle("hidden", solutions.length < 2);
    for (const btn of solutionsEl.querySelectorAll<HTMLButtonElement>("[data-solution]")) {
      const i = Number(btn.dataset.solution);
      btn.setAttribute("aria-pressed", String(i === shown));
      btn.classList.toggle("bg-zinc-900", i === shown);
      btn.classList.toggle("text-white", i === shown);
      btn.classList.toggle("dark:bg-zinc-100", i === shown);
      btn.classList.toggle("dark:text-zinc-900", i === shown);
    }
  }

  /** Shows another of the triangles that fit (the ambiguous case). */
  function select(i: number) {
    if (!solutions[i] || resultEl?.classList.contains("hidden")) return;
    shown = i;
    renderSolutions();
    render(solutions[i]);
  }

  /** A base and a height: the area and nothing else. */
  function renderArea(area: number) {
    const el = get("data-area");
    if (el) el.textContent = fmt(area);
    drawingEl?.replaceChildren();
    renderSteps(undefined);
  }

  function render(r: TriangleResult) {
    const fields: Record<string, string> = {
      "data-area": fmt(r.area),
      "data-perimeter": fmt(r.perimeter),
      "data-angle-a": deg(r.angleA),
      "data-angle-b": deg(r.angleB),
      "data-angle-c": deg(r.angleC),
      "data-height-a": fmt(r.heightA),
      "data-height-b": fmt(r.heightB),
      "data-height-c": fmt(r.heightC),
      "data-shape": text(`label${cap(r.shape)}`, r.shape),
      "data-angle-type": text(`label${cap(r.angleType)}`, r.angleType),
      "data-out-side-a": fmt(r.a),
      "data-out-side-b": fmt(r.b),
      "data-out-side-c": fmt(r.c),
      "data-median-a": fmt(r.medianA),
      "data-median-b": fmt(r.medianB),
      "data-median-c": fmt(r.medianC),
      "data-bisector-a": fmt(r.bisectorA),
      "data-bisector-b": fmt(r.bisectorB),
      "data-bisector-c": fmt(r.bisectorC),
      "data-inradius": fmt(r.inradius),
      "data-circumradius": fmt(r.circumradius),
      "data-semiperimeter": fmt(r.semiperimeter),
    };
    for (const [attr, val] of Object.entries(fields)) {
      const el = get(attr);
      if (el) el.textContent = val;
    }
    draw(r);
    renderSteps(r);
  }

  /** `h_a` in a step line becomes h with a subscript a. */
  function stepLine(line: string): HTMLElement {
    const p = document.createElement("p");
    for (const part of line.split(/(_[abc])/)) {
      if (/^_[abc]$/.test(part)) {
        const sub = document.createElement("sub");
        sub.textContent = part[1];
        p.append(sub);
      } else if (part) p.append(part);
    }
    return p;
  }

  function renderSteps(r: TriangleResult | undefined) {
    steps = solved && triangleSteps(solved, r, { lang, unit: unit(), solutions, index: shown });
    stepsBoxEl?.classList.toggle("hidden", !steps);
    if (exactEl) {
      exactEl.textContent = steps?.exactArea ? `= ${steps.exactArea}` : "";
      exactEl.classList.toggle("hidden", !steps?.exactArea);
    }
    if (!stepsEl) return;
    stepsEl.replaceChildren();
    if (!steps) return;

    const row = (label: string, body: string) => {
      const p = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = `${label}: `;
      p.append(strong, body);
      return p;
    };
    const list = document.createElement("ol");
    list.className = "list-decimal pl-5 space-y-2.5";
    for (const step of steps.steps) {
      const li = document.createElement("li");
      const title = document.createElement("p");
      title.className = "font-medium";
      title.textContent = step.title;
      const body = document.createElement("div");
      body.className = "text-zinc-600 dark:text-zinc-400 tabular-nums space-y-0.5";
      body.append(...step.lines.map(stepLine));
      li.append(title, body);
      list.append(li);
    }
    stepsEl.append(
      row(steps.givenLabel, steps.given),
      list,
      row(steps.answerLabel, steps.answer.join("; ")),
    );
  }

  function draw(r: TriangleResult) {
    if (!drawingEl) return;
    const overlays = new Set<Overlay>();
    for (const box of container.querySelectorAll<HTMLInputElement>("[data-overlay]")) {
      if (box.checked) overlays.add(box.dataset.overlay as Overlay);
    }
    const svg = drawTriangle(r, {
      overlays,
      label: text("labelDrawing", "Triangle drawn to scale"),
      angle: deg,
      side: (n) => fmt(n, 2),
      vertices,
    });
    drawingEl.replaceChildren(svg);
  }

  function redraw() {
    const r = solutions[shown];
    if (r && !resultEl?.classList.contains("hidden")) render(r);
  }

  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** The triangle on screen as "t=sss&a=7&b=√5&c=3/4" (dot decimals, angles in degrees). */
  function query(): string {
    const params = new URLSearchParams({ t: mode() });
    for (const field of TRIANGLE_MODE_FIELDS[mode()]) {
      const v = solved?.[field];
      if (v === undefined || !Number.isFinite(v)) continue;
      const raw = inputs.get(field)?.value.trim() ?? "";
      // A root or a fraction travels as it was typed, so it stays exact.
      const bare = splitUnit(raw, field === "S").text;
      const keep = !ANGLE_FIELDS.includes(field) && Number.isNaN(parseNum(bare));
      params.set(field, keep ? bare.replace(/,/g, ".") : String(Number(v.toFixed(10))));
    }
    if (shown > 0) params.set("s", String(shown + 1));
    return params.toString();
  }

  function load(q: string): boolean {
    const params = new URLSearchParams(q);
    const m = params.get("t") as TriangleMode | null;
    if (!m || !MODES.includes(m) || !modeEl) return false;
    if (![...modeEl.options].some((o) => o.value === m)) return false;
    modeEl.value = m;
    applyMode();
    for (const [field, input] of inputs) {
      const raw = params.get(field)?.trim() ?? "";
      const v = raw === "" ? Number.NaN : Number(raw);
      if (Number.isFinite(v)) writeNum(input, v, 10);
      else if (!ANGLE_FIELDS.includes(field) && Number.isFinite(parseLength(raw, "en"))) {
        input.value = lang === "ru" ? raw.replace(/\./g, ",") : raw;
      } else input.value = "";
    }
    calculate();
    if (params.get("s") === "2") select(1);
    return true;
  }

  function loadHash() {
    if (location.hash.startsWith("#t=") && load(location.hash.slice(1))) {
      container.scrollIntoView({ block: "start" });
    }
  }

  btnCalc.addEventListener("click", () => calculate());
  modeEl?.addEventListener("change", () => {
    if (ANY_FIELDS_MODES.includes(mode())) for (const input of inputs.values()) input.value = "";
    applyMode();
  });
  unitEl?.addEventListener("change", redraw);
  for (const box of container.querySelectorAll<HTMLInputElement>("[data-overlay]")) {
    box.addEventListener("change", () => {
      const r = solutions[shown];
      if (r) draw(r);
    });
  }

  container.querySelector("[data-btn-svg]")?.addEventListener("click", () => {
    const svg = drawingEl?.querySelector("svg");
    if (svg) download(new Blob([svgFile(svg)], { type: "image/svg+xml" }), "triangle.svg");
  });
  const pngBtn = container.querySelector<HTMLButtonElement>("[data-btn-png]");
  pngBtn?.addEventListener("click", async () => {
    const svg = drawingEl?.querySelector("svg");
    if (!svg) return;
    try {
      download(await pngFile(svg), "triangle.png");
    } catch {
      showCopyResult(pngBtn, false, { failedLabel: text("pngFailed") });
    }
  });
  const copyStepsBtn = container.querySelector<HTMLButtonElement>("[data-btn-copy-steps]");
  copyStepsBtn?.addEventListener("click", async () => {
    if (steps) showCopyResult(copyStepsBtn, await copyText(formatSolutionText(steps)));
  });
  const copyLinkBtn = container.querySelector<HTMLButtonElement>("[data-btn-copy-link]");
  copyLinkBtn?.addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}#${query()}`;
    showCopyResult(copyLinkBtn, await copyText(url));
  });

  solutionsEl?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-solution]");
    if (btn) select(Number(btn.dataset.solution));
  });

  for (const [field, input] of inputs) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") calculate();
    });
    // Once a result is on screen, it follows the inputs, so it never shows
    // the previous triangle's numbers.
    input.addEventListener("input", () => {
      if (!resultEl.classList.contains("hidden")) calculate(true);
    });
    // Arrow keys step a plain number; "5√3" or "36°52′" must not be replaced by one.
    input.addEventListener("keydown", (e) => {
      const arrow = e.key === "ArrowUp" || e.key === "ArrowDown";
      if (arrow && input.value.trim() !== "" && Number.isNaN(readNum(input))) {
        e.stopImmediatePropagation();
      }
    });
    input.addEventListener("focus", () => {
      lastField = input;
    });
    bindArrowStep(input, COORD_FIELDS.includes(field) ? {} : { min: 0 });
  }

  // Keys a phone's number pad does not have: they go into the field being edited.
  for (const key of container.querySelectorAll<HTMLButtonElement>("[data-insert]")) {
    // Keep the field focused (and the phone keyboard open).
    key.addEventListener("pointerdown", (e) => e.preventDefault());
    key.addEventListener("click", () => {
      const visible = [...inputs.values()].filter((i) => i.offsetParent !== null);
      const field = lastField && visible.includes(lastField) ? lastField : visible[0];
      if (!field) return;
      const from = field.selectionStart ?? field.value.length;
      field.setRangeText(key.dataset.insert ?? "", from, field.selectionEnd ?? from, "end");
      field.focus({ preventScroll: true });
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  for (const btn of document.querySelectorAll<HTMLElement>("[data-tri-example]")) {
    btn.addEventListener("click", () => {
      if (!load(btn.dataset.triExample ?? "")) return;
      btnCalc.focus({ preventScroll: true });
      container.scrollIntoView({ block: "start" });
    });
  }

  applyMode();
  loadHash();
  window.addEventListener("hashchange", loadHash);
}
