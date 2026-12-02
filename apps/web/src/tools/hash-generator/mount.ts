import { generateHashes } from "@belun/tool-engines/dev/hash-generator";
import { copyWithFeedback } from "../../lib/copy";

export function mount(container: HTMLElement): void {
  const textarea = container.querySelector<HTMLTextAreaElement>("[data-input]");
  if (!textarea) return;

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);

  const els = {
    md5: get("data-md5"),
    sha1: get("data-sha1"),
    sha256: get("data-sha256"),
    sha512: get("data-sha512"),
  };

  const copyButtons = container.querySelectorAll<HTMLButtonElement>("[data-copy]");

  async function update() {
    const result = await generateHashes(textarea?.value ?? "");
    if (els.md5) els.md5.textContent = result.md5 || "—";
    if (els.sha1) els.sha1.textContent = result.sha1 || "—";
    if (els.sha256) els.sha256.textContent = result.sha256 || "—";
    if (els.sha512) els.sha512.textContent = result.sha512 || "—";
  }

  for (const btn of copyButtons) {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-copy") as keyof typeof els;
      const text = els[key]?.textContent;
      if (!text || text === "—") return;
      void copyWithFeedback(btn, text);
    });
  }

  textarea.addEventListener("input", () => {
    void update();
  });

  void update();
}
