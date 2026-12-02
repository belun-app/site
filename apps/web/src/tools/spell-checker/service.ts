import {
  type SpellLang,
  type Speller,
  type SuggestionCache,
  type TextCheckResult,
  checkRules,
  checkText,
  createSpeller,
  languagesIn,
} from "@belun/tool-engines/text/spell-checker";

/**
 * The spell checker's working part: fetches the dictionaries, builds the spellers and
 * checks text. It runs inside a Web Worker (worker.ts) so that building a dictionary
 * (~250 ms for ru_RU) and searching suggestions for a long unknown word never freeze
 * typing; `mount.ts` falls back to running it on the page when Worker is unavailable,
 * with smaller time slices.
 */

export type ServiceRequest =
  | { type: "prefetch"; text: string }
  | { type: "check"; id: number; text: string; retry: boolean; words: string[] };

export type ServiceReply =
  /** Dictionaries are being fetched for check `id`. */
  | { type: "loading"; id: number }
  /**
   * A result for check `id`. `failed` lists the languages the text needs whose
   * dictionary did not load; their words are in `result.unloaded`. More replies for
   * the same id follow while some suggestions are still `pending`.
   */
  | { type: "result"; id: number; result: TextCheckResult; failed: SpellLang[] };

export interface ServiceTiming {
  /** Budget for suggestions in the first reply, ms. */
  first: number;
  /** Budget per follow-up slice while suggestions are pending, ms. */
  next: number;
  /** Most time spent on the suggestions for one word, ms. */
  perWord: number;
}

const DICT_BASE = "/dict";

export class SpellService {
  private readonly spellers: Partial<Record<SpellLang, Speller>> = {};
  private readonly loading: Partial<Record<SpellLang, Promise<Speller>>> = {};
  /** Languages whose last load failed. Only an explicit retry fetches them again. */
  private readonly failed = new Set<SpellLang>();
  private readonly cache: SuggestionCache = new Map();
  private current = 0;

  constructor(
    private readonly send: (reply: ServiceReply) => void,
    private readonly timing: ServiceTiming,
    private readonly yieldNow: () => Promise<void> = () =>
      new Promise((resolve) => setTimeout(resolve, 0)),
  ) {}

  handle(request: ServiceRequest): void {
    if (request.type === "prefetch") this.prefetch(request.text);
    else void this.check(request.id, request.text, request.retry, request.words);
  }

  /** Starts fetching the dictionaries a text will need. Never retries a failed one. */
  prefetch(text: string): void {
    for (const lang of languagesIn(text)) {
      if (!this.spellers[lang] && !this.failed.has(lang)) this.load(lang).catch(() => {});
    }
  }

  /** `words`: the user's own dictionary, in lower case. */
  async check(id: number, text: string, retry: boolean, words: string[] = []): Promise<void> {
    this.current = id;
    if (retry) this.failed.clear();
    const langs = languagesIn(text);
    const toLoad = langs.filter((lang) => !this.spellers[lang] && !this.failed.has(lang));
    if (toLoad.length) {
      this.send({ type: "loading", id });
      await Promise.allSettled(toLoad.map((lang) => this.load(lang)));
      if (id !== this.current) return;
    }
    const failed = langs.filter((lang) => !this.spellers[lang]);

    const ignore = new Set(words);
    // The rules take one pass whatever the spelling time slices; their result is reused.
    const rules = checkRules(text, this.spellers);
    let budget = this.timing.first;
    for (;;) {
      const result = checkText(text, this.spellers, {
        rules,
        ignore,
        cache: this.cache,
        deadline: performance.now() + budget,
        suggestTimeoutMs: this.timing.perWord,
      });
      this.send({ type: "result", id, result, failed });
      if (!result.misspelled.some((m) => m.pending)) return;
      // Let a newer check (the user kept typing) take over between slices.
      await this.yieldNow();
      if (id !== this.current) return;
      budget = this.timing.next;
    }
  }

  private load(lang: SpellLang): Promise<Speller> {
    const ready = this.spellers[lang];
    if (ready) return Promise.resolve(ready);
    let pending = this.loading[lang];
    if (!pending) {
      const get = (name: string) =>
        fetch(`${DICT_BASE}/${name}`).then((r) => {
          if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
          return r.text();
        });
      pending = Promise.all([
        get(`${lang}.aff.txt`),
        get(`${lang}.dic.txt`),
        // Only ranks the suggestions: without it the check itself is the same.
        get(`${lang}.freq.txt`).catch(() => ""),
      ]).then(([aff, dic, freq]) => {
        const speller = createSpeller(lang, aff, dic, freq);
        this.spellers[lang] = speller;
        this.failed.delete(lang);
        return speller;
      });
      pending
        .catch(() => {
          this.failed.add(lang);
        })
        .finally(() => {
          delete this.loading[lang];
        });
      this.loading[lang] = pending;
    }
    return pending;
  }
}
