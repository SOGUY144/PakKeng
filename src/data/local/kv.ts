/**
 * The little of `localStorage` the data layer needs, so every store can run on the browser's storage, on an in-memory
 * stand-in (tests, private mode) or later on something else (IndexedDB, a native wrapper) without changing callers.
 */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * The browser's localStorage, or null when there is none or it refuses access (some private modes, blocked
 * site data). Callers then keep data in memory and say so — they never pretend it was saved.
 */
export function browserStorage(): KeyValueStorage | null {
  try {
    const ls = (globalThis as { localStorage?: KeyValueStorage }).localStorage;
    if (!ls || typeof ls.getItem !== "function") return null;
    ls.getItem("nasal-trainer-demo:probe");
    return ls;
  } catch {
    return null;
  }
}

/** An Error that looks like the browser's quota error (name "QuotaExceededError"). */
export function quotaError(): Error {
  const e = new Error("The quota has been exceeded.");
  e.name = "QuotaExceededError";
  return e;
}

export interface MemoryStorage extends KeyValueStorage {
  /** Everything stored, as plain strings (what a browser would keep). */
  snapshot(): Record<string, string>;
  keys(): string[];
}

/**
 * In-memory storage. `quotaChars` makes writes fail like a full browser storage once the total size (keys + values)
 * would go past it; `failWrites` makes every write fail (blocked storage).
 */
export function memoryStorage(seed: Record<string, string> = {}, opts: { quotaChars?: number; failWrites?: boolean } = {}): MemoryStorage {
  const m = new Map<string, string>(Object.entries(seed));
  const size = () => [...m.entries()].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    getItem: (k) => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k, v) => {
      if (opts.failWrites) throw quotaError();
      const value = String(v);
      if (opts.quotaChars !== undefined) {
        const next = size() - (m.has(k) ? k.length + (m.get(k) as string).length : 0) + k.length + value.length;
        if (next > opts.quotaChars) throw quotaError();
      }
      m.set(k, value);
    },
    removeItem: (k) => {
      m.delete(k);
    },
    snapshot: () => Object.fromEntries(m.entries()),
    keys: () => [...m.keys()],
  };
}

/** Write without throwing: true when the value reached the storage. */
export function trySet(storage: KeyValueStorage | null, key: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Read without throwing: undefined when the storage itself failed (null = nothing stored under the key). */
export function tryGet(storage: KeyValueStorage, key: string): string | null | undefined {
  try {
    return storage.getItem(key);
  } catch {
    return undefined;
  }
}

/** Where an unreadable value is copied before anything new is written under its key. */
export function corruptBackupKey(key: string, now: Date): string {
  return `${key}:corrupt:${now.toISOString()}`;
}
