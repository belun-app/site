import { type SubnetLang, calculateSubnet } from "@belun/tool-engines/dev/ip-subnet-calculator";
import { copyWithFeedback } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const lang: SubnetLang = container.dataset.lang === "ru" ? "ru" : "en";
  const ipInput = container.querySelector<HTMLInputElement>("[data-ip]");
  const cidrSelect = container.querySelector<HTMLSelectElement>("[data-cidr]");
  if (!ipInput) return;

  const errorEl = container.querySelector<HTMLElement>("[data-error]");
  const noteEl = container.querySelector<HTMLElement>("[data-note]");
  const copyBtn = container.querySelector<HTMLButtonElement>("[data-copy-all]");

  const outputs = new Map<string, HTMLElement>();
  for (const el of container.querySelectorAll<HTMLElement>("[data-out]")) {
    const key = el.dataset.out;
    if (key) outputs.set(key, el);
  }

  function set(key: string, value: string): void {
    const el = outputs.get(key);
    if (el) el.textContent = value;
  }

  function clearAll(): void {
    for (const el of outputs.values()) el.textContent = "—";
  }

  function update(): void {
    if (!ipInput) return;
    const raw = ipInput.value;

    // A prefix typed straight into the address field ("10.0.0.0/8") drives the selector too.
    const inline = raw.match(/\/\s*(\d{1,2})\s*$/);
    if (inline && cidrSelect) {
      const prefix = Number(inline[1]);
      if (prefix <= 32) cidrSelect.value = String(prefix);
    }

    const result = calculateSubnet(raw, cidrSelect?.value ?? "24", lang);

    if (errorEl) {
      errorEl.textContent = result.error;
      errorEl.classList.toggle("hidden", !result.error);
    }
    ipInput.setAttribute("aria-invalid", result.error ? "true" : "false");

    if (noteEl) {
      noteEl.textContent = result.note;
      noteEl.classList.toggle("hidden", !result.note);
    }

    if (!result.ok) {
      clearAll();
      return;
    }

    const range =
      result.usableHosts > 0 ? `${result.firstHost} – ${result.lastHost}` : result.firstHost;

    set("cidr-notation", result.cidrNotation);
    set("netmask", result.netmask);
    set("wildcard", result.wildcardMask);
    set("network", result.network);
    set("broadcast", result.cidr === 32 ? "—" : result.broadcast);
    set("host-range", range);
    set("usable-hosts", formatInt(result.usableHosts));
    set("total-addresses", formatInt(result.totalAddresses));
    set("host-bits", `${result.hostBits} (${result.networkBits} network)`);
    set("ip-class", result.ipClass);
    set("scope", result.scope);
    set("binary-address", result.binaryAddress);
    set("binary-netmask", result.binaryNetmask);
    set("decimal-address", String(result.decimalAddress));
    set("hex-address", result.hexAddress);
  }

  ipInput.addEventListener("input", update);
  cidrSelect?.addEventListener("change", update);

  copyBtn?.addEventListener("click", () => {
    const lines: string[] = [];
    for (const el of outputs.values()) {
      const label = el.dataset.label ?? "";
      const value = el.textContent ?? "";
      if (label && value && value !== "—") lines.push(`${label}: ${value}`);
    }
    if (lines.length === 0) return;
    void copyWithFeedback(copyBtn, lines.join("\n"));
  });

  update();
}
