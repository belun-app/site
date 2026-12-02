import type { FlexNote, PresetId } from "@belun/tool-engines/dev/css-flexbox-generator";

export type Lang = "en" | "ru";

export interface PresetText {
  label: string;
  /** Item texts, in order. */
  items: readonly string[];
}

export const PRESET_TEXT: Record<Lang, Record<PresetId, PresetText>> = {
  en: {
    center: { label: "Centered block", items: ["Centered"] },
    navbar: { label: "Navbar", items: ["Logo", "Docs", "Blog", "Sign in"] },
    columns: { label: "Equal columns", items: ["One", "Two", "Three"] },
    sidebar: { label: "Sidebar", items: ["Sidebar", "Content takes the rest"] },
    cards: {
      label: "Card rows",
      items: ["Card 1", "Card 2", "Card 3", "Card 4", "Card 5", "Card 6"],
    },
    card: { label: "Button at the bottom", items: ["Title", "Card text", "Button"] },
    page: { label: "Sticky footer", items: ["Header", "Main", "Footer"] },
  },
  ru: {
    center: { label: "Блок по центру", items: ["По центру"] },
    navbar: { label: "Меню", items: ["Лого", "Цены", "Блог", "Войти"] },
    columns: { label: "Равные колонки", items: ["Один", "Два", "Три"] },
    sidebar: { label: "Боковая панель", items: ["Панель", "Контент занимает остальное"] },
    cards: {
      label: "Ряды карточек",
      items: ["Карточка 1", "Карточка 2", "Карточка 3", "Карточка 4", "Карточка 5", "Карточка 6"],
    },
    card: { label: "Кнопка внизу карточки", items: ["Заголовок", "Текст карточки", "Кнопка"] },
    page: { label: "Прижатый подвал", items: ["Шапка", "Контент", "Подвал"] },
  },
};

/** "{props}" is replaced by the property names of the note. */
export const NOTE_TEXT: Record<Lang, Record<FlexNote["code"], string>> = {
  en: {
    "align-content-nowrap":
      "{props} works only with flex-wrap: wrap or wrap-reverse. With nowrap there is one line and nothing to distribute.",
    "needs-height":
      "{props}: the preview box has a height, your container may not. Until it gets one it is as tall as its content, with no spare height to use. Tick “Height in CSS” or set a height yourself.",
    "inline-fit":
      "{props}: an inline-flex row is as wide as its items, so it has no spare width to use.",
    "no-free-space":
      "{props}: a growing item (flex-grow) or an auto margin takes the free space of its line first, so nothing is left to distribute.",
    "baseline-column": "{props}: in a column, baseline acts like flex-start.",
    "visual-order":
      "{props} changes only what is seen. Tab order and screen readers follow the HTML order.",
  },
  ru: {
    "align-content-nowrap":
      "{props} работает только с flex-wrap: wrap или wrap-reverse. При nowrap строка одна, распределять нечего.",
    "needs-height":
      "{props}: у области просмотра высота есть, а у вашего контейнера её может не быть. Тогда его высота равна высоте содержимого, и свободной высоты нет. Включите «Высота в CSS» или задайте её сами.",
    "inline-fit":
      "{props}: ширина строки inline-flex равна ширине элементов, свободного места в ней нет.",
    "no-free-space":
      "{props}: растущий элемент (flex-grow) или margin: auto первыми забирают свободное место строки, распределять больше нечего.",
    "baseline-column": "{props}: в колонке baseline работает как flex-start.",
    "visual-order":
      "{props} меняет только вид. Клавиша Tab и программы чтения с экрана идут по порядку HTML.",
  },
};

/** Texts the script writes after the page has loaded. */
export const UI_TEXT: Record<
  Lang,
  {
    mainAxis: string;
    crossAxis: string;
    overflow: string;
    updated: string;
    item: string;
    preview: string;
  }
> = {
  en: {
    mainAxis: "main axis",
    crossAxis: "cross axis",
    overflow: "overflow {n} px",
    updated: "Code updated",
    item: "Item {n}",
    preview: "Flex container preview, items: {items}",
  },
  ru: {
    mainAxis: "главная ось",
    crossAxis: "поперечная",
    overflow: "выход за край {n} px",
    updated: "Код обновлён",
    item: "Элемент {n}",
    preview: "Предпросмотр flex-контейнера, элементы: {items}",
  },
};
