import { useSyncExternalStore } from "react";
import { attemptsByChild, subscribeAttempts } from "../data/attempts";
import { lessonTriesToday } from "../data/lessonToday";
import type { DataSource } from "../data/sources";

/** Today's tries in the lesson "ครูพาพูด" for one child and one signal source; follows the attempt log. */
export function useLessonTries(childId: string, source: DataSource): number {
  return useSyncExternalStore(subscribeAttempts, () => lessonTriesToday(attemptsByChild(childId, source), { childId, source, now: new Date() }));
}
