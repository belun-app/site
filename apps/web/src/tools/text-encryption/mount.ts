import {
  type CryptoErrorCode,
  DEFAULT_ITERATIONS,
  decryptText,
  encryptText,
  looksEncrypted,
} from "@belun/tool-engines/dev/text-encryption";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";
import { countOf } from "../../lib/plural";

type Mode = "encrypt" | "decrypt";

const MESSAGES: Record<"en" | "ru", Record<CryptoErrorCode | "working", string>> = {
  en: {
    "empty-text": "Enter some text first.",
    "empty-password": "Enter a password.",
    "bad-format": "This does not look like an encrypted message from this tool.",
    "wrong-password": "Wrong password, or the message was altered after encryption.",
    "unsupported-version": "This message was made by a newer version of the tool.",
    "no-crypto": "Your browser does not expose the Web Crypto API. Try Chrome, Firefox, or Safari.",
    working: "Deriving key…",
  },
  ru: {
    "empty-text": "Сначала введите текст.",
    "empty-password": "Введите пароль.",
    "bad-format": "Это не похоже на сообщение, зашифрованное этим инструментом.",
    "wrong-password": "Неверный пароль или сообщение изменили после шифрования.",
    "unsupported-version": "Сообщение сделано более новой версией инструмента.",
    "no-crypto": "Браузер не даёт доступ к Web Crypto API. Попробуйте Chrome, Firefox или Safari.",
    working: "Вычисляем ключ…",
  },
};

export function mount(container: HTMLElement): void {
  const lang = container.dataset.lang === "ru" ? "ru" : "en";
  const t = MESSAGES[lang];

  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  const password = container.querySelector<HTMLInputElement>("[data-password]");
  const toggleVisibility = container.querySelector<HTMLButtonElement>("[data-toggle-password]");
  const runBtn = container.querySelector<HTMLButtonElement>("[data-run]");
  const swapBtn = container.querySelector<HTMLButtonElement>("[data-swap]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy]");
  const clearBtn = container.querySelector<HTMLButtonElement>("[data-clear]");
  const wrapInput = container.querySelector<HTMLInputElement>("[data-wrap]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const infoEl = container.querySelector<HTMLElement>("[data-info]");
  const modeInputs = container.querySelectorAll<HTMLInputElement>("[data-mode]");

  if (!input || !output || !password || !runBtn) return;

  let mode: Mode = "encrypt";
  let busy = false;

  function currentMode(): Mode {
    for (const radio of modeInputs) {
      if (radio.checked) return radio.value === "decrypt" ? "decrypt" : "encrypt";
    }
    return "encrypt";
  }

  function setError(code: CryptoErrorCode | null) {
    if (!errorEl) return;
    errorEl.textContent = code ? t[code] : "";
    errorEl.classList.toggle("hidden", !code);
  }

  function setInfo(text: string) {
    if (!infoEl) return;
    infoEl.textContent = text;
    infoEl.classList.toggle("hidden", text === "");
  }

  function applyMode() {
    mode = currentMode();
    const labels = container.querySelectorAll<HTMLElement>("[data-label-for]");
    for (const el of labels) {
      const key = el.dataset.labelFor;
      if (!key) continue;
      const text = el.dataset[mode === "encrypt" ? "encryptText" : "decryptText"];
      if (text) el.textContent = text;
    }
    const runText = runBtn?.dataset[mode === "encrypt" ? "encryptText" : "decryptText"];
    if (runBtn && runText && !busy) runBtn.textContent = runText;
    input.placeholder =
      input.dataset[mode === "encrypt" ? "encryptPlaceholder" : "decryptPlaceholder"] ?? "";
    wrapInput?.closest("label")?.classList.toggle("hidden", mode === "decrypt");
    setError(null);
  }

  async function run() {
    if (busy) return;
    const text = input.value;
    const pass = password.value;
    setError(null);
    setInfo("");

    busy = true;
    const originalLabel = runBtn.textContent;
    runBtn.disabled = true;
    runBtn.textContent = t.working;
    // Let the browser paint the busy state before PBKDF2 blocks the main thread.
    await new Promise((resolve) => setTimeout(resolve, 20));

    try {
      const result =
        mode === "encrypt"
          ? await encryptText(text, pass, { wrap: wrapInput?.checked ?? true })
          : await decryptText(text, pass);

      if (!result.ok) {
        output.value = "";
        setError(result.error ?? "bad-format");
        return;
      }

      output.value = result.output;
      if (mode === "encrypt") {
        const chars = result.output.replace(/\n/g, "").length;
        setInfo(
          lang === "ru"
            ? `AES-256-GCM, PBKDF2: итераций — ${formatInt(result.iterations ?? DEFAULT_ITERATIONS)}, символов на выходе — ${formatInt(chars)}`
            : `AES-256-GCM, PBKDF2 with ${formatInt(result.iterations ?? DEFAULT_ITERATIONS)} iterations, ${countOf(chars, "character|characters")} out`,
        );
      } else {
        setInfo(
          lang === "ru"
            ? `Подпись проверена, расшифровано символов: ${formatInt(result.output.length)}`
            : `Authentication tag verified, ${countOf(result.output.length, "character|characters")} decrypted`,
        );
      }
    } finally {
      busy = false;
      runBtn.disabled = false;
      runBtn.textContent =
        runBtn.dataset[mode === "encrypt" ? "encryptText" : "decryptText"] ?? originalLabel ?? "";
    }
  }

  runBtn.addEventListener("click", run);

  for (const radio of modeInputs) {
    radio.addEventListener("change", applyMode);
  }

  input.addEventListener("paste", () => {
    // A pasted payload is almost always meant to be decrypted; flip the mode once
    // so people are not greeted by "this does not look encrypted".
    setTimeout(() => {
      if (mode === "encrypt" && looksEncrypted(input.value)) {
        for (const radio of modeInputs) {
          radio.checked = radio.value === "decrypt";
        }
        applyMode();
      }
    }, 0);
  });

  swapBtn?.addEventListener("click", () => {
    if (!output.value) return;
    input.value = output.value;
    output.value = "";
    for (const radio of modeInputs) {
      radio.checked = radio.value === (mode === "encrypt" ? "decrypt" : "encrypt");
    }
    applyMode();
    setInfo("");
  });

  copyBtn?.addEventListener("click", async () => {
    if (!output.value) return;
    await copyWithFeedback(copyBtn, output.value);
  });

  clearBtn?.addEventListener("click", () => {
    input.value = "";
    output.value = "";
    password.value = "";
    setError(null);
    setInfo("");
    input.focus();
  });

  toggleVisibility?.addEventListener("click", () => {
    const hidden = password.type === "password";
    password.type = hidden ? "text" : "password";
    toggleVisibility.setAttribute("aria-pressed", String(hidden));
    const label = toggleVisibility.dataset[hidden ? "hideText" : "showText"];
    if (label) toggleVisibility.textContent = label;
  });

  password.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run();
  });

  applyMode();
}
