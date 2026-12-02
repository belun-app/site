import {
  DEFAULT_OPTIONS,
  FILLER_CODE_POINTS,
  INDENT_MODES,
  type IndentMode,
  PRESETS_EN,
  type PresetNameEn,
  UNICODE_CODE_POINTS,
  type WhitespaceFindings,
  cleanWhitespace,
  findWhitespace,
  removeWhitespace,
} from "@belun/tool-engines/text/whitespace-remover";
import { actionOf, assertListed, ch, codeRange, exampleOf, range, same } from "./whitespace-core";

/**
 * Reference data of the English whitespace page. Every "after", every action and every count is
 * produced by the engine at build time, so a table cannot promise what the tool does not do.
 */

const NBSP = ch(0xa0);
const NNBSP = ch(0x202f);
const ZWSP = ch(0x200b);

export interface ModeRowEn {
  preset: PresetNameEn;
  label: string;
  /** When to choose it. */
  task: string;
  before: string;
  after: string;
}

const mode = (preset: PresetNameEn, label: string, task: string, before: string): ModeRowEn => ({
  preset,
  label,
  task,
  before,
  after: exampleOf(preset, before, PRESETS_EN[preset]),
});

/** The ten modes, in the order of the buttons. */
export const MODES_EN: ModeRowEn[] = [
  mode(
    "extra",
    "Extra spaces",
    "Double spaces, tabs and padding. One space stays between words, lines stay",
    `  Invoice   No.${NBSP} 2026\tpaid `,
  ),
  mode(
    "all",
    "All spaces",
    "Card numbers, phones, codes in a column. Lines stay",
    "4111 1111 1111 1111\n+1 (212) 555 0100",
  ),
  mode(
    "everything",
    "All whitespace",
    "Base64, keys and hashes that have to be one unbroken string",
    "MIIB IjAN\nBgkq hkiG",
  ),
  mode(
    "line",
    "One line",
    "An address or a list that has to fit one field",
    "5 Main St\n  Springfield\n\nIL 62701",
  ),
  mode(
    "blank",
    "Blank lines",
    "Empty space between lines. Nothing inside the lines changes",
    "Milk\n\n  Eggs\n\n\nBread",
  ),
  mode(
    "pdf",
    "PDF text",
    "Sentences and words broken into lines. Paragraphs stay apart",
    "The contract takes  ef-\nfect on the day of signing.\n\nTerm: one year.",
  ),
  mode(
    "sheet",
    "Spreadsheet",
    "Cells copied from Excel or Sheets. Columns and empty rows stay put",
    " Anna  Lee \t42 \nBo Chen \t 17",
  ),
  mode(
    "numbers",
    "Numbers",
    "Amounts Excel reads as text. Only groups of three digits close up",
    `1 250 000.50 and 48${NBSP}300, tel. 1 212 555 0100`,
  ),
  mode(
    "spaced",
    "Spaced letters",
    "Headings spaced out letter by letter in a PDF or a scan",
    "C H A P T E R   O N E",
  ),
  mode(
    "code",
    "Code",
    "Trailing spaces and invisible characters. Indentation stays",
    `if x:  \n    y =${NBSP}1\t`,
  ),
];

/** The rows that answer the query before any scrolling. */
export const LEAD_MODES_EN: ModeRowEn[] = [
  mode("extra", "Extra spaces", "", "Hello   big  world"),
  mode("all", "All spaces", "", "4111 1111 1111 1111"),
  mode("line", "One line", "", "Hello\nworld"),
  mode("numbers", "Numbers", "", "1 250 000.50"),
];

interface CharSource {
  cps: number[];
  name: string;
  source: string;
  note?: string;
}

const CHAR_SOURCES: CharSource[] = [
  {
    cps: [0x00a0],
    name: "No-break space",
    source: "Word, &nbsp; on web pages, PDF text",
  },
  { cps: [0x202f], name: "Narrow no-break space", source: "Amounts, dates, French text" },
  {
    cps: range(0x2000, 0x200a),
    name: "En, em, thin, hair and other fixed-width spaces",
    source: "InDesign, LaTeX, PDF typesetting",
  },
  { cps: [0x205f], name: "Medium mathematical space", source: "Formula editors, MathML" },
  { cps: [0x3000], name: "Ideographic (full-width) space", source: "Japanese and Chinese text" },
  { cps: [0x1680], name: "Ogham space mark", source: "Old Irish script" },
  {
    cps: [0x180e],
    name: "Mongolian vowel separator",
    source: "Old texts; not a space since Unicode 6.3",
  },
  { cps: [0x200b], name: "Zero-width space", source: "CMS exports, line-break hints in HTML" },
  {
    cps: [0x200c],
    name: "Zero-width non-joiner",
    source: "Persian and Hindi text",
    note: "kept inside a Persian or Hindi word",
  },
  {
    cps: [0x200d],
    name: "Zero-width joiner",
    source: "Multi-part emoji",
    note: "kept between two emoji",
  },
  { cps: [0x2060], name: "Word joiner", source: "Hand-written HTML" },
  {
    cps: [0xfeff],
    name: "Byte-order mark",
    source: "The start of a UTF-8 file, joined files",
  },
];

const ACTIONS = { space: "becomes a plain space", delete: "deleted" };

export interface CharRowEn {
  code: string;
  /** The code point in decimal: Word's ^u and Excel's UNICHAR take it. */
  decimal: string;
  name: string;
  source: string;
  /** Whether \s matches it in JavaScript. */
  js: boolean;
  /** Whether \s matches it in Python 3: the Unicode space separators, checked in Python 3. */
  python: boolean;
  action: string;
}

const inJs = (cp: number): boolean => /\s/.test(ch(cp));
const inPython = (cp: number): boolean => /\p{Zs}/u.test(ch(cp));

/** Every code point of the Unicode rule, exactly once. */
export const CHARACTERS_EN: CharRowEn[] = CHAR_SOURCES.map(({ cps, name, source, note }) => {
  const action =
    ACTIONS[
      same(
        cps.map((cp) => actionOf(cp, "normalizeUnicode")),
        name,
      )
    ];
  return {
    code: codeRange(cps),
    decimal: cps.length > 1 ? `${cps[0]}–${cps[cps.length - 1]}` : String(cps[0]),
    name,
    source,
    js: same(cps.map(inJs), name),
    python: same(cps.map(inPython), name),
    action: note ? `${action}; ${note}` : action,
  };
});

assertListed(
  CHAR_SOURCES.flatMap((c) => c.cps),
  "normalizeUnicode",
);

const FILLER_SOURCES: CharSource[] = [
  { cps: [0x00ad], name: "Soft hyphen", source: "Web pages and e-books, at syllable breaks" },
  {
    cps: [0x200e, 0x200f],
    name: "Left-to-right and right-to-left marks",
    source: "Certificate thumbprints copied from Windows, mixed-direction text",
  },
  {
    cps: range(0x202a, 0x202e),
    name: "Direction embeddings and overrides",
    source: "File paths and phone numbers copied from Windows, fake file names",
  },
  {
    cps: range(0x2066, 0x2069),
    name: "Direction isolates",
    source: "Names and quotes inside right-to-left text",
  },
  { cps: [0x061c], name: "Arabic letter mark", source: "Arabic text" },
  { cps: range(0x2061, 0x2064), name: "Invisible math operators", source: "Formula editors" },
  { cps: [0x2800], name: "Braille blank", source: "“Invisible character” sites, blank nicknames" },
  { cps: [0x3164], name: "Hangul filler", source: "Blank nicknames and messages" },
  { cps: [0xffa0], name: "Half-width Hangul filler", source: "Blank nicknames and messages" },
];

export const FILLERS_EN = FILLER_SOURCES.map(({ cps, name, source }) => ({
  code: codeRange(cps),
  decimal: cps.length > 1 ? `${cps[0]}–${cps[cps.length - 1]}` : String(cps[0]),
  name,
  source,
  action:
    ACTIONS[
      same(
        cps.map((cp) => actionOf(cp, "removeFillers")),
        name,
      )
    ],
}));

assertListed(
  FILLER_SOURCES.flatMap((c) => c.cps),
  "removeFillers",
);

export const CHARACTER_COUNT_EN = UNICODE_CODE_POINTS.length;
export const FILLER_COUNT_EN = FILLER_CODE_POINTS.length;
/** Code points of the table that a JavaScript \s does not match. */
export const MISSED_BY_JS = UNICODE_CODE_POINTS.filter((cp) => !inJs(cp)).length;
export const MISSED_BY_PYTHON = UNICODE_CODE_POINTS.filter((cp) => !inPython(cp)).length;

/** Kept as text: what is printed on the page is what is checked below. */
const JS_DELETE = String.raw`[\u200b-\u200d\u2060\ufeff]`;
const JS_SPACE = String.raw`[\s\u180e]+`;

{
  const dirty = UNICODE_CODE_POINTS.map((cp) => `x${ch(cp)}y`).join("|");
  const byRegex = dirty
    .replace(new RegExp(JS_DELETE, "g"), "")
    .replace(new RegExp(JS_SPACE, "g"), " ")
    .trim();
  if (byRegex !== cleanWhitespace(dirty, DEFAULT_OPTIONS))
    throw new Error("whitespace-tables: the printed regex does not do what the tool does");
}

/** The printed regex is the one that was just checked against the engine. */
export const JS_ONE_LINER = `s.replace(/${JS_DELETE}/g, "").replace(/${JS_SPACE}/g, " ").trim()`;

export interface RecipeEn {
  where: string;
  code: string[];
  /** How many of the 22 code points it handles, where that can be said exactly. */
  handles: number | null;
  watch: string;
}

const countOf = (test: (cp: number) => boolean): number => UNICODE_CODE_POINTS.filter(test).length;

/** The same job where the data lives. */
export const RECIPES_EN: RecipeEn[] = [
  {
    where: "Excel, extra spaces",
    code: ["=TRIM(A1)"],
    handles: 0,
    watch: "Only character 32, the ordinary space",
  },
  {
    where: "Excel, with no-break spaces",
    code: ['=TRIM(SUBSTITUTE(CLEAN(A1),CHAR(160)," "))'],
    handles: countOf((cp) => cp === 0xa0),
    watch: "CLEAN also deletes line breaks inside the cell",
  },
  {
    where: "Excel, all spaces",
    code: ['=SUBSTITUTE(SUBSTITUTE(A1," ",""),CHAR(160),"")'],
    handles: countOf((cp) => cp === 0xa0),
    watch: "The result is text; wrap it in VALUE() if it is a number",
  },
  {
    where: "Google Sheets",
    code: [String.raw`=TRIM(REGEXREPLACE(A1,"[\s\x{00A0}]+"," "))`],
    handles: countOf((cp) => cp === 0xa0),
    watch: String.raw`\s alone is ASCII only in RE2, the regex engine of Sheets`,
  },
  {
    where: "Word, double spaces",
    code: ["Ctrl+H → More → Use wildcards", "Find: ( ){2,}   Replace with: \\1"],
    handles: null,
    watch: "Finds ordinary spaces only; ^s (wildcards off) finds a no-break space",
  },
  {
    where: "JavaScript",
    code: [String.raw`s.replace(/[^\S\n]+/g, " ")`, String.raw`s.replace(/\s+/g, "")`],
    handles: countOf(inJs),
    watch: "U+200B, U+200C, U+200D, U+2060 and U+180E stay",
  },
  {
    where: "Python",
    code: ['" ".join(s.split())', String.raw`re.sub(r"\s+", "", s)`],
    handles: countOf(inPython),
    watch: "The JavaScript five stay, and so does U+FEFF",
  },
  {
    where: "Shell",
    code: [String.raw`sed -E 's/[[:space:]]+/ /g; s/^ +| +$//g'`, "awk '{$1=$1};1'"],
    handles: null,
    watch: "Depends on the locale; in the C locale it is ASCII only",
  },
  {
    where: "VS Code",
    code: ["Trim Trailing Whitespace (command palette)", String.raw`Find with regex on: [ \t]{2,}`],
    handles: null,
    watch: "Zero-width characters need their own search, for example \\u200b",
  },
];

const ACME = `Acme${NBSP}Ltd`;
const ACME_ZW = `Acme${ZWSP} Ltd`;
const AMOUNT = `1${NNBSP}240`;
const clean = (text: string): string => cleanWhitespace(text, DEFAULT_OPTIONS);

export interface SymptomRow {
  symptom: string;
  expression: string;
  before: string;
  after: string;
}

/** Computed, not described: the dirty string on the left, the cleaned one on the right. */
export const SYMPTOMS: SymptomRow[] = [
  {
    symptom: "VLOOKUP and filters do not find a value that is there",
    expression: '"Acme⍽Ltd" === "Acme Ltd"',
    before: String(ACME === "Acme Ltd"),
    after: String(clean(ACME) === "Acme Ltd"),
  },
  {
    symptom: "A field is over its limit by one or two characters",
    expression: '"Acme⟨U+200B⟩ Ltd".length',
    before: String(ACME_ZW.length),
    after: String(clean(ACME_ZW).length),
  },
  {
    symptom: "%C2%A0 in the middle of a link",
    expression: 'encodeURIComponent("Acme⍽Ltd")',
    before: encodeURIComponent(ACME),
    after: encodeURIComponent(clean(ACME)),
  },
  {
    symptom: "Splitting on a space gives one word instead of two",
    expression: '"Acme⍽Ltd".split(" ").length',
    before: String(ACME.split(" ").length),
    after: String(clean(ACME).split(" ").length),
  },
  {
    symptom: "An amount is text and does not add up (Numbers mode)",
    expression: 'Number("1⟨U+202F⟩240")',
    before: String(Number(AMOUNT)),
    after: String(Number(cleanWhitespace(AMOUNT, PRESETS_EN.numbers))),
  },
];

export interface RuleEn {
  key: keyof typeof DEFAULT_OPTIONS;
  label: string;
}

export const RULES_EN: RuleEn[] = [
  { key: "collapseSpaces", label: "Collapse repeated spaces" },
  { key: "trimLines", label: "Trim each line" },
  { key: "collapseBlankLines", label: "Merge repeated blank lines" },
  { key: "removeEmptyLines", label: "Remove empty lines" },
  { key: "normalizeUnicode", label: "Replace non-breaking and invisible spaces" },
  { key: "removeFillers", label: "Delete soft hyphens, direction marks, blank fillers" },
  { key: "fixPunctuation", label: "Remove spaces before punctuation" },
  { key: "joinLines", label: "Join lines into paragraphs" },
  { key: "joinHyphens", label: "Join words hyphenated at a line end" },
  { key: "singleLine", label: "Put everything on one line" },
  { key: "keepTabs", label: "Keep tabs between spreadsheet cells" },
  { key: "tabsToSpaces", label: "Convert tabs to spaces" },
  { key: "trimStarts", label: "Trim line starts only" },
  { key: "trimEnds", label: "Trim line ends only" },
  { key: "joinNumbers", label: "Remove spaces inside numbers" },
  { key: "joinLetters", label: "Remove spaces between letters" },
  { key: "removeSpaces", label: "Remove all spaces, keep the lines" },
  { key: "removeAllWhitespace", label: "Remove all whitespace and line breaks" },
];

if (RULES_EN.length !== Object.keys(DEFAULT_OPTIONS).length - 2)
  // The two rules of Russian typography are not offered here.
  throw new Error("whitespace-tables: a rule has no checkbox on the English page");

const INDENT_LABELS: Record<IndentMode, string> = {
  s2: "Tabs to 2 spaces",
  s4: "Tabs to 4 spaces",
  s8: "Tabs to 8 spaces",
  t2: "2 spaces to a tab",
  t4: "4 spaces to a tab",
  t8: "8 spaces to a tab",
};
export const INDENTS_EN = INDENT_MODES.map((value) => ({ value, label: INDENT_LABELS[value] }));

/** Labels of the report, shared by the widget and the worked example. */
export const FINDING_LABELS_EN: { key: keyof WhitespaceFindings | "fillers"; label: string }[] = [
  { key: "doubleSpaces", label: "double and longer spaces" },
  { key: "edgeLines", label: "lines with padding" },
  { key: "tabs", label: "tabs" },
  { key: "nonBreaking", label: "non-breaking spaces" },
  { key: "otherSpaces", label: "other Unicode spaces" },
  { key: "zeroWidth", label: "zero-width characters" },
  { key: "fillers", label: "soft hyphens, direction marks, fillers" },
  { key: "aroundPunctuation", label: "spaces before punctuation" },
  { key: "extraBlankLines", label: "extra blank lines" },
];

const SAMPLE = [
  `Invoice  No.${NBSP} 2026`,
  `   Client: Acme${ZWSP} Ltd.`,
  "",
  "",
  "",
  `Total:\t${ch(0x2009)}1${NBSP}240.00${NNBSP}€ , VAT incl.`,
].join("\n");

const sampleResult = removeWhitespace(SAMPLE, PRESETS_EN.extra);
if (sampleResult.before.words !== sampleResult.after.words)
  throw new Error("whitespace-tables: the example loses a word");
const sampleFound = findWhitespace(SAMPLE);
const sampleLeft = findWhitespace(sampleResult.text);

/** Lines copied from a PDF invoice, run through the default mode. */
export const EXAMPLE_EN = {
  before: SAMPLE,
  after: sampleResult.text,
  stats: sampleResult,
  found: FINDING_LABELS_EN.flatMap(({ key, label }) =>
    key === "fillers" || sampleFound[key] === 0
      ? []
      : [{ label, count: sampleFound[key], left: sampleLeft[key] }],
  ),
};
