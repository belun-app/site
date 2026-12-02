import {
  type CrackTime,
  type PasswordFeedback,
  type PasswordLabel,
  checkPasswordStrength,
} from "@belun/tool-engines/utility/password-strength-checker";
import { formatInt } from "../../lib/num";
import { pluralForm } from "../../lib/plural";

type Lang = "en" | "ru";

const LABELS: Record<Lang, Record<PasswordLabel, string>> = {
  en: {
    "very-weak": "Very weak",
    weak: "Weak",
    fair: "Fair",
    strong: "Strong",
    "very-strong": "Very strong",
  },
  ru: {
    "very-weak": "Очень слабый",
    weak: "Слабый",
    fair: "Средний",
    strong: "Надёжный",
    "very-strong": "Очень надёжный",
  },
};

const FEEDBACK: Record<Lang, Record<PasswordFeedback, string>> = {
  en: {
    common:
      "This password is on public lists of the most common passwords — attackers guess these first.",
    sequence: 'Drop predictable runs like "abc", "123", or "qwerty".',
    repeats: "Avoid repeating the same character three or more times in a row.",
    "add-length": "Aim for at least 12 characters — length beats complexity.",
    "mix-case": "Mix uppercase and lowercase letters.",
    "add-numbers": "Work in a few numbers.",
    "add-symbols": "Add symbols such as ! @ # $ %.",
    excellent: "Long, varied, and free of obvious patterns — this is a solid password.",
  },
  ru: {
    common:
      "Этот пароль есть в открытых списках самых частых паролей — их подбирают в первую очередь.",
    sequence: "Уберите предсказуемые цепочки вроде «abc», «123» или «qwerty».",
    repeats: "Не повторяйте один и тот же символ три и более раз подряд.",
    "add-length": "Стремитесь к 12 символам и больше — длина важнее сложности.",
    "mix-case": "Сочетайте строчные и прописные буквы.",
    "add-numbers": "Добавьте несколько цифр.",
    "add-symbols": "Добавьте символы, например ! @ # $ %.",
    excellent: "Длинный, разнообразный, без явных закономерностей — надёжный пароль.",
  },
};

/** Plural forms per unit: "one|other" on EN, "one|few|many" on RU. */
const UNITS: Record<Lang, Record<string, string>> = {
  en: {
    second: "second|seconds",
    minute: "minute|minutes",
    hour: "hour|hours",
    day: "day|days",
    month: "month|months",
    year: "year|years",
  },
  ru: {
    second: "секунду|секунды|секунд",
    minute: "минуту|минуты|минут",
    hour: "час|часа|часов",
    day: "день|дня|дней",
    month: "месяц|месяца|месяцев",
    year: "год|года|лет",
  },
};

function formatCrackTime(ct: CrackTime, lang: Lang): string {
  if (ct.unit === "instant") return lang === "ru" ? "мгновенно" : "instantly";
  if (ct.unit === "century") return lang === "ru" ? "веками" : "centuries";
  return `${formatInt(ct.value)} ${pluralForm(ct.value, UNITS[lang][ct.unit], lang)}`;
}

// Tailwind classes for the meter fill and label text, indexed by score 0–4.
const BAR_COLORS = ["bg-red-500", "bg-orange-500", "bg-amber-500", "bg-lime-500", "bg-emerald-600"];
const TEXT_COLORS = [
  "text-red-600 dark:text-red-400",
  "text-orange-600 dark:text-orange-400",
  "text-amber-600 dark:text-amber-400",
  "text-lime-600 dark:text-lime-400",
  "text-emerald-600 dark:text-emerald-400",
];
const ALL_BAR_COLORS = BAR_COLORS.join(" ");
const ALL_TEXT_COLORS = TEXT_COLORS.join(" ");

export function mount(container: HTMLElement): void {
  const lang: Lang = container.dataset.lang === "ru" ? "ru" : "en";
  const input = container.querySelector<HTMLInputElement>("[data-password]");
  if (!input) return;

  const toggle = container.querySelector<HTMLButtonElement>("[data-toggle]");
  const bars = Array.from(container.querySelectorAll<HTMLElement>("[data-bar]"));
  const labelEl = container.querySelector<HTMLElement>("[data-label]");
  const lengthEl = container.querySelector<HTMLElement>("[data-length]");
  const entropyEl = container.querySelector<HTMLElement>("[data-entropy]");
  const crackEl = container.querySelector<HTMLElement>("[data-crack]");
  const feedbackEl = container.querySelector<HTMLElement>("[data-feedback]");

  const emptyLabel = "—";

  function update() {
    if (!input) return;
    const result = checkPasswordStrength(input.value);
    const hasInput = input.value.length > 0;

    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      bar.classList.remove(...ALL_BAR_COLORS.split(" "));
      const filled = hasInput && i <= result.score;
      if (filled) {
        bar.classList.add(BAR_COLORS[result.score]);
      } else {
        bar.classList.add("bg-zinc-200", "dark:bg-zinc-700");
      }
    }

    if (labelEl) {
      labelEl.classList.remove(...ALL_TEXT_COLORS.split(" "));
      if (hasInput) {
        labelEl.textContent = LABELS[lang][result.label];
        labelEl.classList.add(...TEXT_COLORS[result.score].split(" "));
        labelEl.classList.remove("text-zinc-400");
      } else {
        labelEl.textContent = emptyLabel;
        labelEl.classList.add("text-zinc-400");
      }
    }

    if (lengthEl) lengthEl.textContent = formatInt(result.length);
    if (entropyEl) entropyEl.textContent = hasInput ? formatInt(result.effectiveEntropyBits) : "0";
    if (crackEl)
      crackEl.textContent = hasInput ? formatCrackTime(result.crackTime, lang) : emptyLabel;

    if (feedbackEl) {
      feedbackEl.innerHTML = "";
      if (!hasInput) return;
      for (const code of result.feedback) {
        const li = document.createElement("li");
        li.className = "flex gap-2 items-start";
        const dot = document.createElement("span");
        dot.setAttribute("aria-hidden", "true");
        dot.className =
          code === "excellent"
            ? "flex-none mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500"
            : "flex-none mt-1.5 w-1.5 h-1.5 rounded-full bg-zinc-400";
        const text = document.createElement("span");
        text.textContent = FEEDBACK[lang][code];
        li.append(dot, text);
        feedbackEl.append(li);
      }
    }
  }

  if (toggle) {
    toggle.addEventListener("click", () => {
      const isPassword = input.type === "password";
      input.type = isPassword ? "text" : "password";
      toggle.textContent = isPassword
        ? lang === "ru"
          ? "Скрыть"
          : "Hide"
        : lang === "ru"
          ? "Показать"
          : "Show";
      input.focus();
    });
  }

  input.addEventListener("input", update);
  update();
}
