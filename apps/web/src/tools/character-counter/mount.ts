import { countCharacters } from "@belun/tool-engines/text/character-counter";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-textarea]");
  if (!textarea) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    characters: get("data-characters"),
    charactersNoSpaces: get("data-characters-no-spaces"),
    letters: get("data-letters"),
    digits: get("data-digits"),
    words: get("data-words"),
    lines: get("data-lines"),
    graphemes: get("data-graphemes"),
    utf16Units: get("data-utf16-units"),
    utf8Bytes: get("data-utf8-bytes"),
    cyrillic: get("data-cyrillic"),
    latin: get("data-latin"),
    spaces: get("data-spaces"),
    punctuation: get("data-punctuation"),
    emoji: get("data-emoji"),
    uniqueCharacters: get("data-unique-characters"),
    sentences: get("data-sentences"),
    paragraphs: get("data-paragraphs"),
    smsSegments: get("data-sms-segments"),
    smsEncoding: get("data-sms-encoding"),
    smsRemaining: get("data-sms-remaining"),
  };

  /** Limit meters: each carries its own cap and the label to show when it is blown. */
  const limits = Array.from(container.querySelectorAll<HTMLElement>("[data-limit]"));

  const encodingLabels = {
    gsm7: container.dataset.gsm7Label ?? "GSM-7",
    ucs2: container.dataset.ucs2Label ?? "UCS-2",
  };

  function set(el: HTMLElement | null, value: number): void {
    if (el) el.textContent = formatInt(value);
  }

  function update() {
    const result = countCharacters(textarea?.value ?? "");

    set(els.characters, result.characters);
    set(els.charactersNoSpaces, result.charactersNoSpaces);
    set(els.letters, result.letters);
    set(els.digits, result.digits);
    set(els.words, result.words);
    set(els.lines, result.lines);
    set(els.graphemes, result.graphemes);
    set(els.utf16Units, result.utf16Units);
    set(els.utf8Bytes, result.utf8Bytes);
    set(els.cyrillic, result.cyrillic);
    set(els.latin, result.latin);
    set(els.spaces, result.spaces);
    set(els.punctuation, result.punctuation);
    set(els.emoji, result.emoji);
    set(els.uniqueCharacters, result.uniqueCharacters);
    set(els.sentences, result.sentences);
    set(els.paragraphs, result.paragraphs);

    set(els.smsSegments, result.sms.segments);
    set(els.smsRemaining, result.sms.remaining);
    if (els.smsEncoding) els.smsEncoding.textContent = encodingLabels[result.sms.encoding];

    for (const meter of limits) {
      const cap = Number(meter.dataset.limit);
      const used =
        meter.dataset.limitBasis === "no-spaces" ? result.charactersNoSpaces : result.characters;
      const left = cap - used;
      const value = meter.querySelector<HTMLElement>("[data-limit-value]");
      const bar = meter.querySelector<HTMLElement>("[data-limit-bar]");
      if (value) value.textContent = formatInt(left);
      if (bar) bar.style.width = `${Math.min(100, (used / cap) * 100)}%`;
      meter.classList.toggle("text-red-600", left < 0);
      meter.classList.toggle("dark:text-red-400", left < 0);
      if (bar) {
        bar.classList.toggle("bg-red-500", left < 0);
        bar.classList.toggle("bg-zinc-900", left >= 0);
        bar.classList.toggle("dark:bg-zinc-100", left >= 0);
      }
    }
  }

  textarea.addEventListener("input", update);
  update();
}
