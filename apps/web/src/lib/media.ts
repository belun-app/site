/**
 * Small shared helpers for tools that use the camera, the microphone, Web Audio or
 * need the screen to stay on (webcam-test, microphone-test, stopwatch-timer).
 *
 * - `createAudioContext()` — standard or `webkitAudioContext` (old Safari), never throws.
 * - `unlockAudio(ctx)` — `resume()` inside a click/tap so iOS Safari lets it play.
 * - `stopStream(stream)` — stop every track so the camera/mic light goes off.
 * - `onPageLeave(fn)` — run cleanup on `pagehide` (tab closed, navigated away, bfcache).
 * - `listDevices(kind)` — cameras or microphones; labels appear once access is granted.
 * - `countDevices(kind)` — how many are connected, also before access is granted.
 * - `screenWakeLock()` — keep the screen on while something runs; re-acquired when the
 *   tab becomes visible again, because the browser drops the lock when it is hidden.
 */

type AudioContextCtor = typeof AudioContext;

export function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ??
    null
  );
}

export function createAudioContext(): AudioContext | null {
  const Ctor = audioContextCtor();
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/** Call from inside a user gesture: a context created or left "suspended" stays silent on iOS. */
export function unlockAudio(ctx: AudioContext | null): void {
  if (!ctx || ctx.state === "running") return;
  try {
    void ctx.resume?.()?.catch?.(() => {});
  } catch {
    // Nothing to do: the tool keeps working without sound.
  }
}

export function stopStream(stream: MediaStream | null | undefined): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

export function onPageLeave(fn: () => void): void {
  window.addEventListener("pagehide", fn);
}

export async function listDevices(kind: MediaDeviceKind): Promise<MediaDeviceInfo[]> {
  try {
    const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
    return all.filter((d) => d.kind === kind && d.deviceId !== "");
  } catch {
    return [];
  }
}

/** Devices of this kind, unnamed ones too; null when the browser cannot list them. */
export async function countDevices(kind: MediaDeviceKind): Promise<number | null> {
  try {
    const all = await navigator.mediaDevices?.enumerateDevices?.();
    return all ? all.filter((d) => d.kind === kind).length : null;
  } catch {
    return null;
  }
}

export interface ScreenWakeLock {
  /** Ask for the lock (no-op where unsupported); kept until `release()`. */
  request(): void;
  release(): void;
}

export function screenWakeLock(): ScreenWakeLock {
  type Sentinel = { release(): Promise<void> };
  const api = (
    navigator as Navigator & {
      wakeLock?: { request(type: "screen"): Promise<Sentinel> };
    }
  ).wakeLock;
  let wanted = false;
  let sentinel: Sentinel | null = null;
  /** A request is in flight: a second one would leave two locks, only one released. */
  let pending = false;
  /** Bumped by release(): a lock granted for an older generation is released at once. */
  let generation = 0;

  const acquire = () => {
    if (!api || !wanted || sentinel || pending || document.visibilityState !== "visible") return;
    pending = true;
    const asked = generation;
    api
      .request("screen")
      .then((s) => {
        pending = false;
        if (wanted && asked === generation && !sentinel) {
          sentinel = s;
          return;
        }
        void s.release().catch(() => {});
        // Released and requested again while this one was pending: take a fresh lock.
        acquire();
      })
      .catch(() => {
        pending = false;
      });
  };

  document.addEventListener("visibilitychange", () => {
    // The browser releases the lock when the tab is hidden; take it again on return.
    if (document.visibilityState === "visible") {
      sentinel = null;
      acquire();
    }
  });

  return {
    request() {
      wanted = true;
      acquire();
    },
    release() {
      wanted = false;
      generation++;
      const s = sentinel;
      sentinel = null;
      void s?.release().catch(() => {});
    },
  };
}
