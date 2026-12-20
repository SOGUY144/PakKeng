/**
 * Child-facing Thai copy for the lesson ladder. Rules (brief 4.4, 4.7 and the project rules):
 * - never "ผิด"; a step back is "let's try this one first", not a failure;
 * - the week count only ever counts what was done — no "x/7", no days left, no streak that breaks or resets;
 * - goals are spoken attempts ("ครั้ง"), never minutes or stars.
 */
import type { DailyProgress } from "./schedule";

/** Words that would blame the child or make a missed day feel like a loss. Tests keep every string clear of them. */
export const GUILT_PATTERN = /ผิด|ขาด|หาย|พลาด|เสียดาย|แพ้|ไม่ได้|ลืม|เริ่มใหม่|รีเซ็ต|ทำไม|ไม่ผ่าน|หลุด|streak/i;

/** "สัปดาห์นี้ฝึกแล้ว 3 วัน" — days of this week with at least one round. 0 is an invitation. */
export function weekPracticeCopy(daysThisWeek: number): string {
  const d = Number.isFinite(daysThisWeek) ? Math.min(7, Math.max(0, Math.floor(daysThisWeek))) : 0;
  return d === 0 ? "สัปดาห์นี้มาฝึกด้วยกันนะ" : `สัปดาห์นี้ฝึกแล้ว ${d} วัน`;
}

/** "วันนี้พูดแล้ว 12 ครั้ง" → "วันนี้พูดครบ 30 ครั้งแล้ว". */
export function dailyGoalCopy(p: DailyProgress): string {
  return p.complete ? `วันนี้พูดครบ ${p.goal} ครั้งแล้ว` : `วันนี้พูดแล้ว ${p.done} ครั้ง`;
}

/** After a returning child's first round — whatever the gap, it is never mentioned. */
export const WELCOME_BACK_COPY = "ดีใจที่ได้ฝึกด้วยกันอีก";
/** The reward moment, only after a full set. */
export const SET_DONE_COPY = "พูดครบชุดแล้ว เก่งมาก";
/** When the lesson steps back one rung (easierItem). */
export const EASIER_STEP_COPY = "มาลองแบบนี้กันก่อนนะ";
/** Start of the weekly probe (no picture help). */
export const PROBE_INTRO_COPY = "วันนี้มีคำใหม่มาให้ลองพูด";

export const ALL_CHILD_COPY: readonly string[] = [WELCOME_BACK_COPY, SET_DONE_COPY, EASIER_STEP_COPY, PROBE_INTRO_COPY];
