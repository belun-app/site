import { decodeJwt } from "@belun/tool-engines/dev/jwt-decoder";
import { copyWithFeedback } from "../../lib/copy";

// A real, signed-with-a-dummy-key sample token (HS256). The secret is never needed
// to decode — only to verify, which this tool deliberately does not do.
const SAMPLE_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." +
  "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkphbmUgRG9lIiwicm9sZSI6ImFkbWluIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE5MDAwMDAwMDB9." +
  "K3lF8Yq8m0Zr0d2x6oQzj3p4VbqLqB7n2fZcW9sJ0kY";

const EXPIRY_BADGE: Record<string, { text: string; classes: string }> = {
  valid: {
    text: "Not expired",
    classes: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  },
  expired: {
    text: "Expired",
    classes: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  },
};

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  if (!input) return;

  const results = container.querySelector<HTMLElement>("[data-results]");
  const elError = container.querySelector<HTMLElement>("[data-error]");
  const elAlg = container.querySelector<HTMLElement>("[data-alg]");
  const elTyp = container.querySelector<HTMLElement>("[data-typ]");
  const elExpiry = container.querySelector<HTMLElement>("[data-expiry]");
  const elHeader = container.querySelector<HTMLElement>("[data-header]");
  const elPayload = container.querySelector<HTMLElement>("[data-payload]");
  const elSignature = container.querySelector<HTMLElement>("[data-signature]");
  const claimsWrap = container.querySelector<HTMLElement>("[data-claims-wrap]");
  const claimsBody = container.querySelector<HTMLElement>("[data-claims]");
  const btnSample = container.querySelector<HTMLButtonElement>("[data-btn-sample]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const copyButtons = container.querySelectorAll<HTMLButtonElement>("[data-copy-target]");

  function showError(message: string) {
    if (elError) {
      elError.textContent = message;
      elError.classList.remove("hidden");
    }
    results?.classList.add("hidden");
  }

  function clearError() {
    if (elError) {
      elError.textContent = "";
      elError.classList.add("hidden");
    }
  }

  function renderClaims(claims: ReturnType<typeof decodeJwt>["claims"]) {
    if (!claimsBody || !claimsWrap) return;
    claimsBody.replaceChildren();
    if (claims.length === 0) {
      claimsWrap.classList.add("hidden");
      return;
    }
    for (const claim of claims) {
      const row = document.createElement("tr");
      row.className = "border-b border-zinc-100 dark:border-zinc-800 last:border-0";

      const labelCell = document.createElement("td");
      labelCell.className = "px-4 py-2 text-zinc-500 dark:text-zinc-400 align-top w-44 shrink-0";
      labelCell.textContent = claim.label;

      const valueCell = document.createElement("td");
      valueCell.className = "px-4 py-2 text-zinc-900 dark:text-zinc-100 break-all";
      const value = document.createElement("span");
      value.className = "font-mono";
      value.textContent = claim.value;
      valueCell.appendChild(value);
      if (claim.date) {
        const date = document.createElement("span");
        date.className = "block text-xs text-zinc-500 dark:text-zinc-400 mt-0.5";
        date.textContent = claim.date;
        valueCell.appendChild(date);
      }

      row.append(labelCell, valueCell);
      claimsBody.appendChild(row);
    }
    claimsWrap.classList.remove("hidden");
  }

  function run() {
    if (!input.value.trim()) {
      clearError();
      results?.classList.add("hidden");
      return;
    }

    const result = decodeJwt(input.value);
    if (result.error) {
      showError(result.error);
      return;
    }

    clearError();
    if (elAlg) elAlg.textContent = result.algorithm || "—";
    if (elTyp) elTyp.textContent = result.tokenType || "—";

    if (elExpiry) {
      const badge = EXPIRY_BADGE[result.expiryStatus];
      if (badge) {
        elExpiry.textContent = badge.text;
        elExpiry.className = `inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${badge.classes}`;
        elExpiry.classList.remove("hidden");
      } else {
        elExpiry.classList.add("hidden");
      }
    }

    if (elHeader) elHeader.textContent = result.header;
    if (elPayload) elPayload.textContent = result.payload;
    if (elSignature) elSignature.textContent = result.signature;
    renderClaims(result.claims);

    results?.classList.remove("hidden");
  }

  input.addEventListener("input", run);

  btnSample?.addEventListener("click", () => {
    input.value = SAMPLE_TOKEN;
    run();
  });

  btnClear?.addEventListener("click", () => {
    input.value = "";
    run();
    input.focus();
  });

  for (const btn of copyButtons) {
    btn.addEventListener("click", async () => {
      const targetAttr = btn.dataset.copyTarget;
      if (!targetAttr) return;
      const target = container.querySelector<HTMLElement>(`[${targetAttr}]`);
      const text = target?.textContent ?? "";
      if (!text) return;
      await copyWithFeedback(btn, text);
    });
  }

  run();
}
