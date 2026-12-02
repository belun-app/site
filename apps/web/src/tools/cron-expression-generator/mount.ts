import { type CronLang, describeCron } from "@belun/tool-engines/dev/cron-expression-generator";
import { bindCopy } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLInputElement>("[data-expression]");
  if (!input) return;

  const lang: CronLang = container.dataset.lang === "ru" ? "ru" : "en";

  const elDescription = container.querySelector<HTMLElement>("[data-description]");
  const elError = container.querySelector<HTMLElement>("[data-error]");
  const elValid = container.querySelector<HTMLElement>("[data-valid]");
  const elNextWrap = container.querySelector<HTMLElement>("[data-next-wrap]");
  const elNext = container.querySelector<HTMLElement>("[data-next]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-copy]");
  const presets = container.querySelectorAll<HTMLButtonElement>("[data-preset]");
  const selects = container.querySelectorAll<HTMLSelectElement>("[data-field]");

  function syncSelectsFromInput() {
    const tokens = input.value.trim().replace(/\s+/g, " ").split(" ");
    if (tokens.length !== 5) return;
    for (const select of selects) {
      const index = Number(select.dataset.field);
      const token = tokens[index];
      const match = Array.from(select.options).some((opt) => opt.value === token);
      if (match) select.value = token;
    }
  }

  function buildFromSelects() {
    const tokens = ["*", "*", "*", "*", "*"];
    for (const select of selects) {
      const index = Number(select.dataset.field);
      tokens[index] = select.value;
    }
    input.value = tokens.join(" ");
    render();
  }

  function render() {
    const result = describeCron(input.value, lang);

    if (!input.value.trim()) {
      if (elError) elError.classList.add("hidden");
      if (elValid) elValid.classList.add("hidden");
      if (elDescription) elDescription.textContent = "";
      elNextWrap?.classList.add("hidden");
      return;
    }

    if (!result.valid) {
      if (elError) {
        elError.textContent = result.error;
        elError.classList.remove("hidden");
      }
      elValid?.classList.add("hidden");
      if (elDescription) elDescription.textContent = "";
      elNextWrap?.classList.add("hidden");
      return;
    }

    elError?.classList.add("hidden");
    elValid?.classList.remove("hidden");
    if (elDescription) elDescription.textContent = result.description;

    if (elNext) {
      elNext.replaceChildren();
      if (result.nextRuns.length > 0) {
        for (const run of result.nextRuns) {
          const li = document.createElement("li");
          li.className = "font-mono text-sm text-zinc-700 dark:text-zinc-300";
          li.textContent = run;
          elNext.appendChild(li);
        }
        elNextWrap?.classList.remove("hidden");
      } else {
        elNextWrap?.classList.add("hidden");
      }
    }
  }

  input.addEventListener("input", render);

  for (const select of selects) {
    select.addEventListener("change", buildFromSelects);
  }

  for (const preset of presets) {
    preset.addEventListener("click", () => {
      const cron = preset.dataset.preset;
      if (!cron) return;
      input.value = cron;
      syncSelectsFromInput();
      render();
    });
  }

  bindCopy(btnCopy, () => input.value.trim());

  syncSelectsFromInput();
  render();
}
