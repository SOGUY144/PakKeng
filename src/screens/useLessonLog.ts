import { useMemo, useSyncExternalStore } from "react";
import { subscribeAttempts } from "../data/attempts";
import type { AttemptRecord } from "../data/attempts/types";
import { lessonTries } from "../data/lessonToday";
import { attemptsTable } from "../data/local/tables";

const allAttempts = () => attemptsTable().all();

/**
 * Every try that counts in the lesson "ครูพาพูด" (all children and sources: each reader picks its own); follows the
 * attempt log. Practice days, today's dots and the island's rewards are all worked out from this one list.
 */
export function useLessonLog(): AttemptRecord[] {
  const all = useSyncExternalStore(subscribeAttempts, allAttempts, allAttempts);
  return useMemo(() => lessonTries(all), [all]);
}
