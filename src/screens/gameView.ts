import type { IconName } from "../components/Icon";
import { NASAL_LETTERS } from "../lesson/words/thaiSyllable";
import type { ExampleKind } from "../lib/speech";
import type { CallState } from "../logic/call";
import type { FrameStatus } from "../signal/SignalProcessor";
import type { Line } from "./callStatus";

/**
 * What the child sees on the notepad of every game: whose turn it is (the strip), the round picture and one short line.
 * It is built from plain facts about the moment, not from the line's colour, so yellow always means "speak now".
 */
export type StripKind = "listen" | "turn" | "hear" | "watch" | "good" | "wait";

export interface GameMoment {
  /** The game's own words for this moment. */
  line: Line;
  word: string;
  air: "mouth" | "nose";
  /** A sound is playing (the mics are ignored): the example, an adult saying it, or a friend's answer. */
  playing?: "example" | "adult" | "reply" | null;
  /** Just after a sound: the mics open in a moment. */
  settling?: boolean;
  /** The child is speaking right now and the game is hearing it. */
  hearing?: boolean;
  /** The scene is moving; nothing is listened to. */
  busy?: boolean;
  /** It went through, or the round is done. */
  good?: boolean;
  /** Device or signal trouble: an adult has to look. */
  trouble?: boolean;
  /** The game waits for a short silence before it listens. */
  holdOn?: boolean;
  /** The word was not played yet and it can be. */
  askListen?: boolean;
}

export interface GameView {
  strip: StripKind;
  icon: IconName;
  text: string;
  sub: string | null;
  say: string;
  picture: "papa" | "hum" | "smile";
  hint: string | null;
  /** The yellow edge around the screen: the child's turn, thicker while hearing. */
  edge: "turn" | "hear" | null;
}

const PLAIN_TURN = ["พูดได้เลย", "ถึงตาหนูแล้ว"];

export function gameView(m: GameMoment): GameView {
  const { line } = m;
  const nose = m.air === "nose";
  const base = { sub: null, edge: null, picture: nose ? ("hum" as const) : ("papa" as const), hint: nose ? "คำนี้มีลมออกทางจมูก" : "ให้ลมออกทางปาก" };
  if (m.good || m.playing === "reply") return { ...base, strip: "good", icon: "star", text: line.text, say: line.sub ?? "", picture: "smile", hint: null };
  if (m.busy) return { ...base, strip: "watch", icon: "eye", text: line.text, sub: "ไมค์พักอยู่", say: !line.sub || line.sub.startsWith("ระหว่าง") ? "ยังไม่ต้องพูดนะ" : line.sub };
  if (m.playing) return { ...base, strip: "listen", icon: "speaker", text: "ฟังก่อนนะ", say: m.playing === "adult" ? "ผู้ใหญ่พูดให้ฟังนะ" : "กระต่ายพูดให้ฟัง" };
  if (m.trouble) return { ...base, strip: "wait", icon: line.icon, text: line.text, say: line.sub ?? "รอแป๊บหนึ่งนะ" };
  if (m.settling) return { ...base, strip: "listen", icon: "speaker", text: "ฟังก่อนนะ", say: "เดี๋ยวถึงตาหนูนะ" };
  if (m.holdOn) return { ...base, strip: "wait", icon: "ear", text: "หยุดแป๊บหนึ่งนะ", say: "แล้วค่อยเริ่มพูด" };
  if (m.askListen) return { ...base, strip: "listen", icon: "speaker", text: "ฟังคำก่อนนะ", say: "แตะ “ฟังคำ” ได้เลย" };
  if (m.hearing) {
    const own = line.text === "กำลังฟัง…" ? (line.sub ?? "พูดจนจบคำนะ") : [line.text, line.sub].filter(Boolean).join(" ");
    return { ...base, strip: "hear", icon: "bars", text: "กำลังฟัง…", say: own, edge: "hear" };
  }
  return { ...base, strip: "turn", icon: "mic", text: PLAIN_TURN.includes(line.text) ? "ตาหนูพูดนะ" : line.text, say: line.sub ?? `พูดว่า “${m.word}”`, edge: "turn" };
}

/** A word with a nasal sound anywhere (ม น ง ญ ณ อำ, or a final ร ล ฬ said as น) lets air out by the nose: that is expected. */
export function airOf(word: string): "mouth" | "nose" {
  return word.split(/\s+/).some((w) => NASAL_LETTERS.test(w) || /.[รลฬ]$/.test(w)) ? "nose" : "mouth";
}

const TROUBLE: readonly FrameStatus[] = ["disconnected", "connecting", "stale", "channel"];
export const hasTrouble = (status: FrameStatus): boolean => TROUBLE.includes(status);

/** The moment of a game that is built on the shared "listen, then say it" turn (all but the balloon and the door). */
export function callMoment(p: {
  s: CallState;
  status: FrameStatus;
  valid: boolean;
  line: Line;
  word: string;
  kind: ExampleKind;
  adultModelling: boolean;
  busy?: boolean;
  good?: boolean;
  air?: "mouth" | "nose";
}): GameMoment {
  const { s } = p;
  const trouble = hasTrouble(p.status);
  const reply = s.playKind === "reply" && (s.phase === "playing" || s.phase === "settle");
  return {
    line: p.line,
    word: p.word,
    air: p.air ?? airOf(p.word),
    playing: reply ? "reply" : s.phase !== "playing" ? null : p.adultModelling ? "adult" : "example",
    settling: s.phase === "settle",
    hearing: s.inAttempt && p.valid,
    busy: p.busy,
    good: p.good || (!p.busy && !trouble && !s.inAttempt && (s.phase === "heard" || s.phase === "done")),
    trouble,
    askListen: p.kind !== "none" && !s.inAttempt && !s.issue && !s.nudged && (s.words[s.index]?.listens ?? 0) === 0,
  };
}

/** The latest usable try for the adult's sheet: what was measured beside the plan's line, without a verdict. */
export function lastTry(attempts: readonly { meanNasal: number }[], target: { kind: "oral" | "nasal"; threshold: number }): { nasal: number; goal: number; note: string } | null {
  const a = attempts[attempts.length - 1];
  if (!a) return null;
  const nasal = Math.round(a.meanNasal);
  const goal = target.kind === "oral" ? 100 - target.threshold : target.threshold;
  return { nasal, goal, note: `เสียงออกจมูก ${nasal}% · แผนตั้งไว้${target.kind === "oral" ? "ไม่เกิน" : "อย่างน้อย"} ${goal}%` };
}
