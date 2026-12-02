import {
  type SantaError,
  decodeSantaCard,
  drawSecretSanta,
  encodeSantaCard,
  parseExclusions,
  parseNames,
  pickNames,
  uniqueNames,
} from "@belun/tool-engines/utility/random-name-picker";
import { bindCopy, copyWithFeedback } from "../../lib/copy";

interface Strings {
  copied: string;
  failed: string;
  removed: string;
  shareTitle: string;
  shareText: string;
  errors: Record<SantaError, string>;
}

const SANTA_HASH = "#secret-santa";
/** "#santa=<card>", also with the "=" percent-encoded by a messenger. */
const CARD_RE = /^#santa(?:=|%3D)(.*)$/i;
/** What is left in the address bar once the card has been read (see `fromHash`). */
const READ_HASH = "#santa";

declare global {
  interface Window {
    __belunGtmLoaded?: boolean;
    __belunMetrikaLoaded?: boolean;
  }
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));
}

export function mount(container: HTMLElement): void {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const s = JSON.parse(container.dataset.strings ?? "{}") as Strings;
  const pageUrl = container.dataset.pageUrl ?? location.href.split("#")[0];
  const copyOpts = { copiedLabel: s.copied, failedLabel: s.failed };

  const namesInput = $<HTMLTextAreaElement>("[data-names]");
  const totalEl = $("[data-total]");
  if (!namesInput) return;

  // ── A participant's private link ─────────────────────────────────────────
  const reveal = $("[data-reveal]");
  const body = $("[data-tool-body]");

  const giverEl = $("[data-reveal-giver]");
  const showBtn = $<HTMLButtonElement>("[data-reveal-show]");
  const nameEl = $("[data-reveal-name]");
  const noteEl = $("[data-reveal-note]");
  const badEl = $("[data-reveal-bad]");
  let card: ReturnType<typeof decodeSantaCard> = null;

  // The recipient stays hidden until the tap, so a glance at the screen gives nothing away.
  function showReveal(code: string): void {
    if (!reveal || !body) return;
    card = decodeSantaCard(code);
    container.dataset.card = "";
    reveal.hidden = false;
    body.hidden = true;
    if (nameEl) {
      nameEl.hidden = true;
      nameEl.textContent = "";
    }
    if (noteEl) {
      noteEl.hidden = true;
      noteEl.textContent = "";
    }
    if (badEl) badEl.hidden = card !== null;
    if (showBtn) showBtn.hidden = card === null;
    if (giverEl) giverEl.textContent = card?.giver ?? "";
    const forEl = $("[data-reveal-for]");
    if (forEl) forEl.hidden = card === null;
  }

  showBtn?.addEventListener("click", () => {
    if (!card) return;
    if (nameEl) {
      nameEl.textContent = card.receiver;
      nameEl.hidden = false;
    }
    if (noteEl && card.note) {
      noteEl.textContent = card.note;
      noteEl.hidden = false;
    }
    showBtn.hidden = true;
  });

  function hideReveal(): void {
    delete container.dataset.card;
    if (reveal) reveal.hidden = true;
    if (body) body.hidden = false;
  }

  $("[data-reveal-own]")?.addEventListener("click", (e) => {
    e.preventDefault();
    history.replaceState(null, "", `${location.pathname}${location.search}${SANTA_HASH}`);
    hideReveal();
    setMode("santa");
  });

  // ── Modes ────────────────────────────────────────────────────────────────
  const modeBtns = container.querySelectorAll<HTMLButtonElement>("[data-mode]");
  const panels = container.querySelectorAll<HTMLElement>("[data-panel]");

  function setMode(mode: "pick" | "santa"): void {
    for (const b of modeBtns) b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    for (const p of panels) p.hidden = p.dataset.panel !== mode;
  }

  for (const b of modeBtns) {
    b.addEventListener("click", () => {
      const mode = b.dataset.mode === "santa" ? "santa" : "pick";
      setMode(mode);
      const hash = mode === "santa" ? SANTA_HASH : "";
      if (location.hash !== hash && !CARD_RE.test(location.hash)) {
        history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
      }
    });
  }

  function fromHash(): void {
    const match = CARD_RE.exec(location.hash);
    if (match) {
      showReveal(match[1]);
      // A link opened in a tab where analytics already runs (no reload: the analytics
      // loaders skip a fresh #santa= page) would be reported with the next hit, which
      // reads the address bar. Keep the card in memory and take it out of the address.
      if (window.__belunGtmLoaded || window.__belunMetrikaLoaded) {
        history.replaceState(null, "", `${location.pathname}${location.search}${READ_HASH}`);
      }
      return;
    }
    if (location.hash === READ_HASH && card) return;
    hideReveal();
    if (location.hash === SANTA_HASH || location.hash === READ_HASH) setMode("santa");
  }

  // ── Names ────────────────────────────────────────────────────────────────
  function updateTotal(): void {
    if (totalEl) totalEl.textContent = String(parseNames(namesInput?.value ?? "").length);
  }
  namesInput.addEventListener("input", updateTotal);

  // ── Pick a winner ────────────────────────────────────────────────────────
  const countInput = $<HTMLInputElement>("[data-count]");
  const removeBox = $<HTMLInputElement>("[data-remove]");
  const uniqueBox = $<HTMLInputElement>("[data-unique]");
  const errorEl = $("[data-error]");
  const resultWrap = $("[data-result-wrap]");
  const resultLabel = $("[data-result-label]");
  const resultEl = $("[data-result]");
  const removedEl = $("[data-removed]");

  $("[data-pick]")?.addEventListener("click", () => {
    if (!resultWrap || !resultEl) return;
    let names = parseNames(namesInput.value);
    let removed = 0;
    if (uniqueBox?.checked) ({ names, removed } = uniqueNames(names));
    const count = Math.max(1, Math.floor(Number(countInput?.value) || 1));
    const result = pickNames(names, count);

    if (result.winners.length === 0) {
      resultWrap.hidden = true;
      if (errorEl) errorEl.hidden = false;
      return;
    }

    if (errorEl) errorEl.hidden = true;
    if (resultLabel) {
      const { one, many } = resultLabel.dataset;
      resultLabel.textContent = (result.winners.length > 1 ? many : one) ?? "";
    }

    resultEl.textContent = "";
    for (const winner of result.winners) {
      const line = document.createElement("div");
      line.textContent = winner;
      resultEl.append(line);
    }
    if (removedEl) {
      removedEl.hidden = removed === 0;
      removedEl.textContent = removed ? fill(s.removed, { n: removed }) : "";
    }
    resultWrap.hidden = false;

    if (removeBox?.checked) {
      namesInput.value = result.remaining.join("\n");
      updateTotal();
    }
  });

  // ── Secret Santa ─────────────────────────────────────────────────────────
  const exclusionsInput = $<HTMLTextAreaElement>("[data-exclusions]");
  const noteInput = $<HTMLInputElement>("[data-note]");
  const santaError = $("[data-santa-error]");
  const santaResult = $("[data-santa-result]");
  const linksEl = $("[data-links]");
  const pairsEl = $("[data-pairs]");
  let links: { giver: string; url: string }[] = [];

  function linkFor(giver: string, receiver: string, note: string): string {
    return `${pageUrl}#santa=${encodeSantaCard({ giver, receiver, note })}`;
  }

  function clearSanta(): void {
    links = [];
    if (santaResult) santaResult.hidden = true;
    if (linksEl) linksEl.textContent = "";
    if (pairsEl) pairsEl.textContent = "";
  }

  // An edit makes the shown links stale: hide them rather than leave a draw
  // that no longer matches the list on screen.
  for (const input of [namesInput, exclusionsInput, noteInput]) {
    input?.addEventListener("input", () => {
      if (links.length) clearSanta();
    });
  }

  $("[data-draw]")?.addEventListener("click", () => {
    if (!santaError || !santaResult || !linksEl || !pairsEl) return;
    const result = drawSecretSanta(parseNames(namesInput.value), {
      groups: parseExclusions(exclusionsInput?.value ?? ""),
    });
    clearSanta();
    if (result.error) {
      santaError.textContent = fill(s.errors[result.error], { name: result.name ?? "" });
      santaError.hidden = false;
      return;
    }
    santaError.hidden = true;
    const note = (noteInput?.value ?? "").trim();
    const canShare = typeof navigator.share === "function";

    for (const { giver, receiver } of result.pairs) {
      const url = linkFor(giver, receiver, note);
      links.push({ giver, url });

      const li = document.createElement("li");
      li.className = "flex flex-wrap items-center justify-between gap-2 py-2";
      const name = document.createElement("span");
      name.className = "font-medium text-zinc-900 dark:text-zinc-100 break-words";
      name.textContent = giver;
      const actions = document.createElement("span");
      actions.className = "flex gap-2";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className =
        "min-h-10 px-3 py-1.5 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors";
      copyBtn.textContent = linksEl.dataset.copy ?? "";
      copyBtn.dataset.copyLink = giver;
      copyBtn.addEventListener("click", () => {
        void copyWithFeedback(copyBtn, url, copyOpts);
      });
      actions.append(copyBtn);
      if (canShare) {
        const shareBtn = document.createElement("button");
        shareBtn.type = "button";
        shareBtn.className = copyBtn.className;
        shareBtn.textContent = linksEl.dataset.share ?? "";
        shareBtn.addEventListener("click", () => {
          navigator
            .share({ title: s.shareTitle, text: fill(s.shareText, { name: giver }), url })
            .catch(() => {});
        });
        actions.append(shareBtn);
      }
      li.append(name, actions);
      linksEl.append(li);

      const pair = document.createElement("li");
      pair.textContent = `${giver} → ${receiver}`;
      pairsEl.append(pair);
    }
    santaResult.hidden = false;
  });

  bindCopy(
    $("[data-copy-all]"),
    () => links.map((l) => `${l.giver}: ${l.url}`).join("\n"),
    copyOpts,
  );

  window.addEventListener("hashchange", fromHash);
  fromHash();
  updateTotal();
}
