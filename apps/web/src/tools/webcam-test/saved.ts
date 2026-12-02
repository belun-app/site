/**
 * Saved readings: one row per press, with a small picture, so two cameras, two modes or the same
 * room with and without a lamp can be compared. Kept in memory only, gone with the page.
 */

export interface SavedReading {
  /** PNG or JPEG data URL of a small frame; empty when there was none */
  picture: string;
  camera: string;
  resolution: string;
  fps: string;
  light: string;
  noise: string;
  verdict: string;
}

export interface SavedElements {
  wrap: HTMLElement | null;
  body: HTMLElement | null;
}

/** Older rows give way to newer ones. */
const MAX_ROWS = 6;

export function createSavedReadings(
  el: SavedElements,
  labels: { remove: string },
): { add(reading: SavedReading): void } {
  const refresh = (): void => {
    el.wrap?.classList.toggle("hidden", !el.body?.childElementCount);
  };

  return {
    add(reading) {
      if (!el.body) return;
      const row = document.createElement("tr");
      row.className = "border-t border-zinc-200 dark:border-zinc-800 align-top";
      const picture = document.createElement("td");
      picture.className = "py-2 pr-4";
      if (reading.picture) {
        const img = document.createElement("img");
        img.src = reading.picture;
        img.alt = "";
        img.width = 128;
        img.className = "w-32 max-w-none rounded-lg";
        picture.append(img);
      }
      row.append(picture);
      for (const text of [
        reading.camera,
        reading.resolution,
        reading.fps,
        reading.light,
        reading.noise,
        reading.verdict,
      ]) {
        const cell = document.createElement("td");
        cell.className = "py-2 pr-4";
        cell.textContent = text;
        row.append(cell);
      }
      const last = document.createElement("td");
      last.className = "py-1";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "min-h-11 min-w-11 rounded-lg text-zinc-500 hover:text-red-600";
      remove.textContent = "×";
      remove.setAttribute("aria-label", labels.remove);
      remove.addEventListener("click", () => {
        row.remove();
        refresh();
      });
      last.append(remove);
      row.append(last);
      el.body.append(row);
      while (el.body.childElementCount > MAX_ROWS) el.body.firstElementChild?.remove();
      refresh();
    },
  };
}
