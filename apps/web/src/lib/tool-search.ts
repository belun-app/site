/**
 * Matching for the header search. Every word of the query must match a word of the
 * tool's name, category or description: the whole word, its start, or (in the name) any
 * part. Russian endings are dropped («сжать» finds «Сжатие PDF»), file types and a few
 * everyday words have synonyms («пдф», «фото», «ворд»). A match in the name ranks above
 * one in the description, a whole word above a start. When no tool has every word, the
 * tools with all but one are shown. Case, «ё» and accents do not matter.
 */
export interface ToolEntry {
  /** address */
  u: string;
  /** name */
  n: string;
  /** category label */
  c: string;
  /** one line */
  d: string;
}

/** Other spellings of a query word (after its ending is dropped); each is tried in its place. */
const ALIASES: Record<string, string[]> = {
  пдф: ["pdf"],
  джпг: ["jpg"],
  жпг: ["jpg"],
  джпег: ["jpeg", "jpg"],
  пнг: ["png"],
  джсон: ["json"],
  ворд: ["word"],
  айпи: ["ip"],
  фот: ["фот", "изображ", "картин"],
  картин: ["картин", "изображ", "фот"],
  изображен: ["изображ", "картин", "фот"],
  подсчет: ["подсчет", "счетчик"],
  уменьш: ["уменьш", "сжат", "размер"],
  перевод: ["перевод", "конвертер"],
  photo: ["photo", "image", "picture"],
  picture: ["picture", "image", "photo"],
  colour: ["colour", "color"],
};

// Accents go («café» = «cafe»), «й» stays a letter of its own: every combining mark of
// U+0300–U+036F is dropped, except the breve (U+0306) right after «и». A loop rather than
// a regex, because combining marks in a character class read as attached to the bracket.
const fold = (s: string) => {
  const decomposed = s.toLowerCase().replaceAll("ё", "е").normalize("NFD");
  let out = "";
  let prev = "";
  for (const ch of decomposed) {
    const code = ch.codePointAt(0) ?? 0;
    const mark = code >= 0x300 && code <= 0x36f;
    if (!mark || (code === 0x306 && prev === "и")) out += ch;
    prev = ch;
  }
  return out.normalize("NFC");
};

const words = (s: string) =>
  fold(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** A Russian word without its ending («сжать» → «сжа», «картинки» → «картин»). */
const RU_END =
  /(?:ать|ять|ить|еть|ание|ение|ть|ие|ия|ий|ый|ая|ое|ые|ой|ей|ов|ам|ах|ки|ку|ка|ы|и|а|я|е|у|ю|о|ь|й)$/;
function stem(w: string): string {
  if (!/^[а-я]+$/.test(w)) return w;
  const s = w.replace(RU_END, "");
  return s.length >= 3 ? s : w.slice(0, Math.max(3, w.length - 1));
}

/** Score of one query word (with its alternatives) against a tool; 0 = no match. */
function wordScore(alts: string[], name: string, nameWords: string[], rest: string[]): number {
  let best = 0;
  for (const w of alts) {
    if (nameWords.includes(w)) best = Math.max(best, 4);
    else if (nameWords.some((x) => x.startsWith(w))) best = Math.max(best, 3);
    else if (name.includes(w)) best = Math.max(best, 2);
    else if (rest.some((x) => x.startsWith(w))) best = Math.max(best, 1);
  }
  return best;
}

export function searchTools(tools: ToolEntry[], query: string, limit = 8): ToolEntry[] {
  // One letter is not a query yet.
  const q = words(query)
    .filter((w) => w.length > 1 || /\d/.test(w))
    .map((w) => {
      const s = stem(w);
      return ALIASES[w] ?? ALIASES[s] ?? [s];
    });
  if (!q.length) return [];
  const scored: Array<[number, number, number, ToolEntry]> = [];
  tools.forEach((tool, i) => {
    const name = fold(tool.n);
    const nameWords = words(tool.n);
    const rest = words(`${tool.c} ${tool.d}`);
    let score = 0;
    let hits = 0;
    for (const alts of q) {
      const s = wordScore(alts, name, nameWords, rest);
      if (s) hits++;
      score += s;
    }
    if (!hits) return;
    if (q[0].some((w) => name.startsWith(w))) score += 2;
    scored.push([hits, score, i, tool]);
  });
  const all = scored.filter((x) => x[0] === q.length);
  const pool = all.length ? all : scored.filter((x) => q.length > 1 && x[0] === q.length - 1);
  return pool
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2])
    .slice(0, limit)
    .map((x) => x[3]);
}
