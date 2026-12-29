import { HINT_COPY } from "../flow/copy";
import type { LessonView } from "./lessonSession";

/** What the child sees at each moment of #/lesson: the notepad's words and the round picture beside the bunny. */
export type LessonSceneInput = Pick<LessonView, "stage" | "phase" | "word" | "resonance" | "speaking" | "hint" | "stepBackWord">;

export interface LessonScene {
  label: string;
  word: string;
  say: string;
  /** An example to copy, chosen by the word alone. It never shows what the device measured. */
  picture: "papa" | "hum" | "smile";
  hint: string | null;
  tone: "calm" | "listen";
  /** Whose turn it is: the bunny speaks, or the mic is open. */
  badge: "speaker" | "mic" | null;
}

export function lessonScene(v: LessonSceneInput): LessonScene {
  const base: LessonScene = {
    label: "ฟังก่อนนะ",
    word: v.word,
    say: "กระต่ายพูดให้ฟัง",
    // decision 1: on a word with a nasal sound, air by the nose is expected
    ...(v.resonance === "nasal" ? { picture: "hum" as const, hint: "คำนี้มีลมออกทางจมูก" } : { picture: "papa" as const, hint: "ให้ลมออกทางปาก" }),
    tone: "calm",
    badge: null,
  };
  if (v.stage !== "playing") return { ...base, label: "เก่งมาก!", say: "พักก่อนนะ", picture: "smile", hint: null };
  switch (v.phase) {
    case "modelDemo":
    case "modelReplay":
      return { ...base, badge: "speaker" };
    case "childTurn":
      return { ...base, label: v.speaking ? "กำลังฟัง…" : "ตาหนูพูดนะ", say: `พูดว่า “${v.word}”`, tone: "listen", badge: "mic" };
    case "awaitRating":
      return { ...base, label: v.speaking ? "กำลังฟัง…" : "พูดแล้ว!", say: "จะพูดอีกครั้งก็ได้นะ", tone: "listen", badge: "mic" };
    case "celebrate":
      return { ...base, label: "เก่งมาก!", say: "ไปคำต่อไปกัน", picture: "smile", hint: null };
    case "valuesOnlyAck":
      return { ...base, label: "พูดแล้ว!", say: "ไปคำต่อไปกัน" };
    case "hint":
      return { ...base, label: "ลองอีกทีนะ", say: v.hint ? HINT_COPY[v.hint.primary] : "ฟังอีกทีนะ", badge: "speaker" };
    case "stepBack":
      return { ...base, label: "ลองคำนี้ก่อนนะ", word: v.stepBackWord ?? v.word, say: "แล้วค่อยกลับมาใหม่" };
    default:
      return { ...base, say: "ฟังแล้วพูดตามนะ" };
  }
}
