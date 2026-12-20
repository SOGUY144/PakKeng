/**
 * Weekly clip pick (brief 4.5): every attempt is recorded, but the therapist gets at most 5 clips per child per week.
 *
 * Priorities (prototype default order — the therapist may change it):
 *   1. firstAttemptNewWord — the first few attempts at a word that was newly opened for home practice
 *   2. parentNotLike       — the parent pressed "ไม่เหมือนตัวอย่าง" (and the word was not accepted anyway)
 *   3. nearThreshold       — nasalance within a few points of the therapist's bound (pass or not: the edge cases)
 *   4. stepBack            — the attempt that moved the child back to an easier item
 *   5. control             — one random clip, preferably one that matched nothing above (calibrates the ear)
 * Slots 1–4 are filled round-robin over the priorities (each kind gets a turn while slots remain), preferring a word
 * not picked yet; the last slot is the control. Only records with audio can be picked; flagged records without audio
 * are counted. Unusable attempts (too quiet, clipped, lost) are never "near the threshold". Mock (demo) records are
 * left out unless asked for. Deterministic: same records (in any order) + same seed → same picks.
 */
import { mulberry32 } from "./random";
import type { AttemptRecord } from "./types";

export type ClipReason = "firstAttemptNewWord" | "parentNotLike" | "nearThreshold" | "stepBack" | "control";

/** Order of the priority slots. */
export const CLIP_PRIORITY: readonly Exclude<ClipReason, "control">[] = ["firstAttemptNewWord", "parentNotLike", "nearThreshold", "stepBack"];

/** Labels for the therapist's dashboard (Thai). */
export const CLIP_REASON_LABEL: Record<ClipReason, string> = {
  firstAttemptNewWord: "ครั้งแรก ๆ ของคำที่เพิ่งเปิดให้ฝึกที่บ้าน",
  parentNotLike: "ผู้ปกครองกด “ไม่เหมือนตัวอย่าง”",
  nearThreshold: "ค่าใกล้เกณฑ์",
  stepBack: "ครั้งที่ทำให้ถอยไปคำที่ง่ายกว่า",
  control: "คลิปสุ่มไว้เทียบ",
};

/** The fields of an attempt record the pick needs (#8 may store more). */
export type ClipSource = Pick<
  AttemptRecord,
  "id" | "childId" | "source" | "itemId" | "startedAt" | "audioRef" | "rating" | "nasalance" | "loudEnough" | "threshold" | "stepBack" | "outcome"
> & { pass: Pick<AttemptRecord["pass"], "word"> };

export interface WeeklyClipOptions {
  seed: number;
  /** Only this child's records (the pick is per child). */
  childId?: string;
  /** Only records with from ≤ startedAt < to (ISO). */
  week?: { from: string; to: string };
  /**
   * itemId → ISO time the word was opened for home practice (from the level gate's approvals). Ranks of the "first
   * attempts" are counted over ALL the records given (before the week filter), so pass the child's earlier records too
   * if the word may have been practised before this week.
   */
  newlyOpened?: Readonly<Record<string, string>>;
  /** How many attempts after the opening count as "first attempts". Default 3. */
  firstAttemptsPerItem?: number;
  /** Nasalance points from a bound that count as "near". Default 5. */
  nearMargin?: number;
  /** Clips wanted; never more than 5. Default 5. */
  max?: number;
  /** Include mock (demo-mode) records. Default false: the therapist hears device recordings only. */
  includeMock?: boolean;
}

export interface PickedClip {
  recordId: string;
  itemId: string;
  audioRef: string;
  startedAt: string;
  reason: ClipReason;
  /** Other priorities this clip also matches. */
  alsoMatches: ClipReason[];
}

export interface WeeklyClipPick {
  clips: PickedClip[];
  /** Records that matched a priority but have no audio (the therapist could not have heard them). */
  flaggedWithoutAudio: number;
  /** Records looked at after the week/child filters. */
  considered: number;
}

export const MAX_WEEKLY_CLIPS = 5;

const time = (iso: string): number => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
};
const hasAudio = (r: ClipSource): boolean => typeof r.audioRef === "string" && r.audioRef.length > 0;
const chronological = (a: ClipSource, b: ClipSource) => time(a.startedAt) - time(b.startedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const newestFirst = (a: ClipSource, b: ClipSource) => chronological(b, a);

/** Distance (nasalance points) to the nearest bound, or null when the attempt cannot be judged. */
function boundDistance(r: ClipSource): number | null {
  if (r.outcome === "unusable" || !r.loudEnough || r.nasalance === null || !Number.isFinite(r.nasalance)) return null;
  const d = [Math.abs(r.nasalance - r.threshold.maxNasalance)];
  if (r.threshold.minNasalance !== undefined) d.push(Math.abs(r.nasalance - r.threshold.minNasalance));
  return Math.min(...d);
}

export function pickWeeklyClips(records: readonly ClipSource[], opts: WeeklyClipOptions): WeeklyClipPick {
  const cap = Math.max(0, Math.min(MAX_WEEKLY_CLIPS, Math.floor(opts.max ?? MAX_WEEKLY_CLIPS)));
  const margin = opts.nearMargin ?? 5;
  const firstN = Math.max(1, Math.floor(opts.firstAttemptsPerItem ?? 3));
  const from = opts.week ? time(opts.week.from) : -Infinity;
  const to = opts.week ? time(opts.week.to) : Infinity;

  const history = records
    .filter((r) => (opts.childId === undefined || r.childId === opts.childId) && (opts.includeMock || r.source === "device"))
    .sort(chronological);
  const list = history.filter((r) => time(r.startedAt) >= from && time(r.startedAt) < to);

  // 1. first attempts at/after each newly opened word's opening, ranked over the whole history given (not just this
  //    week), so a word opened weeks ago does not get "first attempts" again every week
  const firstRank = new Map<string, number>();
  for (const [itemId, openedAt] of Object.entries(opts.newlyOpened ?? {})) {
    history
      .filter((r) => r.itemId === itemId && time(r.startedAt) >= time(openedAt))
      .slice(0, firstN)
      .forEach((r, i) => firstRank.set(r.id, i));
  }
  const near = new Map<string, number>();
  for (const r of list) {
    const d = boundDistance(r);
    if (d !== null && d <= margin) near.set(r.id, d);
  }

  const matches = (r: ClipSource): Exclude<ClipReason, "control">[] =>
    CLIP_PRIORITY.filter((reason) => {
      switch (reason) {
        case "firstAttemptNewWord":
          return firstRank.has(r.id);
        case "parentNotLike":
          return r.rating === "notLike" && r.pass.word === false; // a dropped ล/ร that was accepted is not a not-like
        case "nearThreshold":
          return near.has(r.id);
        case "stepBack":
          return r.stepBack;
      }
    });

  const reasonsOf = new Map(list.map((r) => [r.id, matches(r)]));
  const flaggedWithoutAudio = list.filter((r) => !hasAudio(r) && (reasonsOf.get(r.id)?.length ?? 0) > 0).length;
  const withAudio = list.filter(hasAudio);

  const queues: Record<Exclude<ClipReason, "control">, ClipSource[]> = {
    firstAttemptNewWord: withAudio
      .filter((r) => firstRank.has(r.id))
      .sort((a, b) => (firstRank.get(a.id) ?? 0) - (firstRank.get(b.id) ?? 0) || chronological(a, b)),
    parentNotLike: withAudio.filter((r) => reasonsOf.get(r.id)?.includes("parentNotLike")).sort(newestFirst),
    nearThreshold: withAudio.filter((r) => near.has(r.id)).sort((a, b) => (near.get(a.id) ?? 0) - (near.get(b.id) ?? 0) || newestFirst(a, b)),
    stepBack: withAudio.filter((r) => r.stepBack).sort(newestFirst),
  };

  const picked: PickedClip[] = [];
  const pickedIds = new Set<string>();
  const pickedItems = new Set<string>();
  const take = (r: ClipSource, reason: ClipReason) => {
    pickedIds.add(r.id);
    pickedItems.add(r.itemId);
    const all = reasonsOf.get(r.id) ?? [];
    picked.push({ recordId: r.id, itemId: r.itemId, audioRef: r.audioRef as string, startedAt: r.startedAt, reason, alsoMatches: all.filter((x) => x !== reason) });
  };

  // Priority slots, round-robin; keep the last slot for the control when there are at least 2 slots.
  const prioritySlots = cap >= 2 ? cap - 1 : cap;
  let progressed = true;
  while (picked.length < prioritySlots && progressed) {
    progressed = false;
    for (const reason of CLIP_PRIORITY) {
      if (picked.length >= prioritySlots) break;
      const open = queues[reason].filter((r) => !pickedIds.has(r.id));
      const next = open.find((r) => !pickedItems.has(r.itemId)) ?? open[0];
      if (next) {
        take(next, reason);
        progressed = true;
      }
    }
  }

  // One random control: from clips that matched nothing if any are left, else from any clip left.
  if (picked.length < cap) {
    const left = withAudio.filter((r) => !pickedIds.has(r.id));
    const plain = left.filter((r) => (reasonsOf.get(r.id)?.length ?? 0) === 0);
    const pool = plain.length > 0 ? plain : left;
    if (pool.length > 0) take(pool[Math.floor(mulberry32(opts.seed)() * pool.length)], "control");
  }

  return { clips: picked, flaggedWithoutAudio, considered: list.length };
}
