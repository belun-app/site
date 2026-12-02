/**
 * Reference data for the UTM campaign URL builder pages.
 *
 * Technical values (parameter names, utm_medium strings, ValueTrack placeholders) are
 * language-neutral and must stay byte-exact — GA4 matches them literally. Prose is keyed
 * by language so the EN and RU pages can share one source of truth.
 *
 * Sources:
 *  - GA4 campaign parameters: https://support.google.com/analytics/answer/10917952
 *  - GA4 default channel group rules: https://support.google.com/analytics/answer/9756891
 *  - GA4 Data API dimensions: https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema
 *  - Yandex Metrica tags: https://yandex.ru/support/metrica/ru/general/source-tags
 *  - Google Ads ValueTrack: https://support.google.com/google-ads/answer/6305348
 *  - Yandex Direct dynamic parameters: https://yandex.ru/support/direct/statistics/url-tags.html
 */

import {
  GA4_PAID_REGEX,
  GA4_RULES,
  GA4_SHOP_CAMPAIGN_REGEX,
  GA4_SOURCE_COUNT,
  type Ga4MediumVerdict,
  type UtmIssueCode,
  type UtmPreset,
  checkTaggedLink,
  ga4Channel,
  ga4ChannelForMedium,
  utmPresetsFor,
  utmQuery,
} from "@belun/tool-engines/seo/utm-campaign-url-builder";

type Bi = { en: string; ru: string };

export type Need = "required" | "recommended" | "optional";

export interface UtmParam {
  name: string;
  need: Need;
  holds: Bi;
  example: string;
}

/**
 * All nine campaign parameters GA4 reads. Most builders only expose five; `utm_id` and
 * `utm_source_platform` are "strongly recommended" by Google; the last two are
 * dimensions of the Data API, and Google's help says the reports do not show them.
 */
export const UTM_PARAMS: UtmParam[] = [
  {
    name: "utm_id",
    need: "recommended",
    holds: {
      en: "Campaign ID. Use the same ID you upload with your campaign cost data so GA4 can join the two.",
      ru: "Идентификатор кампании. Указывайте тот же ID, что и при загрузке расходов, — GA4 сопоставит их.",
    },
    example: "spring_2026_01",
  },
  {
    name: "utm_source",
    need: "required",
    holds: {
      en: "Where the link physically lives — the referrer.",
      ru: "Площадка, на которой стоит ссылка, — источник перехода.",
    },
    example: "google",
  },
  {
    name: "utm_medium",
    need: "required",
    holds: {
      en: "The channel type. Together with utm_source it decides your GA4 channel group.",
      ru: "Тип канала. Вместе с utm_source определяет группу каналов в GA4.",
    },
    example: "cpc",
  },
  {
    name: "utm_campaign",
    need: "required",
    holds: {
      en: "Your own name for the campaign, promo, or slogan.",
      ru: "Ваше название кампании, акции или слогана.",
    },
    example: "spring_sale",
  },
  {
    name: "utm_term",
    need: "optional",
    holds: {
      en: "The paid keyword. Ad platforms can fill this in automatically.",
      ru: "Платное ключевое слово. Рекламные системы умеют подставлять его сами.",
    },
    example: "running shoes",
  },
  {
    name: "utm_content",
    need: "optional",
    holds: {
      en: "Which creative or which link was clicked — use it to tell two links in one email apart.",
      ru: "Какой креатив или какая именно ссылка — чтобы различить две ссылки в одном письме.",
    },
    example: "toplink",
  },
  {
    name: "utm_source_platform",
    need: "recommended",
    holds: {
      en: "The platform that routed the traffic, for example Search Ads 360.",
      ru: "Платформа, через которую шёл трафик, например Search Ads 360.",
    },
    example: "Search Ads 360",
  },
  {
    name: "utm_creative_format",
    need: "optional",
    holds: {
      en: "Creative type. The Manual creative format dimension of the GA4 Data API; not in the default reports.",
      ru: "Тип креатива. Параметр Manual creative format в Data API; в стандартных отчётах GA4 его нет.",
    },
    example: "native",
  },
  {
    name: "utm_marketing_tactic",
    need: "optional",
    holds: {
      en: "Targeting criteria. The Manual marketing tactic dimension of the GA4 Data API; not in the default reports.",
      ru: "Критерий таргетинга. Параметр Manual marketing tactic в Data API; в стандартных отчётах GA4 его нет.",
    },
    example: "remarketing",
  },
];

/** The regex GA4 applies to utm_medium to decide whether a visit is paid (from the engine). */
export { GA4_PAID_REGEX, GA4_RULES, GA4_SHOP_CAMPAIGN_REGEX, GA4_SOURCE_COUNT };

export interface MediumRow {
  medium: string;
  channel: Bi;
  note: Bi;
  /**
   * For a paid medium the channel depends on utm_source: example sources with the channel
   * each one gives, checked against the engine at build time.
   */
  bySource?: Array<[string, string]>;
}

const PAID_BY_SOURCE: Bi = {
  en: "Paid Search, Paid Social or Paid Other",
  ru: "Paid Search, Paid Social или Paid Other",
};

/**
 * utm_medium → GA4 default channel group. Ordered by how often the value is actually used.
 * A medium that matches no rule leaves the visit in Unassigned, which is the single most
 * common tagging mistake.
 */
export const MEDIUM_CHANNELS: MediumRow[] = [
  {
    medium: "cpc",
    channel: PAID_BY_SOURCE,
    note: {
      en: "Paid via .*cp.*; utm_source picks the channel: google, bing or yandex → Paid Search, facebook or vk.com → Paid Social, youtube → Paid Video, any other source → Paid Other.",
      ru: "Платный через .*cp.*; канал выбирает utm_source: yandex, google или bing → Paid Search, vk.com или facebook → Paid Social, youtube → Paid Video, любой другой источник → Paid Other.",
    },
    bySource: [
      ["google", "Paid Search"],
      ["yandex", "Paid Search"],
      ["bing", "Paid Search"],
      ["facebook", "Paid Social"],
      ["vk.com", "Paid Social"],
      ["vk", "Paid Other"],
      ["youtube", "Paid Video"],
    ],
  },
  {
    medium: "ppc",
    channel: PAID_BY_SOURCE,
    note: {
      en: "Literal match in the paid regex. The source decides the channel, as for cpc.",
      ru: "Прямое совпадение в платном шаблоне. Канал так же, как у cpc, зависит от источника.",
    },
    bySource: [
      ["google", "Paid Search"],
      ["vk.com", "Paid Social"],
    ],
  },
  {
    medium: "paid_social",
    channel: { en: "Paid Social (social source)", ru: "Paid Social (источник — соцсеть)" },
    note: {
      en: "Matches paid.*, so the name does not decide anything: the source must be on Google's list of social sites (facebook, instagram, vk.com), otherwise Paid Other.",
      ru: "Подходит под paid.*, поэтому само название ничего не решает: источник должен быть в списке соцсетей Google (vk.com, facebook, instagram), иначе Paid Other.",
    },
    bySource: [
      ["facebook", "Paid Social"],
      ["instagram", "Paid Social"],
      ["vk.com", "Paid Social"],
      ["odnoklassniki.ru", "Paid Social"],
      ["ok", "Paid Other"],
    ],
  },
  {
    medium: "social",
    channel: { en: "Organic Social", ru: "Organic Social" },
    note: {
      en: "social, social-media, social-network, sm and the spaced variants all work.",
      ru: "Работают social, social-media, social-network, sm и варианты с пробелом.",
    },
  },
  {
    medium: "email",
    channel: { en: "Email", ru: "Email" },
    note: {
      en: "e-mail, e_mail and e mail are accepted too, and the rule fires on source as well as medium.",
      ru: "Также принимаются e-mail, e_mail и e mail; правило срабатывает и по источнику.",
    },
  },
  {
    medium: "display",
    channel: { en: "Display", ru: "Display" },
    note: {
      en: "banner, expandable, interstitial and cpm land in the same channel (cpm from a search engine counts as Paid Search).",
      ru: "banner, expandable, interstitial и cpm попадают в тот же канал (cpm с источником-поисковиком считается Paid Search).",
    },
  },
  {
    medium: "banner",
    channel: { en: "Display", ru: "Display" },
    note: {
      en: "Exact-value match, not a pattern.",
      ru: "Совпадение по точному значению, не по шаблону.",
    },
  },
  {
    medium: "affiliate",
    channel: { en: "Affiliates", ru: "Affiliates" },
    note: {
      en: "Must be singular. affiliates in the plural matches nothing.",
      ru: "Только в единственном числе: affiliates во множественном не совпадает ни с чем.",
    },
  },
  {
    medium: "referral",
    channel: { en: "Referral", ru: "Referral" },
    note: {
      en: "app and link go to the same channel.",
      ru: "app и link ведут в тот же канал.",
    },
  },
  {
    medium: "organic",
    channel: { en: "Organic Search", ru: "Organic Search" },
    note: {
      en: "Do not set this by hand — you will overwrite real organic attribution.",
      ru: "Не ставьте вручную — перезапишете настоящую органику.",
    },
  },
  {
    medium: "audio",
    channel: { en: "Audio", ru: "Audio" },
    note: {
      en: "Exact value only. Use it for podcast reads.",
      ru: "Только точное значение. Подходит для подкастов.",
    },
  },
  {
    medium: "sms",
    channel: { en: "SMS", ru: "SMS" },
    note: {
      en: "Fires on source or medium.",
      ru: "Срабатывает по источнику или по каналу.",
    },
  },
  {
    medium: "push",
    channel: { en: "Mobile Push Notifications", ru: "Mobile Push Notifications" },
    note: {
      en: "Any medium ending in push, or containing mobile or notification.",
      ru: "Любой канал, оканчивающийся на push либо содержащий mobile или notification.",
    },
  },
];

/** Plausible-looking medium values that GA4 cannot classify — the visit lands in Unassigned. */
export const UNASSIGNED_MEDIUMS = [
  "qr",
  "qrcode",
  "affiliates",
  "newsletter",
  "blog",
  "post",
  "telegram",
  "banner_ad",
];

/**
 * The medium table and the live hint in the form must agree: every row is checked against
 * the engine at build time, so a wrong row fails the build instead of misleading a reader.
 */
for (const row of MEDIUM_CHANNELS) {
  const v = ga4ChannelForMedium(row.medium);
  if (row.bySource) {
    if (v.kind !== "paid")
      throw new Error(`utm-tables: medium ${row.medium} → ${JSON.stringify(v)}, table says paid`);
    for (const [source, channel] of row.bySource) {
      const s = ga4Channel(source, row.medium);
      if (s.kind !== "channel" || s.channel !== channel)
        throw new Error(
          `utm-tables: ${source} + ${row.medium} → ${JSON.stringify(s)}, table says ${channel}`,
        );
    }
  } else if (v.kind !== "channel" || v.channel !== row.channel.en)
    throw new Error(
      `utm-tables: medium ${row.medium} → ${JSON.stringify(v)}, table says ${row.channel.en}`,
    );
}
for (const medium of UNASSIGNED_MEDIUMS) {
  if (ga4ChannelForMedium(medium).kind !== "unassigned")
    throw new Error(`utm-tables: ${medium} is listed as Unassigned but the engine classifies it`);
}

export interface Recipe {
  where: Bi;
  source: string;
  medium: string;
  channel: string;
}

/** Copy-ready source/medium pairs for the places links actually get published. */
export const RECIPES: Recipe[] = [
  {
    where: { en: "Google Ads search ad", ru: "Поисковое объявление Google Ads" },
    source: "google",
    medium: "cpc",
    channel: "Paid Search",
  },
  {
    where: { en: "Microsoft/Bing Ads", ru: "Microsoft/Bing Ads" },
    source: "bing",
    medium: "cpc",
    channel: "Paid Search",
  },
  {
    where: { en: "Facebook paid ad", ru: "Платная реклама в Facebook" },
    source: "facebook",
    medium: "paid_social",
    channel: "Paid Social",
  },
  {
    where: { en: "Organic Instagram post", ru: "Обычный пост в Instagram" },
    source: "instagram",
    medium: "social",
    channel: "Organic Social",
  },
  {
    where: { en: "Link in Instagram bio", ru: "Ссылка в описании профиля Instagram" },
    source: "instagram",
    medium: "social",
    channel: "Organic Social",
  },
  {
    where: { en: "LinkedIn company post", ru: "Пост на странице компании в LinkedIn" },
    source: "linkedin",
    medium: "social",
    channel: "Organic Social",
  },
  {
    where: { en: "YouTube video description", ru: "Описание под видео на YouTube" },
    source: "youtube",
    medium: "video",
    channel: "Organic Video",
  },
  {
    where: { en: "Email newsletter", ru: "Рассылка по email" },
    source: "newsletter",
    medium: "email",
    channel: "Email",
  },
  {
    where: { en: "Transactional email", ru: "Транзакционное письмо" },
    source: "app",
    medium: "email",
    channel: "Email",
  },
  {
    where: { en: "Display/banner buy", ru: "Баннерная закупка" },
    source: "adsense",
    medium: "display",
    channel: "Display",
  },
  {
    where: { en: "Affiliate partner link", ru: "Ссылка партнёра" },
    source: "partner_name",
    medium: "affiliate",
    channel: "Affiliates",
  },
  {
    where: { en: "Printed QR code", ru: "Печатный QR-код" },
    source: "flyer",
    medium: "referral",
    channel: "Referral",
  },
  {
    where: { en: "SMS blast", ru: "SMS-рассылка" },
    source: "sms",
    medium: "sms",
    channel: "SMS",
  },
  {
    where: { en: "Mobile push notification", ru: "Push-уведомление" },
    source: "app",
    medium: "push",
    channel: "Mobile Push Notifications",
  },
  {
    where: { en: "Guest post on a blog", ru: "Гостевой пост в блоге" },
    source: "site_name",
    medium: "referral",
    channel: "Referral",
  },
  {
    where: { en: "Podcast read", ru: "Реклама в подкасте" },
    source: "show_name",
    medium: "audio",
    channel: "Audio",
  },
];

/** Every recipe must land where its row says, judged on source and medium together. */
for (const r of RECIPES) {
  const v = ga4Channel(r.source, r.medium);
  if (v.kind !== "channel" || v.channel !== r.channel)
    throw new Error(
      `utm-tables: recipe ${r.source} + ${r.medium} → ${JSON.stringify(v)}, table says ${r.channel}`,
    );
}

export interface ValueTrack {
  token: string;
  holds: Bi;
}

/** Google Ads ValueTrack placeholders worth putting in a tracking template. */
export const GOOGLE_VALUETRACK: ValueTrack[] = [
  {
    token: "{lpurl}",
    holds: {
      en: "The final URL of the ad. A tracking template above ad level must contain it.",
      ru: "Целевой URL объявления. Шаблон отслеживания выше уровня объявления обязан его содержать.",
    },
  },
  {
    token: "{campaignid}",
    holds: { en: "Numeric campaign ID.", ru: "Числовой ID кампании." },
  },
  {
    token: "{adgroupid}",
    holds: { en: "Numeric ad group ID.", ru: "Числовой ID группы объявлений." },
  },
  {
    token: "{keyword}",
    holds: {
      en: "The keyword that triggered the ad — the natural value for utm_term.",
      ru: "Ключевая фраза, по которой показалось объявление, — естественное значение для utm_term.",
    },
  },
  {
    token: "{creative}",
    holds: {
      en: "Numeric ad ID — the natural value for utm_content.",
      ru: "Числовой ID объявления — естественное значение для utm_content.",
    },
  },
  {
    token: "{matchtype}",
    holds: {
      en: "e exact, p phrase, b broad match, a AI Max without a keyword.",
      ru: "e — точное, p — фразовое, b — широкое соответствие, a — AI Max без ключевого слова.",
    },
  },
  {
    token: "{network}",
    holds: {
      en: "g Google search, s search partners, d Display, ytv YouTube, vp video partners, gtv Google TV, x Performance Max.",
      ru: "g — поиск, s — партнёры поиска, d — КМС, ytv — YouTube, vp — видеопартнёры, gtv — Google TV, x — Performance Max.",
    },
  },
  {
    token: "{device}",
    holds: {
      en: "m mobile, t tablet, c computer.",
      ru: "m — мобильный, t — планшет, c — компьютер.",
    },
  },
  {
    token: "{targetid}",
    holds: {
      en: "ID of whatever triggered the ad, prefixed kwd, dsa, aud, pla or hpi.",
      ru: "ID того, что вызвало показ, с префиксом kwd, dsa, aud, pla или hpi.",
    },
  },
];

/** Yandex Direct dynamic parameters — the RU equivalent of ValueTrack. */
export const DIRECT_PARAMS: ValueTrack[] = [
  {
    token: "{keyword}",
    holds: {
      en: "Keyword phrase without negative keywords.",
      ru: "Ключевая фраза без минус-слов.",
    },
  },
  {
    token: "{campaign_id}",
    holds: { en: "Numeric campaign ID.", ru: "Числовой идентификатор кампании." },
  },
  {
    token: "{campaign_name_lat}",
    holds: {
      en: "Transliterated campaign name.",
      ru: "Название кампании в транслитерации — удобно для utm_campaign.",
    },
  },
  {
    token: "{banner_id}",
    holds: { en: "Numeric ad ID.", ru: "Числовой идентификатор объявления." },
  },
  {
    token: "{gbid}",
    holds: { en: "Ad group ID.", ru: "Идентификатор группы объявлений." },
  },
  {
    token: "{source_type}",
    holds: { en: "search or context.", ru: "search — поиск, context — РСЯ." },
  },
  {
    token: "{source}",
    holds: {
      en: "Placement domain on the network, or none on Yandex search.",
      ru: "Домен площадки в РСЯ либо none на поиске Яндекса.",
    },
  },
  {
    token: "{device_type}",
    holds: { en: "desktop, mobile or tablet.", ru: "desktop, mobile или tablet." },
  },
  {
    token: "{position_type}",
    holds: {
      en: "premium, dynamic_places, other, or none on the network.",
      ru: "premium, dynamic_places, other либо none для РСЯ.",
    },
  },
];

export interface MetricaRow {
  where: string;
  source: string;
  medium: string;
  report: string;
  ga4: string;
}

/**
 * Values Yandex Metrica's help lists for each kind of source (the RU page only), with the GA4
 * channel of the same pair from the engine.
 */
export const METRICA_ROWS: MetricaRow[] = (
  [
    ["VK Реклама, строка «ВКонтакте»", "vk.com", "cpc", "Рекламные системы"],
    ["VK Реклама, отдельная строка", "vk_ads", "cpc", "Рекламные системы"],
    ["Пост во ВКонтакте", "vk.com", "social", "Социальные сети"],
    ["Пост в Одноклассниках", "odnoklassniki.ru", "social", "Социальные сети"],
    ["Telegram Ads", "telegram_ads", "cpc", "Рекламные системы"],
    ["Пост в Telegram-канале", "telegram", "social", "Мессенджеры"],
    ["Email-рассылка", "newsletter", "email", "Источники, сводка"],
    ["QR-код", "flyer", "qr", "Источники, сводка"],
  ] as const
).map(([where, source, medium, report]) => ({
  where,
  source,
  medium,
  report,
  ga4: channelCell(ga4Channel(source, medium), "ru"),
}));

/** The channel as a cell of a table. */
export function channelCell(v: Ga4MediumVerdict, lang: "en" | "ru"): string {
  if (v.kind === "channel") return v.channel;
  if (v.kind === "paid") return lang === "ru" ? "Paid (зависит от source)" : "Paid (by source)";
  return "Unassigned";
}

export interface AdTemplate {
  preset: UtmPreset;
  /** The parameters exactly as they go into the ad account. */
  query: string;
  channel: string;
}

/** One ready parameter string per ad platform, built by the same engine as the form. */
export function adTemplates(lang: "en" | "ru"): AdTemplate[] {
  return utmPresetsFor(lang)
    .filter((p) => p.group === "ads")
    .map((preset) => ({
      preset,
      query: utmQuery(preset.values),
      channel: channelCell(
        ga4Channel(preset.values.source ?? "", preset.values.medium ?? ""),
        lang,
      ),
    }));
}

/** A placeholder that came out percent-encoded would be useless in an ad account. */
for (const { query, preset } of [...adTemplates("en"), ...adTemplates("ru")]) {
  if (query.includes("%")) throw new Error(`utm-tables: ${preset.id} template is encoded`);
}

/** utm_source across, utm_medium down: what the pair becomes in GA4. */
export const MATRIX_SOURCES: Record<"en" | "ru", readonly string[]> = {
  en: ["google", "facebook", "youtube", "newsletter"],
  ru: ["yandex", "vk.com", "youtube", "newsletter"],
};
export const MATRIX_MEDIUMS = [
  "cpc",
  "paid_social",
  "social",
  "email",
  "display",
  "referral",
  "qr",
] as const;

export const channelMatrix = (lang: "en" | "ru") =>
  MATRIX_MEDIUMS.map((medium) => ({
    medium,
    cells: MATRIX_SOURCES[lang].map((source) => channelCell(ga4Channel(source, medium), lang)),
  }));

/** The same newsletter link under different campaign names: the name alone moves it. */
export const CAMPAIGN_TRAPS = [
  "spring_sale",
  "shopping_guide",
  "shop_opening",
  "new_shop",
  "eshop_launch",
  "workshop_invite",
  "cross-network_promo",
].map((campaign) => ({
  campaign,
  email: channelCell(ga4Channel("newsletter", "email", campaign), "en"),
  cpc: channelCell(ga4Channel("google", "cpc", campaign), "en"),
}));

export interface BrokenLink {
  url: string;
  code: UtmIssueCode;
  why: Bi;
  fixed: string;
}

/** Broken links people actually publish; the repaired column is the engine's own output. */
export const BROKEN_LINKS: BrokenLink[] = (
  [
    {
      url: "https://example.com/sale?utm_source=facebook?utm_medium=social",
      code: "second-question",
      why: {
        en: "A second ? instead of &. GA4 sees one source called “facebook?utm_medium=social”.",
        ru: "Второй ? вместо &. Для аналитики это один источник «facebook?utm_medium=social».",
      },
    },
    {
      url: "https://example.com/sale&utm_source=newsletter&utm_medium=email",
      code: "no-question",
      why: {
        en: "No ? before the first tag: the tags became part of the page address, often a 404.",
        ru: "Нет ? перед первой меткой: метки стали частью адреса страницы, часто это ошибка 404.",
      },
    },
    {
      url: "https://example.com/#prices?utm_source=linkedin&utm_medium=social",
      code: "fragment",
      why: {
        en: "Tags after #. Everything after # is an anchor, not a query.",
        ru: "Метки после #. Всё, что после #, — якорь, а не параметры запроса.",
      },
    },
    {
      url: "https://example.com/?utm_sourse=google&utm_medium=cpc",
      code: "typo",
      why: {
        en: "utm_sourse. No tool reads a misspelt name.",
        ru: "utm_sourse. Название с опечаткой не читает ни одна система.",
      },
    },
    {
      url: "https://example.com/?utm_source=partner&amp;utm_medium=affiliate",
      code: "html-amp",
      why: {
        en: "&amp; copied from a page's HTML. The second name is now “amp;utm_medium”.",
        ru: "&amp; из HTML-кода страницы. Вторая метка теперь называется «amp;utm_medium».",
      },
    },
    {
      url: "https://example.com/?utm_source=facebook&utm_medium=paid_social&utm_campaign=%7B%7Bcampaign.name%7D%7D",
      code: "macro-encoded",
      why: {
        en: "The placeholder was percent-encoded by a URL builder, so Meta has nothing to replace.",
        ru: "Генератор закодировал подстановку процентами, и рекламному кабинету нечего заменять.",
      },
    },
    {
      url: "https://example.com/?utm_source=Instagram&utm_medium=Social",
      code: "uppercase",
      why: {
        en: "Capitals: “Instagram” and “instagram” are two rows in every report.",
        ru: "Заглавные: «Instagram» и «instagram» — две разные строки в отчёте.",
      },
    },
  ] as Array<Omit<BrokenLink, "fixed">>
).map((b) => {
  const c = checkTaggedLink(b.url);
  if (!c.issues.some((i) => i.code === b.code))
    throw new Error(`utm-tables: ${b.url} is listed as ${b.code}, the checker disagrees`);
  return { ...b, fixed: c.fixedUrl };
});

export interface QuickRow {
  where: Bi;
  presetId: string;
  source: string;
  medium: string;
  channel: string;
}

/** The short table above the tool. */
export function quickRows(lang: "en" | "ru", ids: readonly string[]): QuickRow[] {
  return ids.map((id) => {
    const p = utmPresetsFor(lang).find((x) => x.id === id);
    if (!p) throw new Error(`utm-tables: no preset ${id}`);
    const source = p.values.source ?? "";
    const medium = p.values.medium ?? "";
    return {
      where: p.name,
      presetId: id,
      source,
      medium,
      channel: channelCell(ga4Channel(source, medium), lang),
    };
  });
}
