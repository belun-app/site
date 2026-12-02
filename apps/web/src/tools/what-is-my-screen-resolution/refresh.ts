import { refreshRate } from "@belun/tool-engines/utility/what-is-my-screen-resolution";

/** Frames to collect: 1.5 s at 60 Hz, under a second on a fast screen. */
const FRAMES = 90;
/** Give up after this long: a hidden tab gets no frames at all. */
const TIMEOUT_MS = 4000;

/** Measures the refresh rate from animation frames and reports it once (0 = could not tell). */
export function measureRefresh(done: (hz: number) => void): void {
  if (typeof requestAnimationFrame !== "function") {
    done(0);
    return;
  }
  const intervals: number[] = [];
  let last = 0;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    done(refreshRate(intervals));
  };
  const timer = setTimeout(() => {
    // Opened in a background tab: wait until it is looked at, then start over.
    if (document.visibilityState === "hidden") {
      finished = true;
      document.addEventListener("visibilitychange", () => measureRefresh(done), { once: true });
      return;
    }
    finish();
  }, TIMEOUT_MS);
  const frame = (now: number) => {
    if (finished) return;
    if (last) intervals.push(now - last);
    last = now;
    if (intervals.length >= FRAMES) finish();
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
