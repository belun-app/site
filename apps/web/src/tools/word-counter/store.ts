/** localStorage that never throws: in private mode or with a full quota nothing is kept. */
export function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not kept.
  }
}

export function lsRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** A stored JSON value; null when there is none or it is broken. */
export function lsGetJson(key: string): unknown {
  const raw = lsGet(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    lsRemove(key);
    return null;
  }
}

export function lsSetJson(key: string, value: unknown): void {
  lsSet(key, JSON.stringify(value));
}
