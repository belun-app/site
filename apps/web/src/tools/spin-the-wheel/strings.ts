/** Texts of the wheel, written by components/SpinWheelTool.astro as JSON in the page. */
export interface Strings {
  winner: string;
  out: string;
  last: string;
  place: string;
  skip: string;
  needTwo: string;
  empty: string;
  oneLeft: string;
  truncated: string;
  scaled: string;
  crowded: string;
  rest: string;
  duplicates: string;
  zero: string;
  longLink: string;
  oneIn: string;
  dropsNow: string;
  wins: string;
  more: string;
  rangeNotInteger: string;
  rangeEmpty: string;
  rangeTooMany: string;
  fileTooBig: string;
  saved: string;
  noStorage: string;
  remove: string;
  untitled: string;
  spins: string;
  games: string;
  colOption: string;
  colExpected: string;
  colActual: string;
  colRange: string;
  inside: string;
  outside: string;
  verdict: string;
  csvHeader: [string, string, string, string];
  kindWin: string;
  kindOut: string;
  kindLast: string;
  soundOn: string;
  soundOff: string;
  exitFull: string;
  enterFull: string;
  weightOf: string;
}

/** Put a value in place of `{n}`. */
export function fill(template: string, n: string): string {
  return template.replace("{n}", () => n);
}
