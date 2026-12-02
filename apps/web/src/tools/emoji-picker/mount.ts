import {
  EMOJI_GROUPS,
  type EmojiGroupId,
  type EmojiLocale,
  findEmoji,
  searchEmoji,
  toCodePoints,
} from "@belun/tool-engines/utility/emoji-picker";
import { announce, copyLabels, copyText, copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";

const RECENT_KEY = "belun:emoji-recent";
const RECENT_LIMIT = 24;
const TONE_KEY = "belun:emoji-tone";
const TONE_SWATCHES = ["✋", "✋🏻", "✋🏼", "✋🏽", "✋🏾", "✋🏿"];

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_LIMIT)));
  } catch {
    // private mode / storage disabled — recents simply do not persist
  }
}

export function mount(container: HTMLElement): void {
  const locale: EmojiLocale = container.dataset.locale === "ru" ? "ru" : "en";

  const searchInput = container.querySelector<HTMLInputElement>("[data-search]");
  const tabsEl = container.querySelector<HTMLElement>("[data-tabs]");
  const toneEl = container.querySelector<HTMLElement>("[data-tones]");
  const gridEl = container.querySelector<HTMLElement>("[data-grid]");
  const countEl = container.querySelector<HTMLElement>("[data-count]");
  const emptyEl = container.querySelector<HTMLElement>("[data-empty]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  const recentWrap = container.querySelector<HTMLElement>("[data-recent-wrap]");
  const recentEl = container.querySelector<HTMLElement>("[data-recent]");
  const trayEl = container.querySelector<HTMLInputElement>("[data-tray]");
  const copyTrayBtn = container.querySelector<HTMLButtonElement>("[data-copy-tray]");
  const clearTrayBtn = container.querySelector<HTMLButtonElement>("[data-clear-tray]");
  const clearRecentBtn = container.querySelector<HTMLButtonElement>("[data-clear-recent]");

  if (!gridEl) return;

  const copiedTpl = container.dataset.copiedMsg ?? "{emoji}";
  const failedTpl = container.dataset.failedMsg ?? copyLabels(container).failed;
  const countTpl = container.dataset.countMsg ?? "{n} emoji";

  let group: EmojiGroupId | "all" = "all";
  let tone = 0;
  let recent = readRecent();
  let statusTimer: ReturnType<typeof setTimeout> | undefined;

  try {
    const stored = Number.parseInt(localStorage.getItem(TONE_KEY) ?? "0", 10);
    if (Number.isFinite(stored) && stored >= 0 && stored <= 5) tone = stored;
  } catch {
    tone = 0;
  }

  const btnBase =
    "flex h-11 w-11 items-center justify-center rounded-lg text-2xl leading-none transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100";

  function renderTabs() {
    if (!tabsEl) return;
    const allLabel = locale === "ru" ? "Все" : "All";
    const tabs: { id: string; label: string; icon: string }[] = [
      { id: "all", label: allLabel, icon: "🔎" },
      ...EMOJI_GROUPS.map((g) => ({
        id: g.id as string,
        label: locale === "ru" ? g.labelRu : g.label,
        icon: g.icon,
      })),
    ];

    tabsEl.innerHTML = tabs
      .map((t) => {
        const active = t.id === group;
        const classes = active
          ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900"
          : "border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800";
        return `<button type="button" data-group-id="${t.id}" aria-pressed="${active}" title="${escapeAttr(t.label)}" class="shrink-0 rounded-xl border px-3 py-1.5 text-sm transition-colors ${classes}"><span aria-hidden="true">${t.icon}</span> <span class="hidden sm:inline">${escapeAttr(t.label)}</span></button>`;
      })
      .join("");
  }

  function renderTones() {
    if (!toneEl) return;
    const label = locale === "ru" ? "Тон кожи" : "Skin tone";
    toneEl.innerHTML = TONE_SWATCHES.map((swatch, index) => {
      const active = index === tone;
      const ring = active
        ? "ring-2 ring-zinc-900 dark:ring-zinc-100"
        : "hover:bg-zinc-100 dark:hover:bg-zinc-800";
      return `<button type="button" data-tone-value="${index}" aria-pressed="${active}" aria-label="${escapeAttr(label)} ${index + 1}" class="h-8 w-8 rounded-lg text-lg leading-none transition-colors ${ring}">${swatch}</button>`;
    }).join("");
  }

  function renderRecent() {
    if (!recentEl || !recentWrap) return;
    recentWrap.classList.toggle("hidden", recent.length === 0);
    recentEl.innerHTML = recent
      .map((char) => {
        const meta = findEmoji(char);
        const name = meta ? (locale === "ru" ? meta.nameRu : meta.name) : char;
        return `<button type="button" data-emoji="${escapeAttr(char)}" title="${escapeAttr(name)}" aria-label="${escapeAttr(name)}" class="${btnBase}">${char}</button>`;
      })
      .join("");
  }

  function renderGrid() {
    const query = searchInput?.value ?? "";
    const result = searchEmoji(query, { group, locale, tone });

    gridEl.innerHTML = result.items
      .map((item) => {
        const title = `${item.name} · ${toCodePoints(item.char)}`;
        return `<button type="button" data-emoji="${escapeAttr(item.char)}" title="${escapeAttr(title)}" aria-label="${escapeAttr(item.name)}" class="${btnBase}">${item.char}</button>`;
      })
      .join("");

    if (countEl) countEl.textContent = countTpl.replace("{n}", formatInt(result.total));
    if (emptyEl) emptyEl.classList.toggle("hidden", result.total > 0);
  }

  function flash(message: string) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.remove("opacity-0");
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusEl.classList.add("opacity-0");
    }, 1600);
  }

  async function pick(char: string) {
    const ok = await copyText(char);
    const message = ok ? copiedTpl.replace("{emoji}", char) : failedTpl;
    flash(message);
    announce(message);

    recent = [char, ...recent.filter((c) => c !== char)].slice(0, RECENT_LIMIT);
    writeRecent(recent);
    renderRecent();

    if (trayEl) trayEl.value += char;
  }

  container.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-emoji]");
    if (target?.dataset.emoji) {
      void pick(target.dataset.emoji);
      return;
    }

    const tab = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-group-id]");
    if (tab?.dataset.groupId) {
      group = tab.dataset.groupId as EmojiGroupId | "all";
      renderTabs();
      renderGrid();
      return;
    }

    const toneBtn = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-tone-value]");
    if (toneBtn?.dataset.toneValue) {
      tone = Number.parseInt(toneBtn.dataset.toneValue, 10) || 0;
      try {
        localStorage.setItem(TONE_KEY, String(tone));
      } catch {
        // ignore
      }
      renderTones();
      renderGrid();
    }
  });

  searchInput?.addEventListener("input", () => {
    // Typing a query should search everything, not just the open category
    if (searchInput.value.trim() && group !== "all") {
      group = "all";
      renderTabs();
    }
    renderGrid();
  });

  copyTrayBtn?.addEventListener("click", async () => {
    if (!copyTrayBtn || !trayEl?.value) return;
    await copyWithFeedback(copyTrayBtn, trayEl.value);
  });

  clearTrayBtn?.addEventListener("click", () => {
    if (trayEl) trayEl.value = "";
  });

  clearRecentBtn?.addEventListener("click", () => {
    recent = [];
    writeRecent(recent);
    renderRecent();
  });

  renderTabs();
  renderTones();
  renderRecent();
  renderGrid();
}
