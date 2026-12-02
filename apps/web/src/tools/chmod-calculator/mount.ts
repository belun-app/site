import {
  type ChmodLang,
  type Permissions,
  calculateChmod,
  describeChmod,
} from "@belun/tool-engines/dev/chmod-calculator";
import { copyWithFeedback } from "../../lib/copy";

type Audience = "owner" | "group" | "others";
type Bit = "read" | "write" | "execute";

const AUDIENCES: Audience[] = ["owner", "group", "others"];
const BITS: Bit[] = ["read", "write", "execute"];
const SPECIAL: Array<keyof Pick<Permissions, "setuid" | "setgid" | "sticky">> = [
  "setuid",
  "setgid",
  "sticky",
];

export function mount(container: HTMLElement): void {
  const numericInput = container.querySelector<HTMLInputElement>("[data-numeric]");
  const symbolicOut = container.querySelector<HTMLElement>("[data-symbolic]");
  const lsOut = container.querySelector<HTMLElement>("[data-ls]");
  const commandOut = container.querySelector<HTMLElement>("[data-command]");
  const explanationOut = container.querySelector<HTMLElement>("[data-explanation]");
  if (!numericInput || !symbolicOut) return;

  const lang: ChmodLang = container.dataset.lang === "ru" ? "ru" : "en";

  const checkbox = (name: string) =>
    container.querySelector<HTMLInputElement>(`[data-cb="${name}"]`);

  function readPermissions(): Permissions {
    const perms: Permissions = {
      owner: { read: false, write: false, execute: false },
      group: { read: false, write: false, execute: false },
      others: { read: false, write: false, execute: false },
      setuid: false,
      setgid: false,
      sticky: false,
    };
    for (const audience of AUDIENCES) {
      for (const bit of BITS) {
        const cb = checkbox(`${audience}-${bit}`);
        perms[audience][bit] = cb?.checked ?? false;
      }
    }
    for (const special of SPECIAL) {
      const cb = checkbox(special);
      perms[special] = cb?.checked ?? false;
    }
    return perms;
  }

  function writeCheckboxes(perms: Permissions): void {
    for (const audience of AUDIENCES) {
      for (const bit of BITS) {
        const cb = checkbox(`${audience}-${bit}`);
        if (cb) cb.checked = perms[audience][bit];
      }
    }
    for (const special of SPECIAL) {
      const cb = checkbox(special);
      if (cb) cb.checked = perms[special];
    }
  }

  function renderOutputs(perms: Permissions): void {
    const result = describeChmod(perms, lang);
    if (symbolicOut) symbolicOut.textContent = result.symbolic;
    if (lsOut) lsOut.textContent = result.ls;
    if (commandOut) commandOut.textContent = result.command;
    if (explanationOut) {
      explanationOut.textContent = "";
      for (const line of result.explanation) {
        const li = document.createElement("li");
        li.textContent = line;
        explanationOut.appendChild(li);
      }
    }
  }

  // Toggling a checkbox recomputes numeric + outputs.
  function fromCheckboxes(): void {
    const perms = readPermissions();
    const result = describeChmod(perms, lang);
    numericInput.value = result.numeric;
    numericInput.setAttribute("aria-invalid", "false");
    renderOutputs(perms);
  }

  // Typing a numeric or symbolic mode drives the checkboxes + outputs.
  function fromNumeric(): void {
    const result = calculateChmod(numericInput.value, lang);
    if (!result.isValid) {
      numericInput.setAttribute("aria-invalid", "true");
      return;
    }
    numericInput.setAttribute("aria-invalid", "false");
    writeCheckboxes(result.permissions);
    renderOutputs(result.permissions);
  }

  for (const audience of AUDIENCES) {
    for (const bit of BITS) {
      checkbox(`${audience}-${bit}`)?.addEventListener("change", fromCheckboxes);
    }
  }
  for (const special of SPECIAL) {
    checkbox(special)?.addEventListener("change", fromCheckboxes);
  }
  numericInput.addEventListener("input", fromNumeric);

  function copyValue(btn: HTMLButtonElement, value: string): void {
    if (!value) return;
    void copyWithFeedback(btn, value);
  }

  container
    .querySelector<HTMLButtonElement>("[data-copy-numeric]")
    ?.addEventListener("click", (e) =>
      copyValue(e.currentTarget as HTMLButtonElement, numericInput.value),
    );
  container
    .querySelector<HTMLButtonElement>("[data-copy-symbolic]")
    ?.addEventListener("click", (e) =>
      copyValue(e.currentTarget as HTMLButtonElement, symbolicOut.textContent ?? ""),
    );
  container
    .querySelector<HTMLButtonElement>("[data-copy-command]")
    ?.addEventListener("click", (e) =>
      copyValue(e.currentTarget as HTMLButtonElement, commandOut?.textContent ?? ""),
    );

  // Start from a sensible default (755) already in the markup.
  fromNumeric();
}
