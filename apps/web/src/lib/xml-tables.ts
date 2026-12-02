/**
 * Build-time tables of the XML formatter pages: every example and message is produced by the
 * engine the tool runs, so the page and the tool cannot disagree.
 */
import {
  type XmlIssue,
  describeXmlIssue,
  formatXML,
  minifyXML,
} from "@belun/tool-engines/dev/xml-formatter";
import { ERROR_TEMPLATES, type Lang } from "../tools/xml-formatter/strings";

/** Broken documents people paste most often, in the order of the table. */
const BROKEN: Record<Lang, string[]> = {
  en: [
    "<price>5 & 10</price>",
    "<p>Price&nbsp;list</p>",
    "<a>1</a>\n<b>2</b>",
    "<item id=7>x</item>",
    "<list>\n  <item>\n</list>",
    '\n<?xml version="1.0"?>\n<a/>',
    "<if>a < b</if>",
    "<soap:Body/>",
  ],
  ru: [
    "<Поставщик>ООО «Ромашка» & Ко</Поставщик>",
    "<p>Прайс&nbsp;лист</p>",
    "<Товар>1</Товар>\n<Товар>2</Товар>",
    "<Цена валюта=RUB>10</Цена>",
    "<Список>\n  <Товар>\n</Список>",
    '\n<?xml version="1.0" encoding="windows-1251"?>\n<Файл/>',
    "<if>a < b</if>",
    "<soap:Body/>",
  ],
};

export interface XmlErrorRow {
  broken: string;
  at: string;
  message: string;
  /** true for a warning: the document is formatted anyway. */
  warning: boolean;
}

export function xmlErrorRows(lang: Lang): XmlErrorRow[] {
  return BROKEN[lang].map((broken) => {
    const r = formatXML(broken);
    const issue: XmlIssue | undefined = r.error ?? r.warnings[0];
    if (!issue) throw new Error(`xml-tables: no issue for ${JSON.stringify(broken)}`);
    return {
      broken,
      at: `${issue.line}:${issue.column}`,
      message: describeXmlIssue(issue, ERROR_TEMPLATES[lang]),
      warning: r.error === null,
    };
  });
}

const EXAMPLE: Record<Lang, string> = {
  en: '<order id="A-17"><customer>Ann Lee</customer><items><item sku="B12" qty="2"/><item sku="C40" qty="1"/></items><note>Leave at the <b>back</b> door</note></order>',
  ru: '<Документ Номер="17"><Покупатель>ИП Иванов</Покупатель><Товары><Товар Код="B12" Кол="2"/><Товар Код="C40" Кол="1"/></Товары><Примечание>Оставить у <b>заднего</b> входа</Примечание></Документ>',
};

export interface XmlExample {
  input: string;
  formatted: string;
  minifiedBack: string;
  /** Minify(Format(x)) gives x back character for character. */
  roundTrips: boolean;
}

export function xmlExample(lang: Lang): XmlExample {
  const input = EXAMPLE[lang];
  const formatted = formatXML(input).formatted ?? "";
  const minifiedBack = minifyXML(formatted).formatted ?? "";
  return { input, formatted, minifiedBack, roundTrips: minifiedBack === input };
}

/** The whitespace rule shown on a two-line example. */
export function whitespaceExample(): { input: string; formatted: string } {
  const input =
    '<r><a>  text  </a><s> </s><p>Hello <b>big</b> world</p><c xml:space="preserve"> <d/> </c></r>';
  return { input, formatted: formatXML(input).formatted ?? "" };
}
