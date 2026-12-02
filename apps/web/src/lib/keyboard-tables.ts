import {
  EN_KEY_WORDS,
  KEY_CODES,
  KEY_COMBOS,
  type KeyCodeGroup,
  type KeyNameWords,
  type LayoutSize,
  RUSSIAN_KEYS,
  buildLayout,
  countedKeys,
  findKey,
  fitsRollover,
  formatHid,
  formatScanCode,
  keyCodeRow,
  keyName,
  layoutSizeRows,
  pressesPerSecond,
} from "@belun/tool-engines/system/keyboard-tester";

/**
 * Reference tables of the keyboard tester page, computed by the engine that drives the test:
 * a key code in the table is the one the read-out shows, a key count is the one the progress
 * bar reaches.
 */

/** Key names for the tables: the layout's own, with the sides and the numpad told apart. */
const FULL_ISO = buildLayout({ standard: "iso" });

/** Russian key names, for the RU page. */
export const RU_KEY_WORDS: KeyNameWords = {
  left: "Левый",
  right: "Правый",
  num: "Num",
  names: {
    Comma: "Запятая",
    Period: "Точка",
    Space: "Пробел",
    NumLock: "Num Lock",
    AudioVolumeMute: "Без звука",
    AudioVolumeDown: "Тише",
    AudioVolumeUp: "Громче",
    MediaTrackNext: "Следующий трек",
    MediaTrackPrevious: "Предыдущий трек",
    MediaStop: "Стоп",
    MediaPlayPause: "Воспроизведение и пауза",
    LaunchMail: "Почта",
    LaunchApp2: "Калькулятор",
    BrowserBack: "Браузер: назад",
    BrowserForward: "Браузер: вперёд",
    BrowserRefresh: "Браузер: обновить",
    BrowserSearch: "Браузер: поиск",
    BrowserFavorites: "Браузер: избранное",
    BrowserHome: "Браузер: домашняя страница",
  },
};

/** Names of the engine's key combinations, for the widget and the pages. */
export const COMBO_NAMES: Record<"en" | "ru", Record<string, string>> = {
  en: {
    strafe: "Strafe and jump",
    sprint: "Sprint and jump",
    reload: "Sprint, jump, reload",
    lean: "Move and lean",
    arrows: "Arrows and Space",
    arrowsz: "Arrows with Z, X",
    twoplayers: "Two players",
    rhythm4: "Rhythm game, 4 keys",
    rhythm7: "Rhythm game, 7 keys",
    six: "Six letters",
    block: "Nine-key block",
  },
  ru: {
    strafe: "Шаг вбок и прыжок",
    sprint: "Бег и прыжок",
    reload: "Бег, прыжок, перезарядка",
    lean: "Движение и наклон",
    arrows: "Стрелки и пробел",
    arrowsz: "Стрелки и Z, X",
    twoplayers: "Двое за клавиатурой",
    rhythm4: "Ритм-игра, 4 клавиши",
    rhythm7: "Ритм-игра, 7 клавиш",
    six: "Шесть букв",
    block: "Блок из девяти",
  },
};

function nameOf(code: string, words: KeyNameWords = EN_KEY_WORDS): string {
  const key = findKey(code, FULL_ISO);
  if (key) return keyName(key, words);
  if (words.names[code]) return words.names[code];
  return code.replace(/([a-z])([A-Z0-9])/g, "$1 $2");
}

export interface CodeTableRow {
  code: string;
  name: string;
  key: string;
  keyCode: string;
  hid: string;
  scan: string;
  /** The letter this key types in the Russian layout; "" when it types none */
  russian: string;
}

export interface CodeTableGroup {
  id: KeyCodeGroup;
  rows: CodeTableRow[];
}

const GROUP_ORDER: KeyCodeGroup[] = [
  "letters",
  "digits",
  "symbols",
  "control",
  "modifiers",
  "navigation",
  "function",
  "numpad",
  "media",
];

export function codeGroups(words: KeyNameWords = EN_KEY_WORDS): CodeTableGroup[] {
  return GROUP_ORDER.map((id) => ({
    id,
    rows: KEY_CODES.filter((r) => r.group === id).map((r) => ({
      code: r.code,
      name: nameOf(r.code, words),
      key: r.key === " " ? "space" : r.key,
      keyCode: r.keyCodeFirefox ? `${r.keyCode} (Firefox ${r.keyCodeFirefox})` : String(r.keyCode),
      hid: formatHid(r),
      scan: formatScanCode(r.scan),
      russian: (RUSSIAN_KEYS[r.code] ?? "").toUpperCase(),
    })),
  }));
}

export const CODE_GROUPS = codeGroups();

export const CODE_COUNT = KEY_CODES.length;

/** Codes of one key; the build fails when the copy names a key the table does not have. */
export function codesOf(code: string): CodeTableRow {
  for (const group of CODE_GROUPS) {
    const row = group.rows.find((r) => r.code === code);
    if (row) return row;
  }
  throw new Error(`keyboard-tables: no key ${code}`);
}

export interface ComboRow {
  id: string;
  keys: string;
  total: number;
  /** Keys that count against a rollover limit (Shift does not) */
  counted: number;
  fits2: boolean;
  fits3: boolean;
  fits6: boolean;
}

export function comboRows(words: KeyNameWords = EN_KEY_WORDS): ComboRow[] {
  return KEY_COMBOS.map((c) => ({
    id: c.id,
    keys: c.codes.map((code) => nameOf(code, words)).join(" + "),
    total: c.codes.length,
    counted: countedKeys(c.codes).length,
    fits2: fitsRollover(c.codes, 2),
    fits3: fitsRollover(c.codes, 3),
    fits6: fitsRollover(c.codes),
  }));
}

export const COMBO_ROWS = comboRows();

export interface SizeRow {
  size: LayoutSize;
  ansi: number;
  iso: number;
  mac: number;
  /** Missing keys of the full layout by group, e.g. [["numpad", 17], …] */
  lacks: [KeyCodeGroup, number][];
}

export const SIZE_ROWS: SizeRow[] = layoutSizeRows().map((r) => {
  const counts = new Map<KeyCodeGroup, number>();
  for (const code of r.lacks) {
    const group = keyCodeRow(code)?.group;
    if (!group) throw new Error(`keyboard-tables: no group for ${code}`);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return {
    size: r.size,
    ansi: r.ansi,
    iso: r.iso,
    mac: r.mac,
    lacks: [...counts].sort((a, b) => b[1] - a[1]),
  };
});

export function sizeRow(size: LayoutSize): SizeRow {
  const row = SIZE_ROWS.find((r) => r.size === size);
  if (!row) throw new Error(`keyboard-tables: no layout ${size}`);
  return row;
}

/** Hold times of the chatter table: a quick tap, an ordinary press, a slow one. */
export const HOLD_TIMES = [50, 70, 100] as const;

export interface ThresholdRow {
  ms: number;
  rates: { hold: number; perSecond: number }[];
}

export const THRESHOLD_ROWS: ThresholdRow[] = [30, 50, 80].map((ms) => ({
  ms,
  rates: HOLD_TIMES.map((hold) => ({ hold, perSecond: pressesPerSecond(ms, hold) })),
}));
