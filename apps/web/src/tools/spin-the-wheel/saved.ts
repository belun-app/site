import type { Strings } from "./strings";

const KEY = "belun:wheels";
const MAX_SAVED = 50;

interface SavedWheel {
  name: string;
  q: string;
}

interface Options {
  strings: Strings;
  /** The wheel on the screen as a query string. */
  current: () => string;
  title: () => string;
  open: (query: string) => void;
}

function read(): SavedWheel[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.filter(
      (w): w is SavedWheel => typeof w?.name === "string" && typeof w?.q === "string",
    );
  } catch {
    return [];
  }
}

/** "My wheels": named wheels in this browser's localStorage. */
export function setupSaved(root: HTMLElement, o: Options): void {
  const nameInput = root.querySelector<HTMLInputElement>("[data-save-name]");
  const saveBtn = root.querySelector<HTMLButtonElement>("[data-save]");
  const status = root.querySelector<HTMLElement>("[data-save-status]");
  const list = root.querySelector<HTMLElement>("[data-saved]");
  if (!nameInput || !saveBtn || !list) return;

  function write(wheels: SavedWheel[]): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(wheels));
      if (status) status.textContent = o.strings.saved;
    } catch {
      if (status) status.textContent = o.strings.noStorage;
    }
    render();
  }

  function render(): void {
    if (!list) return;
    list.textContent = "";
    for (const wheel of read()) {
      const li = document.createElement("li");
      li.className = "flex items-center gap-2";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "min-w-0 flex-1 truncate text-left underline underline-offset-2";
      open.textContent = wheel.name;
      open.addEventListener("click", () => o.open(wheel.q));
      const del = document.createElement("button");
      del.type = "button";
      del.className = "shrink-0 text-xs text-zinc-500 underline";
      del.textContent = o.strings.remove;
      del.setAttribute("aria-label", `${o.strings.remove}: ${wheel.name}`);
      del.addEventListener("click", () => write(read().filter((w) => w.name !== wheel.name)));
      li.append(open, del);
      list.append(li);
    }
  }

  saveBtn.addEventListener("click", () => {
    const wheels = read();
    let name = nameInput.value.trim() || o.title();
    for (let i = 1; !name; i++) {
      const candidate = `${o.strings.untitled} ${i}`;
      if (!wheels.some((w) => w.name === candidate)) name = candidate;
    }
    // Saving under the same name replaces that wheel.
    const rest = wheels.filter((w) => w.name !== name);
    write([{ name, q: o.current() }, ...rest].slice(0, MAX_SAVED));
    nameInput.value = "";
  });
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") saveBtn.click();
  });
  render();
}
