import {
  type BinaryEncoding,
  type BinaryIssue,
  type BinarySeparator,
  binaryToText,
  textToBinary,
} from "@belun/tool-engines/dev/text-to-binary";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";

/** Long groups are shortened in messages so a pasted wall of bits does not fill the screen. */
function shorten(group: string): string {
  return group.length > 24 ? `${group.slice(0, 24)}…` : group;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) => values[key] ?? m);
}

export function mount(container: HTMLElement): void {
  const textEl = container.querySelector<HTMLTextAreaElement>("[data-text]");
  const binaryEl = container.querySelector<HTMLTextAreaElement>("[data-binary]");
  const encodingEl = container.querySelector<HTMLSelectElement>("[data-encoding]");
  const separatorEl = container.querySelector<HTMLSelectElement>("[data-separator]");
  const copyTextBtn = container.querySelector<HTMLButtonElement>("[data-copy-text]");
  const copyBinaryBtn = container.querySelector<HTMLButtonElement>("[data-copy-binary]");
  const charsEl = container.querySelector<HTMLElement>("[data-chars]");
  const bytesEl = container.querySelector<HTMLElement>("[data-bytes]");
  const bitsEl = container.querySelector<HTMLElement>("[data-bits]");
  const errorEl = container.querySelector<HTMLElement>("[data-error]");

  if (!textEl || !binaryEl) return;

  const msg = {
    notBinary: container.dataset.msgNotBinary ?? "“{group}” is not binary. It was skipped.",
    notWholeBytes:
      container.dataset.msgNotWholeBytes ?? "“{group}” has {bits} bits, not whole bytes.",
    invalidUtf8: container.dataset.msgInvalidUtf8 ?? "These bytes are not valid UTF-8.",
    unencodable: container.dataset.msgUnencodable ?? "Not in Windows-1251: {chars}.",
    more: container.dataset.msgMore ?? "(+{n} more)",
  };

  let updating = false;
  /** The field the user typed in last; option changes recompute from it. */
  let source: "text" | "binary" = "text";
  let binaryHasIssues = false;

  const encoding = (): BinaryEncoding =>
    encodingEl?.value === "windows-1251" ? "windows-1251" : "utf-8";
  const separator = (): BinarySeparator => {
    const v = separatorEl?.value;
    return v === "none" || v === "newline" ? v : "space";
  };

  function updateStats(charCount: number, byteCount: number, bitCount: number): void {
    if (charsEl) charsEl.textContent = formatInt(charCount);
    if (bytesEl) bytesEl.textContent = formatInt(byteCount);
    if (bitsEl) bitsEl.textContent = formatInt(bitCount);
  }

  function showMessage(lines: string[], invalidField: HTMLTextAreaElement | null): void {
    textEl?.setAttribute("aria-invalid", String(invalidField === textEl));
    binaryEl?.setAttribute("aria-invalid", String(invalidField === binaryEl));
    if (!errorEl) return;
    errorEl.textContent = lines.join(" ");
    errorEl.classList.toggle("hidden", lines.length === 0);
  }

  function describeIssues(issues: BinaryIssue[]): string[] {
    const lines: string[] = [];
    const bad = issues.filter((i) => i.kind !== "invalid-utf8");
    const first = bad[0];
    if (first && first.kind !== "invalid-utf8") {
      const line =
        first.kind === "not-binary"
          ? fill(msg.notBinary, { group: shorten(first.group) })
          : fill(msg.notWholeBytes, { group: shorten(first.group), bits: String(first.bits) });
      lines.push(
        bad.length > 1 ? `${line} ${fill(msg.more, { n: String(bad.length - 1) })}` : line,
      );
    }
    if (issues.some((i) => i.kind === "invalid-utf8")) lines.push(msg.invalidUtf8);
    return lines;
  }

  function fromText(): void {
    const result = textToBinary(textEl?.value ?? "", {
      encoding: encoding(),
      separator: separator(),
    });
    if (binaryEl) binaryEl.value = result.binary;
    binaryHasIssues = false;
    updateStats(result.charCount, result.byteCount, result.bitCount);
    showMessage(
      result.unencodable.length
        ? [fill(msg.unencodable, { chars: result.unencodable.slice(0, 10).join(" ") })]
        : [],
      result.unencodable.length ? textEl : null,
    );
  }

  function fromBinary(): void {
    const result = binaryToText(binaryEl?.value ?? "", { encoding: encoding() });
    if (textEl) textEl.value = result.text;
    binaryHasIssues = !result.isValid;
    updateStats(result.charCount, result.byteCount, result.bitCount);
    showMessage(describeIssues(result.issues), result.isValid ? null : binaryEl);
  }

  function run(fn: () => void): void {
    if (updating) return;
    updating = true;
    try {
      fn();
    } finally {
      updating = false;
    }
  }

  textEl.addEventListener("input", () => {
    source = "text";
    run(fromText);
  });

  binaryEl.addEventListener("input", () => {
    source = "binary";
    run(fromBinary);
  });

  // A new encoding re-reads whatever the user typed last.
  encodingEl?.addEventListener("change", () => run(source === "text" ? fromText : fromBinary));

  // The separator only shapes the binary output. Pasted binary is re-written in the chosen
  // form when it decoded cleanly; otherwise it is left alone so no bad group is lost.
  separatorEl?.addEventListener("change", () => {
    if (source === "text" || !binaryHasIssues) run(fromText);
  });

  function copyValue(btn: HTMLButtonElement, value: string): void {
    if (!value) return;
    void copyWithFeedback(btn, value);
  }

  copyTextBtn?.addEventListener("click", () => copyValue(copyTextBtn, textEl.value));
  copyBinaryBtn?.addEventListener("click", () => copyValue(copyBinaryBtn, binaryEl.value));
}
