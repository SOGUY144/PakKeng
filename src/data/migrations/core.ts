import { corruptBackupKey, trySet, tryGet, type KeyValueStorage } from "../local/kv";
import { problem, type StorageProblem } from "../local/problems";
import { createSeed } from "../seed";
import type { Child, DemoDB, Plan, Session } from "../schema";

/**
 * Loading and migrating the core data (children, rounds, calibrations, rewards).
 *
 *  v1 lived under "nasal-trainer-demo:v1" ({ version: 1, … }). v2 lives under its own key, so:
 *   - v1 is never written again — it stays as a backup, and an old tab of the previous app keeps reading it
 *     instead of overwriting v2 with a fresh seed (which the v1 code does with data it does not recognise);
 *   - rolling the app back finds its v1 data where it left it.
 *  Nothing is ever removed: unreadable values are copied aside before a key is reused; values of a newer
 *  version are left alone; broken entries are kept in meta.invalid.
 */
export const SCHEMA_VERSION = 2;
export const CORE_KEY = "nasal-trainer-demo:v2";
export const LEGACY_KEY_V1 = "nasal-trainer-demo:v1";

/** Games added after the first release: switched on in a plan saved before they existed. */
const LATER_GAMES = ["kick", "tower", "train", "plane", "bakery"] as const;

/**
 * Repairs that v1 already applied on every load (kept as they were): games added later start switched on unless the
 * therapist set them; a call round played on the real device before the source split is labelled device.
 */
export function migrate(d: DemoDB): DemoDB {
  let out = d;
  const missing = (c: Child) => LATER_GAMES.some((id) => typeof (c.plan.games as Partial<Plan["games"]>)[id] !== "boolean");
  if (d.children.some(missing)) {
    out = {
      ...out,
      children: out.children.map((c) => {
        const g = c.plan.games as Partial<Plan["games"]>;
        return { ...c, plan: { ...c.plan, games: { runner: !!g.runner, balloon: !!g.balloon, frog: !!g.frog, kick: g.kick ?? true, tower: g.tower ?? true, train: g.train ?? true, plane: g.plane ?? true, bakery: g.bakery ?? true } } };
      }),
    };
  }
  if (d.sessions.some((s) => s.source === "demo" && s.call?.source === "device")) {
    out = { ...out, sessions: out.sessions.map((s) => (s.source === "demo" && s.call?.source === "device" ? { ...s, source: "device" as const } : s)) };
  }
  return out;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

function isChild(x: unknown): x is Child {
  return isObj(x) && typeof x.id === "string" && x.id !== "" && isObj(x.plan) && isObj((x.plan as Record<string, unknown>).games) && Array.isArray((x.plan as Record<string, unknown>).words);
}

function isSessionLike(x: unknown): x is Session {
  return isObj(x) && typeof x.id === "string" && typeof x.childId === "string" && typeof x.startedAt === "string" && typeof x.game === "string" && typeof x.attempts === "number";
}

type Parsed =
  | { kind: "ok"; db: DemoDB; invalid: number }
  | { kind: "v1"; db: DemoDB; invalid: number }
  | { kind: "newer"; version: number }
  | { kind: "corrupt" };

/** Read a stored core value: which version it is and whether it can be used. */
function parseCore(raw: string): Parsed {
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { kind: "corrupt" };
  }
  if (!isObj(o) || typeof o.version !== "number") return { kind: "corrupt" };
  if (o.version > SCHEMA_VERSION) return { kind: "newer", version: o.version };
  if (!Array.isArray(o.children) || !Array.isArray(o.sessions) || typeof o.activeChildId !== "string") return { kind: "corrupt" };
  const children = o.children.filter(isChild);
  if (children.length === 0) return { kind: "corrupt" };
  const sessions = o.sessions.filter(isSessionLike);
  const badChildren = o.children.filter((c) => !isChild(c));
  const badSessions = o.sessions.filter((s) => !isSessionLike(s));
  const prevInvalid = isObj(o.meta) && isObj(o.meta.invalid) ? (o.meta.invalid as { children?: unknown[]; sessions?: unknown[] }) : {};
  const invalid = { children: [...(prevInvalid.children ?? []), ...badChildren], sessions: [...(prevInvalid.sessions ?? []), ...badSessions] };
  const meta = isObj(o.meta) ? { ...(o.meta as DemoDB["meta"]) } : undefined;
  const db = {
    ...(o as unknown as DemoDB),
    children,
    sessions,
    calibrations: isObj(o.calibrations) ? (o.calibrations as DemoDB["calibrations"]) : {},
    activeChildId: children.some((c) => c.id === o.activeChildId) ? (o.activeChildId as string) : children[0].id,
  } as DemoDB;
  if (invalid.children.length + invalid.sessions.length > 0) db.meta = { ...meta, invalid };
  const count = badChildren.length + badSessions.length;
  return o.version === SCHEMA_VERSION ? { kind: "ok", db, invalid: count } : { kind: "v1", db, invalid: count };
}

/** v1 → v2: the legacy repairs, a source for every round, the version and a note of the migration. Pure. */
export function migrateV1ToV2(v1: DemoDB, now: Date): { db: DemoDB } {
  let repaired = 0;
  const sessions = v1.sessions.map((s) => {
    if (s.source === "sample" || s.source === "demo" || s.source === "device") return s;
    repaired += 1;
    return { ...s, source: s.id.startsWith("s-") ? ("sample" as const) : ("demo" as const) };
  });
  const m = migrate({ ...v1, sessions });
  return {
    db: {
      ...m,
      version: 2,
      meta: {
        ...m.meta,
        migratedFrom: { version: typeof v1.version === "number" ? v1.version : 1, key: LEGACY_KEY_V1, at: now.toISOString(), children: v1.children.length, sessions: v1.sessions.length, repairedSources: repaired },
      },
    },
  };
}

export interface CoreLoad {
  db: DemoDB;
  /** What went wrong, if anything (shown to the user; never a crash). */
  problem: StorageProblem | null;
  /** False: this session must not write the core key (nothing to write to, newer data, or an un-copied corrupt value). */
  writable: boolean;
}

/**
 * Load the core data from storage, migrating v1 when there is no v2 yet. With `write` (page load) the result is
 * written under the v2 key when that is safe; without it (another tab changed storage) nothing is written.
 */
export function loadCore(storage: KeyValueStorage | null, now: Date, write = true): CoreLoad {
  const seed = () => createSeed(now);
  if (!storage) return { db: seed(), problem: problem.unavailable(CORE_KEY), writable: false };
  const raw2 = tryGet(storage, CORE_KEY);
  if (raw2 === undefined) return { db: seed(), problem: problem.unavailable(CORE_KEY), writable: false };

  const save = (db: DemoDB, p: StorageProblem | null): CoreLoad => {
    if (write && !trySet(storage, CORE_KEY, JSON.stringify(db))) return { db, problem: p ?? problem.writeFailed(CORE_KEY), writable: true };
    return { db, problem: p, writable: true };
  };

  /** The v1 data, migrated, if it is there and readable. */
  const fromLegacy = (): { db: DemoDB; invalid: number } | "absent" | "unreadable" => {
    const raw1 = tryGet(storage, LEGACY_KEY_V1);
    if (raw1 === null || raw1 === undefined) return "absent";
    const p = parseCore(raw1);
    if (p.kind !== "v1" && p.kind !== "ok") return "unreadable";
    return { db: p.kind === "v1" ? migrateV1ToV2(p.db, now).db : p.db, invalid: p.invalid };
  };

  if (raw2 !== null) {
    const p = parseCore(raw2);
    if (p.kind === "ok") return { db: p.db, problem: p.invalid > 0 ? problem.invalidEntries(CORE_KEY, p.invalid) : null, writable: true };
    if (p.kind === "v1") return save(migrateV1ToV2(p.db, now).db, null);
    if (p.kind === "newer") return { db: seed(), problem: problem.newerVersion(CORE_KEY, p.version), writable: false };
    // unreadable v2: copy it aside first; without a copy, never write over it
    const backup = corruptBackupKey(CORE_KEY, now);
    if (!write || !trySet(storage, backup, raw2)) {
      const legacy = fromLegacy();
      return { db: typeof legacy === "object" ? legacy.db : seed(), problem: problem.corrupt(CORE_KEY, null, null), writable: false };
    }
    const legacy = fromLegacy();
    return save(typeof legacy === "object" ? legacy.db : seed(), problem.corrupt(CORE_KEY, backup, typeof legacy === "object" ? LEGACY_KEY_V1 : null));
  }

  const legacy = fromLegacy();
  if (legacy === "absent") return save(seed(), null);
  if (legacy === "unreadable") return save(seed(), problem.legacyUnreadable(LEGACY_KEY_V1));
  return save(legacy.db, legacy.invalid > 0 ? problem.invalidEntries(LEGACY_KEY_V1, legacy.invalid) : null);
}
