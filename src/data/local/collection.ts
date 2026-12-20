import { corruptBackupKey, trySet, tryGet, type KeyValueStorage } from "./kv";
import { problem, type StorageProblem } from "./problems";

/**
 * One table of records kept under one storage key, as `{ version, items, invalid? }`.
 *
 * Rules (shared by attempts, alerts, monthly plans and the sync outbox):
 *  - ids are stable: inserting a record whose id is already there changes nothing (saving twice never duplicates);
 *  - an unreadable value is copied to `<key>:corrupt:<time>` before anything is written under the key; if the copy
 *    fails, the collection stays read-only in memory rather than overwrite the only copy;
 *  - a value written by a newer app version is never overwritten (read-only);
 *  - records that fail validation are kept in `invalid` (written back as they were), never silently dropped;
 *  - a failed write keeps the data in memory, reports it, and is retried with the next write.
 */
export interface Envelope<T> {
  version: number;
  items: T[];
  invalid?: unknown[];
}

export interface CollectionStatus {
  /** The last write reached the storage (false: memory only for now). */
  persisted: boolean;
  /** True when this collection will not write (no storage, newer data, or an unreadable value it could not back up). */
  readOnly: boolean;
  problem: StorageProblem | null;
}

export interface Collection<T extends { id: string }> {
  readonly key: string;
  all(): readonly T[];
  get(id: string): T | undefined;
  /** Add if the id is new. Returns "duplicate" (and changes nothing) when a record with that id exists. */
  insert(item: T): "added" | "duplicate";
  /** Add or replace by id. */
  put(item: T): "added" | "updated";
  /** Change one record by id (no-op when absent). Returns the new record. */
  update(id: string, f: (cur: T) => T): T | undefined;
  removeWhere(pred: (item: T) => boolean): number;
  subscribe(listener: () => void): () => void;
  status(): CollectionStatus;
  /** Read the storage again (another tab changed it). Never writes. */
  reload(): void;
  /** Records kept aside because they failed validation. */
  invalid(): readonly unknown[];
}

export interface CollectionOptions<T> {
  key: string;
  version: number;
  storage: KeyValueStorage | null;
  isItem: (x: unknown) => x is T;
  now?: () => Date;
}

interface Loaded<T> {
  items: T[];
  invalid: unknown[];
  readOnly: boolean;
  problem: StorageProblem | null;
}

function isEnvelope(x: unknown): x is Envelope<unknown> {
  if (!x || typeof x !== "object") return false;
  const o = x as Partial<Envelope<unknown>>;
  return typeof o.version === "number" && Array.isArray(o.items) && (o.invalid === undefined || Array.isArray(o.invalid));
}

function load<T>(opts: CollectionOptions<T>, mayWrite: boolean): Loaded<T> {
  const { storage, key } = opts;
  if (!storage) return { items: [], invalid: [], readOnly: true, problem: problem.unavailable(key) };
  const raw = tryGet(storage, key);
  if (raw === undefined) return { items: [], invalid: [], readOnly: true, problem: problem.unavailable(key) };
  if (raw === null) return { items: [], invalid: [], readOnly: false, problem: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  if (!isEnvelope(parsed)) {
    // keep the unreadable value: copy it aside first; only then may this key be written again
    const backup = corruptBackupKey(key, (opts.now ?? (() => new Date()))());
    const copied = mayWrite ? trySet(storage, backup, raw) : false;
    return { items: [], invalid: [], readOnly: !copied, problem: problem.corrupt(key, copied ? backup : null, null) };
  }
  const items: T[] = [];
  const invalid: unknown[] = [...(parsed.invalid ?? [])];
  for (const x of parsed.items) (opts.isItem(x) ? items : invalid).push(x as T);
  if (parsed.version > opts.version) return { items, invalid, readOnly: true, problem: problem.newerVersion(key, parsed.version) };
  return { items, invalid, readOnly: false, problem: invalid.length > 0 ? problem.invalidEntries(key, invalid.length) : null };
}

export function createCollection<T extends { id: string }>(opts: CollectionOptions<T>): Collection<T> {
  const listeners = new Set<() => void>();
  let state = load(opts, true);
  let items = state.items;
  let persisted = !state.readOnly;
  let currentProblem = state.problem;

  const emit = () => {
    for (const l of listeners) l();
  };

  const persist = () => {
    if (state.readOnly) {
      persisted = false;
      return;
    }
    const env: Envelope<T> = { version: opts.version, items };
    if (state.invalid.length > 0) env.invalid = state.invalid;
    if (trySet(opts.storage, opts.key, JSON.stringify(env))) {
      persisted = true;
      if (currentProblem?.kind === "write-failed") currentProblem = null;
    } else {
      persisted = false;
      currentProblem = problem.writeFailed(opts.key);
    }
  };

  const commit = (next: T[]) => {
    items = next;
    persist();
    emit();
  };

  return {
    key: opts.key,
    all: () => items,
    get: (id) => items.find((x) => x.id === id),
    insert(item) {
      if (items.some((x) => x.id === item.id)) return "duplicate";
      commit([...items, item]);
      return "added";
    },
    put(item) {
      const i = items.findIndex((x) => x.id === item.id);
      if (i < 0) {
        commit([...items, item]);
        return "added";
      }
      const next = items.slice();
      next[i] = item;
      commit(next);
      return "updated";
    },
    update(id, f) {
      const i = items.findIndex((x) => x.id === id);
      if (i < 0) return undefined;
      const next = items.slice();
      next[i] = f(items[i]);
      commit(next);
      return next[i];
    },
    removeWhere(pred) {
      const next = items.filter((x) => !pred(x));
      const removed = items.length - next.length;
      if (removed > 0) commit(next);
      return removed;
    },
    subscribe(l) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    status: () => ({ persisted, readOnly: state.readOnly, problem: currentProblem }),
    reload() {
      state = load(opts, false);
      items = state.items;
      currentProblem = state.problem;
      emit();
    },
    invalid: () => state.invalid,
  };
}

/** A collection created on first use (so importing a module never touches storage). */
export function lazyCollection<T extends { id: string }>(make: () => Collection<T>): () => Collection<T> {
  let c: Collection<T> | null = null;
  return () => {
    if (!c) {
      c = make();
      const made = c;
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("storage", (e) => {
          if (e.key === made.key) made.reload();
        });
      }
    }
    return c;
  };
}
