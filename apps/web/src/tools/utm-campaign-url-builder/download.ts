/** Saves a blob as a file. The URL lives long enough for iOS Safari to read it. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** CSV with a byte-order mark, so Excel reads it as UTF-8. */
export function saveText(text: string, name: string): void {
  saveBlob(new Blob(["﻿", text], { type: "text/csv;charset=utf-8" }), name);
}
