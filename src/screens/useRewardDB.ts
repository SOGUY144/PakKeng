import { useMemo } from "react";
import type { RewardDB } from "../data/rewards";
import { useDB } from "../data/store";
import { useLessonLog } from "./useLessonLog";

/** The saved data plus the lesson's tries: what the island's rewards and the child's clothes are worked out from. */
export function useRewardDB(): RewardDB {
  const db = useDB();
  const lesson = useLessonLog();
  return useMemo(() => ({ ...db, lesson }), [db, lesson]);
}
