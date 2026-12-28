import { LESSON_DEFAULTS } from "../lesson/session/lessonSession";
import type { AttemptRecord } from "./attempts/types";
import { isSameDay } from "./format";
import type { DataSource } from "./sources";

/**
 * The "วันนี้" card on the child's Home: how many times the child has spoken today in the lesson "ครูพาพูด", as
 * 3 sets of 8 dots (decisions 4, 5 and 17 in design/README.md).
 *
 * It counts what the lesson itself counts toward its sets (LessonSession.onCapture): every try with a usable signal,
 * whatever the result and whether or not an adult rated it. An unusable signal is not a try, and is never shown as
 * one that went badly. Two differences from the bar inside the lesson are on purpose: the lesson starts again at
 * set 1 each time it is opened while this adds up the whole day, and a set there can take a try or two more than 8.
 */
export function lessonTriesToday(attempts: readonly AttemptRecord[], q: { childId: string; source: DataSource; now: Date }): number {
  return lessonTries(attempts, q.childId).filter((a) => a.source === q.source && isSameDay(new Date(a.startedAt), q.now)).length;
}

/** What practice days and island rewards need to know of a try in the lesson: whose, which signal, when. Never its result. */
export type LessonTry = Pick<AttemptRecord, "childId" | "source" | "startedAt">;

/** The tries that count (see above), of every child or of one. The same rule everywhere: dots, practice days, rewards. */
export function lessonTries<T extends AttemptRecord>(attempts: readonly T[], childId?: string): T[] {
  return attempts.filter((a) => (childId === undefined || a.childId === childId) && a.lessonId !== null && !a.probe && a.pass.usable);
}

export interface LessonDaySet {
  filled: number;
  /** now = the set the next try goes to. */
  state: "done" | "now" | "later";
}

export interface LessonDay {
  setSize: number;
  goal: number;
  /** Tries shown to the child: never more than the goal. */
  spoken: number;
  complete: boolean;
  sets: LessonDaySet[];
}

export function lessonDay(tries: number, plan: { setSize: number; setsPerDay: number } = LESSON_DEFAULTS): LessonDay {
  const { setSize, setsPerDay } = plan;
  const goal = setSize * setsPerDay;
  const spoken = Math.min(goal, Math.max(0, tries));
  const now = Math.floor(spoken / setSize);
  return {
    setSize,
    goal,
    spoken,
    complete: spoken >= goal,
    sets: Array.from({ length: setsPerDay }, (_, i) => ({
      filled: Math.min(setSize, Math.max(0, spoken - i * setSize)),
      state: i < now ? "done" : i === now ? "now" : "later",
    })),
  };
}
