import {
  type FlexItem,
  type FlexLayout,
  MAX_ITEMS,
  PRESET_IDS,
  buildFlexbox,
  decodeLayout,
  defaultItem,
  defaultLayout,
  encodeLayout,
  isColumn,
  itemLabel,
  normalizeItem,
  normalizeLayout,
  presetLayout,
} from "@belun/tool-engines/dev/css-flexbox-generator";
import { bindCopy } from "../../lib/copy";
import { type Lang, NOTE_TEXT, PRESET_TEXT, UI_TEXT } from "./strings";

const STORAGE_KEY = "belun:css-flexbox-generator";

/** White text on each of these is at least 4.5:1. */
const COLORS = ["#4f46e5", "#be185d", "#b45309", "#047857", "#0369a1", "#7c3aed"];
/** Text sizes (px) of the items when "mixed text sizes" is on. */
const SIZES = [14, 20, 16, 26];
const PLAIN_SIZE = 15;

type ContainerKey = "display" | "direction" | "wrap" | "justify" | "align" | "alignContent";
type NumberKey = "rowGap" | "columnGap" | "width" | "height";
type ItemNumberKey = "grow" | "shrink" | "basis" | "order";

const SHORTHANDS: Record<string, Pick<FlexItem, "grow" | "shrink" | "basis" | "basisUnit">> = {
  initial: { grow: 0, shrink: 1, basis: 0, basisUnit: "auto" },
  one: { grow: 1, shrink: 1, basis: 0, basisUnit: "%" },
  auto: { grow: 1, shrink: 1, basis: 0, basisUnit: "auto" },
  none: { grow: 0, shrink: 0, basis: 0, basisUnit: "auto" },
};

const MAIN_ARROW = { row: "→", "row-reverse": "←", column: "↓", "column-reverse": "↑" } as const;

function readSaved(): FlexLayout | null {
  try {
    return decodeLayout(localStorage.getItem(STORAGE_KEY) ?? "");
  } catch {
    return null; // storage blocked
  }
}

function save(layout: FlexLayout): void {
  try {
    localStorage.setItem(STORAGE_KEY, encodeLayout(layout) || "#flex");
  } catch {
    // Storage blocked or full: the tool works without it.
  }
}

export function mount(container: HTMLElement): void {
  const one = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const all = <T extends HTMLElement>(sel: string) => [...container.querySelectorAll<T>(sel)];

  const stage = one("[data-stage]");
  const preview = one("[data-preview]");
  const output = one("[data-output]");
  const chips = one("[data-chips]");
  if (!stage || !preview || !output || !chips) return;

  const caption = one("[data-caption]");
  const notes = one("[data-notes]");
  const status = one("[data-status]");
  const gapLink = one<HTMLInputElement>("[data-gap-link]");
  const showDefaults = one<HTMLInputElement>("[data-show-defaults]");
  const textInput = one<HTMLInputElement>("[data-item-text]");
  const addBtn = one<HTMLButtonElement>("[data-add]");
  const removeBtn = one<HTMLButtonElement>("[data-remove]");
  const minName = one("[data-min-name]");
  const itemTab = one("[data-item-tab]");

  const lang: Lang = container.dataset.lang === "ru" ? "ru" : "en";
  const ui = UI_TEXT[lang];

  const shared = decodeLayout(location.hash);
  let layout = shared ?? readSaved() ?? defaultLayout();
  let selected = 0;
  let view: "css" | "html" = "css";
  let code = { css: "", html: "" };
  let statusTimer: ReturnType<typeof setTimeout> | undefined;

  function current(): FlexItem {
    return layout.items[selected] ?? defaultItem();
  }

  // --- drawing ---------------------------------------------------------------

  function drawPreview(declarations: string[][], containerCss: string[]): void {
    if (!preview) return;
    // `height` comes from the layout, whether or not it is in the copied CSS.
    preview.style.cssText = containerCss.filter((d) => !d.startsWith("height:")).join(" ");
    preview.style.height = `${layout.height}px`;
    // An inline-flex container takes its width from the items; that is the point of it.
    if (layout.display === "flex") preview.style.width = `${layout.width}%`;
    else preview.style.maxWidth = `${layout.width}%`;

    layout.items.forEach((item, index) => {
      let el = preview.children[index] as HTMLElement | undefined;
      if (!el) {
        el = document.createElement("div");
        preview.append(el);
      }
      const size = layout.mixedSizes ? SIZES[index % SIZES.length] : PLAIN_SIZE;
      // Only looks: nothing here sets a size, so the box behaves like any block with text.
      el.style.cssText = [
        "padding: 8px 12px;",
        "border-radius: 8px;",
        "color: #fff;",
        "font-weight: 600;",
        "line-height: 1.25;",
        `font-size: ${size}px;`,
        `background: ${COLORS[index % COLORS.length]};`,
        ...(declarations[index] ?? []),
        "cursor: pointer;",
        index === selected ? "outline: 3px solid currentColor; outline-offset: -5px;" : "",
      ].join(" ");
      el.dataset.index = String(index);
      const label = itemLabel(item, index);
      if (el.textContent !== label) el.textContent = label;
    });
    while (preview.children.length > layout.items.length) preview.lastElementChild?.remove();

    const labels = layout.items.map(itemLabel).join(", ");
    preview.setAttribute("aria-label", ui.preview.replace("{items}", labels));
  }

  /** Axes, the size of the selected item and how far the items stick out. */
  function drawCaption(): void {
    if (!preview || !caption) return;
    const box = preview.getBoundingClientRect();
    let over = 0;
    for (const el of preview.children) {
      const r = el.getBoundingClientRect();
      over = Math.max(
        over,
        box.left - r.left,
        r.right - box.right,
        box.top - r.top,
        r.bottom - box.bottom,
      );
    }
    const column = isColumn(layout.direction);
    const reversed = layout.wrap === "wrap-reverse";
    const cross = column ? (reversed ? "←" : "→") : reversed ? "↑" : "↓";
    const parts = [`${ui.mainAxis} ${MAIN_ARROW[layout.direction]}`, `${ui.crossAxis} ${cross}`];
    const r = preview.children[selected]?.getBoundingClientRect();
    if (r) {
      const n = (v: number) => Math.round(v);
      parts.push(
        `${ui.item.replace("{n}", String(selected + 1))}: ${n(r.width)}×${n(r.height)} px`,
      );
    }
    if (over >= 1) parts.push(ui.overflow.replace("{n}", String(Math.round(over))));
    caption.textContent = parts.join(" · ");
  }

  function drawNotes(list: ReturnType<typeof buildFlexbox>["notes"]): void {
    if (!notes) return;
    notes.hidden = list.length === 0;
    notes.replaceChildren(
      ...list.map((note) => {
        const li = document.createElement("li");
        li.dataset.note = note.code;
        li.textContent = NOTE_TEXT[lang][note.code].replace("{props}", note.props.join(", "));
        return li;
      }),
    );
  }

  function drawChips(): void {
    if (!chips) return;
    const count = layout.items.length;
    while (chips.children.length > count) chips.lastElementChild?.remove();
    for (let i = chips.children.length; i < count; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = chips.dataset.class ?? "";
      btn.dataset.chip = String(i);
      btn.textContent = String(i + 1);
      btn.setAttribute("aria-label", ui.item.replace("{n}", String(i + 1)));
      chips.append(btn);
    }
    [...chips.children].forEach((btn, i) => {
      btn.setAttribute("aria-pressed", String(i === selected));
    });
    // A disabled button loses the keyboard focus, so these two are only marked.
    addBtn?.setAttribute("aria-disabled", String(count >= MAX_ITEMS));
    removeBtn?.setAttribute("aria-disabled", String(count <= 1));
    addBtn?.classList.toggle("opacity-40", count >= MAX_ITEMS);
    removeBtn?.classList.toggle("opacity-40", count <= 1);
  }

  function setValue(el: HTMLInputElement | HTMLSelectElement | null, value: string): void {
    // Never rewrite the field the visitor is typing in.
    if (el && el !== document.activeElement && el.value !== value) el.value = value;
  }

  function drawControls(): void {
    for (const btn of all<HTMLButtonElement>("[data-group]")) {
      const key = btn.dataset.group as ContainerKey;
      btn.setAttribute("aria-pressed", String(layout[key] === btn.dataset.value));
    }
    for (const input of all<HTMLInputElement>("[data-number]")) {
      const key = input.dataset.number as NumberKey;
      if (Number(input.value) !== layout[key]) input.value = String(layout[key]);
      const out = one(`[data-out="${key}"]`);
      if (out) out.textContent = `${layout[key]}${key === "width" ? "%" : "px"}`;
      input.setAttribute("aria-valuetext", out?.textContent ?? "");
    }
    for (const input of all<HTMLInputElement>("[data-check]")) {
      input.checked = layout[input.dataset.check as "includeHeight" | "mixedSizes"];
    }

    const item = current();
    if (itemTab) itemTab.textContent = ui.item.replace("{n}", String(selected + 1));
    setValue(textInput, item.text);
    if (textInput) textInput.placeholder = `div ${selected + 1}`;
    for (const input of all<HTMLInputElement>("[data-item-number]")) {
      const key = input.dataset.itemNumber as ItemNumberKey;
      const off = key === "basis" && item.basisUnit === "auto";
      input.disabled = off;
      setValue(input, off ? "" : String(item[key]));
    }
    for (const select of all<HTMLSelectElement>("[data-item-select]")) {
      select.value = item[select.dataset.itemSelect as "basisUnit" | "alignSelf"];
    }
    for (const input of all<HTMLInputElement>("[data-item-check]")) {
      input.checked = item[input.dataset.itemCheck as "push" | "minZero"];
    }
    for (const btn of all<HTMLButtonElement>("[data-flex]")) {
      const s = SHORTHANDS[btn.dataset.flex ?? ""];
      const on =
        !!s &&
        s.grow === item.grow &&
        s.shrink === item.shrink &&
        s.basisUnit === item.basisUnit &&
        (s.basisUnit === "auto" || s.basis === item.basis);
      btn.setAttribute("aria-pressed", String(on));
    }
    if (minName) {
      minName.textContent = `${isColumn(layout.direction) ? "min-height" : "min-width"}: 0`;
    }
    for (const btn of all<HTMLButtonElement>("[data-view]")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.view === view));
    }
  }

  function draw(): void {
    selected = Math.min(selected, layout.items.length - 1);
    const result = buildFlexbox(layout, { showDefaults: showDefaults?.checked });
    code = { css: result.css, html: result.html };
    if (output) output.textContent = code[view];
    drawPreview(result.itemDeclarations, result.container.declarations);
    drawNotes(result.notes);
    drawChips();
    drawControls();
    drawCaption();
  }

  /** A change made by the visitor: draw it, remember it, tell screen readers. */
  function changed(): void {
    draw();
    save(layout);
    // The address still holds the shared layout it was opened with; it is out of date now.
    if (decodeLayout(location.hash)) {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
    clearTimeout(statusTimer);
    if (status) {
      status.textContent = "";
      statusTimer = setTimeout(() => {
        status.textContent = ui.updated;
      }, 600);
    }
  }

  function change(patch: Partial<FlexLayout>): void {
    layout = normalizeLayout({ ...layout, ...patch });
    changed();
  }

  function changeItem(patch: Partial<FlexItem>): void {
    const items = layout.items.map((item, i) => (i === selected ? { ...item, ...patch } : item));
    change({ items });
  }

  function load(next: FlexLayout): void {
    layout = next;
    selected = 0;
    if (gapLink) gapLink.checked = layout.rowGap === layout.columnGap;
  }

  // --- container -------------------------------------------------------------

  for (const btn of all<HTMLButtonElement>("[data-group]")) {
    btn.addEventListener("click", () => {
      change({ [btn.dataset.group ?? ""]: btn.dataset.value } as Partial<FlexLayout>);
    });
  }

  for (const input of all<HTMLInputElement>("[data-number]")) {
    input.addEventListener("input", () => {
      const key = input.dataset.number as NumberKey;
      const value = Number(input.value);
      const isGap = key === "rowGap" || key === "columnGap";
      if (isGap && gapLink?.checked) change({ rowGap: value, columnGap: value });
      else change({ [key]: value });
    });
  }

  gapLink?.addEventListener("change", () => {
    if (gapLink.checked) change({ columnGap: layout.rowGap });
  });

  for (const input of all<HTMLInputElement>("[data-check]")) {
    input.addEventListener("change", () => {
      change({ [input.dataset.check ?? ""]: input.checked } as Partial<FlexLayout>);
    });
  }

  // --- items -----------------------------------------------------------------

  chips.addEventListener("click", (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>("[data-chip]");
    if (!chip) return;
    selected = Number(chip.dataset.chip);
    draw();
  });

  // A shortcut for the mouse and touch; the chips are the same thing for the keyboard.
  preview.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
    if (!el) return;
    selected = Number(el.dataset.index);
    showTab("item");
    draw();
  });

  addBtn?.addEventListener("click", () => {
    if (layout.items.length >= MAX_ITEMS) return;
    selected = layout.items.length;
    change({ items: [...layout.items, defaultItem()] });
  });

  removeBtn?.addEventListener("click", () => {
    if (layout.items.length <= 1) return;
    change({ items: layout.items.filter((_, i) => i !== selected) });
  });

  textInput?.addEventListener("input", () => changeItem({ text: textInput.value }));
  textInput?.addEventListener("change", () => {
    textInput.value = current().text;
  });

  for (const input of all<HTMLInputElement>("[data-item-number]")) {
    const key = input.dataset.itemNumber as ItemNumberKey;
    input.addEventListener("input", () => {
      // An empty or half-typed number ("-", "1e") keeps the last value until the field is left.
      if (input.value !== "" && Number.isFinite(input.valueAsNumber)) {
        changeItem({ [key]: input.valueAsNumber });
      }
    });
    // Leaving the field shows the value that is really in the code.
    input.addEventListener("change", () => {
      if (input.value === "" && input.validity.valid) {
        changeItem({ [key]: defaultItem()[key] });
      }
      input.value = input.disabled ? "" : String(current()[key]);
    });
  }

  for (const select of all<HTMLSelectElement>("[data-item-select]")) {
    select.addEventListener("change", () => {
      changeItem({ [select.dataset.itemSelect ?? ""]: select.value } as Partial<FlexItem>);
    });
  }

  for (const input of all<HTMLInputElement>("[data-item-check]")) {
    input.addEventListener("change", () => {
      changeItem({ [input.dataset.itemCheck ?? ""]: input.checked } as Partial<FlexItem>);
    });
  }

  for (const btn of all<HTMLButtonElement>("[data-flex]")) {
    btn.addEventListener("click", () => {
      const s = SHORTHANDS[btn.dataset.flex ?? ""];
      if (s) changeItem(s);
    });
  }

  one("[data-apply-all]")?.addEventListener("click", () => {
    const source = current();
    change({ items: layout.items.map((item) => ({ ...source, text: item.text })) });
  });

  one("[data-reset-item]")?.addEventListener("click", () => {
    const text = current().text;
    changeItem({ ...normalizeItem({}), text });
  });

  // --- tabs ------------------------------------------------------------------

  const tabs = all<HTMLButtonElement>("[data-tab]");
  function showTab(name: string): void {
    for (const tab of tabs) {
      const on = tab.dataset.tab === name;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    for (const panel of all("[data-panel]")) panel.hidden = panel.dataset.panel !== name;
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => showTab(tab.dataset.tab ?? ""));
    tab.addEventListener("keydown", (e) => {
      let to = -1;
      if (e.key === "ArrowRight") to = (i + 1) % tabs.length;
      else if (e.key === "ArrowLeft") to = (i + tabs.length - 1) % tabs.length;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = tabs.length - 1;
      const next = tabs[to];
      if (!next) return;
      e.preventDefault();
      showTab(next.dataset.tab ?? "");
      next.focus();
    });
  });

  // --- presets, code, link -----------------------------------------------------

  for (const btn of all<HTMLButtonElement>("[data-preset]")) {
    btn.addEventListener("click", () => {
      const id = PRESET_IDS.find((p) => p === btn.dataset.preset);
      if (!id) return;
      load(presetLayout(id, PRESET_TEXT[lang][id].items));
      changed();
    });
  }

  for (const btn of all<HTMLButtonElement>("[data-view]")) {
    btn.addEventListener("click", () => {
      view = btn.dataset.view === "html" ? "html" : "css";
      draw();
    });
  }

  showDefaults?.addEventListener("change", changed);

  one("[data-reset]")?.addEventListener("click", () => {
    load(defaultLayout());
    if (showDefaults) showDefaults.checked = false;
    changed();
  });

  bindCopy(one<HTMLButtonElement>("[data-copy]"), () => code[view]);
  bindCopy(
    one<HTMLButtonElement>("[data-copy-link]"),
    () => `${location.origin}${location.pathname}${encodeLayout(layout) || "#flex"}`,
  );

  window.addEventListener("hashchange", () => {
    const next = decodeLayout(location.hash);
    if (!next) return;
    load(next);
    draw();
    // The links of the layouts section are far below the tool.
    container.scrollIntoView({ block: "start" });
  });

  // The same link a second time changes no hash, but must still lead to the tool.
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[data-flex-example]")) {
    link.addEventListener("click", () => {
      if (link.hash === location.hash) container.scrollIntoView({ block: "start" });
    });
  }

  if (typeof ResizeObserver !== "undefined") new ResizeObserver(drawCaption).observe(preview);

  load(layout);
  draw();
}
