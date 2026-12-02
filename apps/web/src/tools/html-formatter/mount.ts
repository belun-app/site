import { formatHTML, minifyHTML } from "@belun/tool-engines/dev/html-formatter";
import { bindCopy } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLPreElement>("[data-output]");
  const status = container.querySelector<HTMLElement>("[data-status]");
  const btnFormat = container.querySelector<HTMLButtonElement>("[data-btn-format]");
  const btnMinify = container.querySelector<HTMLButtonElement>("[data-btn-minify]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");

  if (!input || !output || !status || !btnFormat || !btnMinify || !btnCopy) return;

  function setStatus(kind: "ok" | "warn", message: string) {
    status.textContent = message;
    status.className =
      kind === "ok"
        ? "text-xs px-3 py-2 rounded-lg text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/50"
        : "text-xs px-3 py-2 rounded-lg text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50";
  }

  function clearStatus() {
    status.textContent = "";
    status.className = "";
  }

  function statusFor(warnings: string[], okLabel: string) {
    if (warnings.length === 0) {
      setStatus("ok", okLabel);
    } else {
      setStatus("warn", `⚠ ${warnings.join(" · ")}`);
    }
  }

  btnFormat.addEventListener("click", () => {
    if (!input.value.trim()) return;
    const result = formatHTML(input.value);
    output.textContent = result.formatted;
    statusFor(result.warnings, "✓ Formatted");
  });

  btnMinify.addEventListener("click", () => {
    if (!input.value.trim()) return;
    const result = minifyHTML(input.value);
    output.textContent = result.formatted;
    setStatus("ok", "✓ Minified");
  });

  bindCopy(btnCopy, () => output.textContent);

  // Live feedback as the user types.
  input.addEventListener("input", () => {
    if (!input.value.trim()) {
      clearStatus();
      return;
    }
    const result = formatHTML(input.value);
    statusFor(result.warnings, "✓ Ready to format");
  });
}
