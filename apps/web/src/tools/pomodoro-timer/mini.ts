/**
 * A small always-on-top window with the countdown (Document Picture-in-Picture: Chrome, Edge,
 * Opera and Firefox on a computer). It also keeps the timer ticking: timers of a visible
 * window are not throttled the way those of a hidden tab are.
 */
interface PipApi {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}

export interface MiniView {
  label: string;
  time: string;
  button: string;
  running: boolean;
}

export interface MiniWindow {
  readonly supported: boolean;
  open(): Promise<void>;
  update(view: MiniView): void;
}

const pipApi = (): PipApi | undefined =>
  (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;

export function miniWindow(
  title: string,
  onToggle: () => void,
  onTick: () => void,
  current: () => MiniView,
): MiniWindow {
  let win: Window | null = null;
  let label: HTMLElement | null = null;
  let time: HTMLElement | null = null;
  let button: HTMLButtonElement | null = null;

  function update(view: MiniView) {
    if (!win || !label || !time || !button) return;
    label.textContent = view.label;
    time.textContent = view.time;
    button.textContent = view.button;
    win.document.title = `${view.time} ${view.label}`;
  }

  return {
    supported: Boolean(pipApi()),
    async open() {
      const api = pipApi();
      if (!api) return;
      if (win) {
        win.close();
        return;
      }
      let opened: Window;
      try {
        opened = await api.requestWindow({ width: 260, height: 170 });
      } catch {
        return; // Refused by the browser: the timer in the tab goes on.
      }
      win = opened;
      const doc = opened.document;
      doc.title = title;
      const dark = document.documentElement.classList.contains("dark");
      doc.body.style.cssText = `margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;font-family:system-ui,sans-serif;background:${dark ? "#09090b" : "#fff"};color:${dark ? "#f4f4f5" : "#18181b"}`;
      label = doc.createElement("div");
      label.style.cssText = "font-size:13px;font-weight:600;text-transform:uppercase";
      time = doc.createElement("div");
      time.style.cssText =
        "font-size:clamp(32px,24vw,96px);line-height:1;font-weight:700;font-variant-numeric:tabular-nums";
      button = doc.createElement("button");
      button.type = "button";
      button.style.cssText = `font:inherit;font-size:14px;padding:6px 18px;border-radius:10px;border:0;cursor:pointer;background:${dark ? "#f4f4f5" : "#18181b"};color:${dark ? "#18181b" : "#fff"}`;
      button.addEventListener("click", onToggle);
      doc.body.append(label, time, button);
      const ticking = opened.setInterval(onTick, 250);
      opened.addEventListener("pagehide", () => {
        opened.clearInterval(ticking);
        win = null;
      });
      update(current());
    },
    update,
  };
}
