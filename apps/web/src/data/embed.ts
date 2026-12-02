/**
 * Tools that can be embedded on other sites as an `<iframe>` widget
 * (/embed/{category}/{slug}/ and /ru/embed/{category}/{slug}/).
 *
 * One entry opts a tool in: the embed route, the "Embed" button on the tool
 * page, the /widgets/ hub and the policy test all read this list.
 *
 * A tool fits when it is self-contained and useful on someone else's page:
 * no file upload or download, no network or API call, no camera or microphone
 * (a permission prompt inside a third-party page is a privacy problem), and no
 * finance calculators (their pages carry a partner block, and a finance widget
 * handed out in exchange for a link is what Google's spam policies call a link scheme).
 *
 * Excluded on purpose: qr-code-generator (its result is a PNG/SVG download),
 * loan-calculator and mortgage-calculator (finance, see above).
 */

/** iframe `allow` features a widget may need. Only the ones a tool uses are granted. */
export type EmbedPermission = "fullscreen" | "clipboard-write" | "screen-wake-lock";

export interface EmbedTool {
  category: string;
  slug: string;
  /**
   * Default iframe height in px for the snippet: the widget's own height at 640 px
   * wide (EN and RU, the larger), so a fixed-height embed shows it without a
   * scrollbar. Results that appear later make some tools taller; the auto-height
   * option covers that.
   */
  height: number;
  /** Browser features the tool uses; it degrades gracefully when the host does not grant them. */
  allow?: EmbedPermission[];
  /** Title of the embed dialog where "Embed the {name} on your site" does not read well. */
  title?: Partial<Record<"en" | "ru", string>>;
}

export const embedTools: readonly EmbedTool[] = [
  {
    category: "utility",
    slug: "stopwatch-timer",
    height: 400,
    allow: ["fullscreen", "screen-wake-lock"],
  },
  {
    category: "utility",
    slug: "pomodoro-timer",
    height: 700,
    allow: ["fullscreen", "screen-wake-lock"],
  },
  {
    category: "utility",
    slug: "chess-clock",
    height: 630,
    allow: ["fullscreen", "screen-wake-lock", "clipboard-write"],
  },
  { category: "media", slug: "online-metronome", height: 1300 },
  { category: "utility", slug: "dice-roller", height: 490 },
  { category: "utility", slug: "coin-flip", height: 460 },
  {
    category: "utility",
    slug: "spin-the-wheel",
    height: 1570,
    allow: ["clipboard-write", "fullscreen"],
    title: { en: "Embed this wheel on your site" },
  },
  { category: "utility", slug: "random-name-picker", height: 560, allow: ["clipboard-write"] },
  { category: "utility", slug: "random-number-generator", height: 440, allow: ["clipboard-write"] },
  { category: "text", slug: "word-counter", height: 1800, allow: ["clipboard-write"] },
  { category: "text", slug: "character-counter", height: 1000 },
  { category: "math", slug: "percentage-calculator", height: 620 },
  { category: "math", slug: "tip-calculator", height: 350 },
  { category: "math", slug: "bmi-calculator", height: 480 },
  { category: "math", slug: "age-calculator", height: 560 },
  { category: "math", slug: "grade-calculator", height: 1200 },
  { category: "math", slug: "gpa-calculator", height: 1200 },
  { category: "math", slug: "days-between-dates-calculator", height: 1300 },
  { category: "convert", slug: "unit-converter", height: 510 },
  { category: "convert", slug: "morse-code-translator", height: 680, allow: ["clipboard-write"] },
  { category: "utility", slug: "typing-speed-test", height: 460, allow: ["clipboard-write"] },
  { category: "utility", slug: "click-speed-test", height: 500 },
  { category: "dev", slug: "color-contrast-checker", height: 670 },
  { category: "utility", slug: "timezone-converter", height: 640 },
];

export function embedTool(category: string, slug: string): EmbedTool | undefined {
  return embedTools.find((t) => t.category === category && t.slug === slug);
}
