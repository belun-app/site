/**
 * Storage of the timer. Settings, tasks and the log live in localStorage and outlast the tab;
 * the running phase lives in sessionStorage, so a reload goes on and a new tab starts fresh.
 * An embedded widget keeps nothing: in a third-party iframe storage is partitioned or off.
 */
const canSave = () => !document.documentElement.hasAttribute("data-embed");

export const KEYS = {
  settings: "belun_pomodoro_settings",
  tasks: "belun_pomodoro_tasks",
  chosen: "belun_pomodoro_task",
  log: "belun_pomodoro_log",
  run: "belun_pomodoro_run",
} as const;

type Kind = "localStorage" | "sessionStorage";

export function readStore(key: string, kind: Kind = "localStorage"): string | null {
  if (!canSave()) return null;
  try {
    return window[kind].getItem(key);
  } catch {
    return null; // Cookies and site data blocked.
  }
}

/** `value` null removes the record. */
export function writeStore(key: string, value: string | null, kind: Kind = "localStorage"): void {
  if (!canSave()) return;
  try {
    if (value === null) window[kind].removeItem(key);
    else window[kind].setItem(key, value);
  } catch {
    // Private mode or a full quota: the timer works, it just is not saved.
  }
}

export function download(text: string, filename: string, type: string, bom = false): void {
  // The byte-order mark makes Excel read a CSV as UTF-8.
  const blob = new Blob(bom ? ["﻿", text] : [text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
