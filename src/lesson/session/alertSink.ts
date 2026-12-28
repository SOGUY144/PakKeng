import type { StepBackInput } from "../../data/alerts";
import { RUNG_LABEL } from "../curriculum/ladder";
import type { ClinicianAlert } from "../flow/types";
import { getItem } from "../words/wordBank";

/** The lesson flow's step back (#6) → the alert log's input (#8): word-bank ids get their Thai word and rung. */
export function toStepBack(a: ClinicianAlert, opts: { deviceId: string | null; lessonId: string | null }): StepBackInput {
  const from = getItem(a.itemId);
  const to = a.toItemId === null ? undefined : getItem(a.toItemId);
  return {
    childId: a.childId,
    source: a.source === "mock" ? "demo" : "device",
    at: a.at,
    deviceId: opts.deviceId,
    fromStep: from ? RUNG_LABEL[from.rung] : a.itemId,
    toStep: a.toItemId === null ? null : to ? RUNG_LABEL[to.rung] : a.toItemId,
    itemId: a.itemId,
    toItemId: a.toItemId,
    word: from?.text,
    toWord: to?.text,
    consecutiveFails: a.streak,
    sessionId: opts.lessonId,
  };
}
