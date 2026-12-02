import { encodeWav } from "@belun/tool-engines/media/voice-recorder";
import { micFrame } from "@belun/tool-engines/system/microphone-test";
import { formatNumber } from "../../lib/num";
import { type Strings, fill } from "./strings";

/** The oldest clip goes when a new one does not fit. */
const MAX_CLIPS = 4;
const BLOCK = 2048;
/** Blocks under this are pauses, dBFS. */
const PAUSE_DB = -55;

export interface ClipSettings {
  ec: boolean;
  ns: boolean;
  agc: boolean;
}

export interface ClipList {
  add(blob: Blob, type: string, settings: ClipSettings, autoplay: boolean): void;
  pause(): void;
  readonly size: number;
}

function settingsText(s: ClipSettings, labels: Strings): string {
  if (s.ec && s.ns && s.agc) return labels.clipFiltered;
  if (!s.ec && !s.ns && !s.agc) return labels.clipRaw;
  const list = [
    s.ec ? labels.settingsEc : "",
    s.ns ? labels.settingsNs : "",
    s.agc ? labels.settingsAgc : "",
  ].filter(Boolean);
  return fill(labels.clipMixed, { list: list.join(", ") });
}

function extension(type: string): string {
  if (/mp4|m4a|aac/.test(type)) return "m4a";
  return /ogg/.test(type) ? "ogg" : "webm";
}

async function decode(blob: Blob): Promise<AudioBuffer> {
  const Ctor =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const ctx = new Ctor(1, 1, 48_000);
  const data = await blob.arrayBuffer();
  // Old Safari has only the callback form.
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, reject);
    p?.catch?.(reject);
  });
}

/** Voice level (pauses left out) and peak of a decoded clip, dBFS. */
function measure(buffer: AudioBuffer): { level: number; peak: number } | null {
  const data = buffer.getChannelData(0);
  let power = 0;
  let blocks = 0;
  let peak = 0;
  for (let i = 0; i + BLOCK <= data.length; i += BLOCK) {
    const frame = micFrame(data.subarray(i, i + BLOCK));
    peak = Math.max(peak, frame.peak);
    if (frame.db <= PAUSE_DB) continue;
    power += 10 ** (frame.db / 10);
    blocks++;
  }
  if (blocks === 0 || peak <= 0) return null;
  return { level: 10 * Math.log10(power / blocks), peak: 20 * Math.log10(peak) };
}

export function createClipList(list: HTMLElement, buttonClass: string, labels: Strings): ClipList {
  let count = 0;
  const clips: { item: HTMLElement; audio: HTMLAudioElement; url: string }[] = [];

  const drop = (item: HTMLElement) => {
    const at = clips.findIndex((c) => c.item === item);
    if (at < 0) return;
    const [clip] = clips.splice(at, 1);
    clip.audio.pause();
    URL.revokeObjectURL(clip.url);
    clip.item.remove();
    list.hidden = clips.length === 0;
  };
  const pause = () => {
    for (const c of clips) c.audio.pause();
  };

  return {
    get size() {
      return clips.length;
    },
    pause,
    add(blob, type, settings, autoplay) {
      pause();
      const url = URL.createObjectURL(blob);
      const n = ++count;
      const item = document.createElement("li");
      item.dataset.clip = "";
      item.className = "space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700";

      const title = document.createElement("p");
      title.className = "text-sm";
      const name = document.createElement("span");
      name.className = "font-medium";
      name.textContent = fill(labels.clipPlayer, { n: String(n) });
      const info = document.createElement("span");
      info.dataset.clipInfo = "";
      info.className = "text-zinc-600 dark:text-zinc-400";
      info.textContent = `: ${settingsText(settings, labels)}`;
      title.append(name, info);

      const audio = document.createElement("audio");
      audio.dataset.playback = "";
      audio.controls = true;
      audio.className = "w-full";
      audio.setAttribute("aria-label", name.textContent);
      audio.src = url;

      const row = document.createElement("div");
      row.className = "flex flex-wrap gap-2";
      const save = document.createElement("a");
      save.dataset.downloadRec = "";
      save.href = url;
      save.download = `mic-test-${n}.${extension(type)}`;
      save.textContent = labels.download;
      const wav = document.createElement("button");
      wav.dataset.wav = "";
      wav.type = "button";
      wav.textContent = labels.downloadWav;
      wav.hidden = true;
      const remove = document.createElement("button");
      remove.dataset.remove = "";
      remove.type = "button";
      remove.textContent = labels.remove;
      remove.setAttribute("aria-label", `${labels.remove}: ${name.textContent}`);
      for (const el of [save, wav, remove]) el.className = buttonClass;
      row.append(save, wav, remove);
      item.append(title, audio, row);

      remove.addEventListener("click", () => {
        const next = item.nextElementSibling ?? item.previousElementSibling;
        drop(item);
        next?.querySelector<HTMLElement>("[data-remove]")?.focus();
      });

      list.prepend(item);
      list.hidden = false;
      clips.unshift({ item, audio, url });
      while (clips.length > MAX_CLIPS) drop(clips[clips.length - 1].item);

      if (autoplay) void audio.play()?.catch(() => {});

      void decode(blob)
        .then((buffer) => {
          const m = measure(buffer);
          const text = m
            ? fill(labels.clipLevels, {
                level: formatNumber(m.level, { decimals: 0 }).replace("-", "−"),
                peak: formatNumber(m.peak, { decimals: 0 }).replace("-", "−"),
              })
            : labels.clipEmpty;
          info.textContent += ` · ${text}`;
          wav.hidden = false;
          wav.addEventListener("click", () => {
            const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
              buffer.getChannelData(i),
            );
            const bytes = encodeWav(channels, buffer.sampleRate);
            const href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "audio/wav" }));
            const a = document.createElement("a");
            a.href = href;
            a.download = `mic-test-${n}.wav`;
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
          });
        })
        .catch(() => {
          // The original file still plays and downloads; only WAV needs decoding.
        });
    },
  };
}
