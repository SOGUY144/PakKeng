import type { AlertRecord } from "./alerts/types";
import type { AttemptRecord } from "./attempts/types";
import type { Session } from "./schema";
import type { DataSource } from "./sources";
import { localDay, mondayOf, nextMondayOf } from "./weeks";

/**
 * The weekly review of one child (brief 4.9 "สรุปรายสัปดาห์ที่หมอดูจบได้ภายใน 5 นาทีต่อเด็ก") — a data model only.
 * Small on purpose: one headline, four numbers, the week's alerts and at most 5 clips. One source, never mixed.
 */
export const MAX_CLIPS = 5;

/** A clip picked for the therapist (picking is the lesson flow's job, #6); only references are kept here. */
export interface ClipRef {
  attemptId: string;
  audioRef: string;
  /** Why it was picked, e.g. "ไม่เหมือนตัวอย่าง" — shown next to the clip. */
  why?: string;
}

export interface ProbeHeadline {
  kind: "probe";
  /** Tries of the weekly probe (untrained words, no visual cue — brief 4.7). */
  attempts: number;
  usable: number;
  passed: number;
  /** passed ÷ usable. */
  passRate: number | null;
  meanNasalance: number | null;
  items: number;
  text: string;
}

export interface NoProbeHeadline {
  kind: "no-probe";
  text: string;
}

export interface WeeklySummary {
  childId: string;
  source: DataSource;
  /** Monday 00:00 local and the next Monday (exclusive). */
  weekStart: string;
  weekEnd: string;
  /** The main number of the dashboard: this week's probe result. */
  headline: ProbeHeadline | NoProbeHeadline;
  /** Practice tries with a usable signal (probe tries are counted in the headline, not here) vs the goal. */
  attempts: { count: number; goalPerDay: number | null; goalWeek: number | null; ratio: number | null; byDay: { day: string; count: number }[] };
  passRate: { passed: number; judged: number; rate: number | null };
  parentRating: { rated: number; same: number; rate: number | null };
  /** Days with a usable practice try or, when the rounds are handed over, a saved round: as on the other screens. */
  practiceDays: number;
  alerts: AlertRecord[];
  /** Tries whose signal was not usable (device trouble, not the child) and days the daily check failed. */
  dataQuality: { unusable: number; checkFailedDays: string[] };
  clips: ClipRef[];
  /** Clips handed over but not shown: over the limit of 5, or not a try of this child/week/source. */
  clipsLeftOut: number;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export function buildWeeklySummary(input: {
  childId: string;
  source: DataSource;
  weekOf: Date;
  attempts: readonly AttemptRecord[];
  alerts: readonly AlertRecord[];
  /** Saved game rounds: they only add practice days here. */
  sessions?: readonly Session[];
  dailyGoal?: number | null;
  clips?: readonly ClipRef[];
}): WeeklySummary {
  const start = mondayOf(input.weekOf);
  const end = nextMondayOf(input.weekOf);
  const inWeek = (iso: string) => {
    const t = Date.parse(iso);
    return t >= start.getTime() && t < end.getTime();
  };
  const mine = input.attempts.filter((a) => a.childId === input.childId && a.source === input.source && inWeek(a.startedAt));
  const probe = mine.filter((a) => a.probe);
  const practice = mine.filter((a) => !a.probe);
  const usable = practice.filter((a) => a.pass.usable);

  let headline: WeeklySummary["headline"];
  if (probe.length === 0) {
    headline = { kind: "no-probe", text: "สัปดาห์นี้ยังไม่มีรอบทดสอบ (คำที่ไม่ได้ฝึก ไม่มีภาพช่วย)" };
  } else {
    const pu = probe.filter((a) => a.pass.usable);
    const passed = pu.filter((a) => a.pass.passed).length;
    const nas = pu.map((a) => a.nasalance).filter((v): v is number => v !== null);
    const passRate = pu.length > 0 ? passed / pu.length : null;
    const meanNasalance = nas.length > 0 ? r1(nas.reduce((s, v) => s + v, 0) / nas.length) : null;
    headline = {
      kind: "probe",
      attempts: probe.length,
      usable: pu.length,
      passed,
      passRate,
      meanNasalance,
      items: new Set(probe.map((a) => a.itemId)).size,
      text: `รอบทดสอบประจำสัปดาห์: ผ่าน ${passed}/${pu.length} ครั้ง${passRate === null ? "" : ` (${Math.round(passRate * 100)}%)`} · nasalance เฉลี่ย ${meanNasalance === null ? "—" : `${meanNasalance}%`}`,
    };
  }

  const days = new Map<string, number>();
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) days.set(localDay(d), 0);
  for (const a of usable) {
    const k = localDay(new Date(a.startedAt));
    days.set(k, (days.get(k) ?? 0) + 1);
  }
  const practiced = new Set([...days].filter(([, count]) => count > 0).map(([day]) => day));
  for (const s of input.sessions ?? []) if (s.childId === input.childId && s.source === input.source && inWeek(s.startedAt)) practiced.add(localDay(new Date(s.startedAt)));
  const goalPerDay = typeof input.dailyGoal === "number" && input.dailyGoal > 0 ? input.dailyGoal : null;
  const goalWeek = goalPerDay === null ? null : goalPerDay * 7;

  const passed = usable.filter((a) => a.pass.passed).length;
  const rated = practice.filter((a) => a.parentRating !== null);
  const same = rated.filter((a) => a.parentRating === "same").length;

  const weekIds = new Set(mine.map((a) => a.id));
  const offered = input.clips ?? [];
  const valid = offered.filter((c, i) => weekIds.has(c.attemptId) && typeof c.audioRef === "string" && c.audioRef !== "" && offered.findIndex((x) => x.attemptId === c.attemptId) === i);
  const clips = valid.slice(0, MAX_CLIPS);

  return {
    childId: input.childId,
    source: input.source,
    weekStart: start.toISOString(),
    weekEnd: end.toISOString(),
    headline,
    attempts: { count: usable.length, goalPerDay, goalWeek, ratio: goalWeek === null ? null : usable.length / goalWeek, byDay: [...days.entries()].map(([day, count]) => ({ day, count })) },
    passRate: { passed, judged: usable.length, rate: usable.length > 0 ? passed / usable.length : null },
    parentRating: { rated: rated.length, same, rate: rated.length > 0 ? same / rated.length : null },
    practiceDays: practiced.size,
    alerts: input.alerts.filter((a) => a.childId === input.childId && a.source === input.source && inWeek(a.at)).sort((a, b) => b.at.localeCompare(a.at)),
    dataQuality: {
      unusable: practice.length - usable.length + (probe.length - probe.filter((a) => a.pass.usable).length),
      checkFailedDays: [...new Set([...mine.filter((a) => a.dailyCheck === "fail").map((a) => localDay(new Date(a.startedAt))), ...input.alerts.filter((a) => a.kind === "daily-check-failed" && a.childId === input.childId && a.source === input.source && inWeek(a.at)).map((a) => a.day)])].sort(),
    },
    clips,
    clipsLeftOut: offered.length - clips.length,
  };
}
