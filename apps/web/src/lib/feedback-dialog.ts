/**
 * The "Report a problem" dialog (components/FeedbackButton.astro).
 *
 * Sends { kind, message, email, page, lang, ua, elapsed, website } to POST
 * {API_BASE}/api/feedback. `page` is the path only (no query, no hash: a Secret Santa
 * link carries names there), `elapsed` is how long the dialog was open (the server drops
 * forms sent in under three seconds), `website` is the hidden honeypot field.
 */
import { API_BASE } from "./api-base";

type ErrorKey = "message-length" | "too-many-links" | "email" | "ip-limit" | "other";

export function initFeedback(root: HTMLElement): void {
  const openBtn = root.querySelector<HTMLButtonElement>("[data-feedback-open]");
  const template = root.querySelector<HTMLTemplateElement>("[data-feedback-template]");
  if (!openBtn || !template) return;
  const errors = JSON.parse(root.dataset.errors ?? "{}") as Record<ErrorKey, string>;
  let dialog: HTMLDialogElement | null = null;
  /** When the current, still unsent form was first shown. A reopened dialog keeps the
   * text typed before, so it keeps this time too: the server drops forms sent in under
   * three seconds, and a reset here would make it drop a real message. */
  let startedAt = 0;

  function build(): HTMLDialogElement {
    if (!template) throw new Error("feedback: no template");
    root.append(template.content.cloneNode(true));
    const dlg = root.querySelector<HTMLDialogElement>("[data-feedback-dialog]");
    if (!dlg) throw new Error("feedback: no dialog");
    const form = dlg.querySelector<HTMLFormElement>("[data-feedback-form]");
    const errorEl = dlg.querySelector<HTMLElement>("[data-feedback-error]");
    const doneEl = dlg.querySelector<HTMLElement>("[data-feedback-done]");
    const send = dlg.querySelector<HTMLButtonElement>("[data-feedback-send]");
    const message = dlg.querySelector<HTMLTextAreaElement>("[data-feedback-message]");

    dlg.querySelector("[data-feedback-close]")?.addEventListener("click", () => dlg.close());
    // A click on the backdrop (the dialog element itself, outside its content) closes it,
    // but only when the press started there too: a text selection dragged out of the
    // textarea ends on the backdrop and must not close the form.
    let downOnBackdrop = false;
    dlg.addEventListener("mousedown", (e) => {
      downOnBackdrop = e.target === dlg;
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg && downOnBackdrop) dlg.close();
      downOnBackdrop = false;
    });
    dlg.addEventListener("close", () => openBtn?.focus());

    const emailInput = dlg.querySelector<HTMLInputElement>('input[name="email"]');
    const showError = (key: ErrorKey) => {
      if (!errorEl) return;
      errorEl.textContent = errors[key] ?? errors.other;
      errorEl.hidden = false;
      // Tie the message to the field it is about, for screen readers.
      const field = key === "email" ? emailInput : key === "message-length" ? message : null;
      for (const el of [message, emailInput]) {
        if (!el) continue;
        if (el === field) {
          el.setAttribute("aria-invalid", "true");
          el.setAttribute("aria-describedby", errorEl.id);
        } else {
          el.removeAttribute("aria-invalid");
          el.removeAttribute("aria-describedby");
        }
      }
    };

    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form || !send || !message) return;
      const data = new FormData(form);
      const text = String(data.get("message") ?? "").trim();
      if (text.length < 10 || text.length > 3000) {
        showError("message-length");
        message.focus();
        return;
      }
      if (errorEl) errorEl.hidden = true;
      const label = send.textContent;
      send.disabled = true;
      send.textContent = root.dataset.sending ?? label;
      try {
        const res = await fetch(`${API_BASE}/api/feedback`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: String(data.get("kind") ?? "other"),
            message: text,
            email: String(data.get("email") ?? "").trim(),
            page: location.pathname,
            lang: root.dataset.lang === "ru" ? "ru" : "en",
            ua: navigator.userAgent.slice(0, 300),
            elapsed: Math.round(performance.now() - startedAt),
            website: String(data.get("fb_note") ?? ""),
          }),
        });
        if (res.ok) {
          form.hidden = true;
          if (doneEl) doneEl.hidden = false;
          dlg.querySelector<HTMLButtonElement>("[data-feedback-close]")?.focus();
          return;
        }
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        const key = body.error as ErrorKey;
        showError(key in errors ? key : "other");
      } catch {
        showError("other");
      } finally {
        send.disabled = false;
        send.textContent = label;
      }
    });
    return dlg;
  }

  openBtn.addEventListener("click", () => {
    if (!dialog) {
      dialog = build();
      startedAt = performance.now();
    }
    // After a message went out, a new opening starts a new, empty form.
    const form = dialog.querySelector<HTMLFormElement>("[data-feedback-form]");
    const done = dialog.querySelector<HTMLElement>("[data-feedback-done]");
    if (form?.hidden) {
      form.reset();
      form.hidden = false;
      if (done) done.hidden = true;
      startedAt = performance.now();
    }
    dialog.showModal();
    dialog.querySelector<HTMLTextAreaElement>("[data-feedback-message]")?.focus();
  });
}
