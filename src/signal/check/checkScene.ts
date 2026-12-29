import type { BuddyState } from "../../three/buddy/buddyDrive";
import { HUM_SOUND, PAPA_SOUND } from "../../three/buddy/buddyScript";
import { DAILY_CHECK_DEFAULTS, type DailyCheckDetail } from "../calc/dailyCheck";
import { ADULT_TEXT, CHILD_TEXT } from "../calc/messages";
import type { CheckStep, CheckView } from "./checkSession";

/**
 * The check's state → what screen B shows (design/mockups/B-before-play.html, approved). Pure, so every state and
 * every sentence is tested; CheckScreen.tsx only draws it. What the bunny says always comes from CHILD_TEXT.
 */
export type CheckSceneId = "silence" | "noisy" | "hum" | "papa" | "waiting" | "ok" | "unclear" | "nomeasure";
export type StepMark = "done" | "now" | "todo";

export interface CheckScene {
  id: CheckSceneId;
  /** Big word on the notepad, and the short line above it. */
  word: string;
  label: string;
  /** The bunny's line (spoken once per prompt / result). */
  say: string | null;
  /** 3-2-1 beside the picture while the quiet step listens. */
  count: number | null;
  /** calm = not listening to a voice; listen = the yellow ring, the child's turn. */
  tone: "calm" | "listen";
  /** The picture in the big circle (AirPicture): an example to copy, never what the device measured. Null = none. */
  picture: "quiet" | "hum" | "papa" | "smile" | null;
  /** The label under that picture. */
  hint: string | null;
  /** For the adult, at the foot of the notepad. */
  note: string;
  buddy: BuddyState;
  buddyWord: string;
  /** Keep showing the sound over and over (humming along) instead of once. */
  buddyLoop: boolean;
  /** Quiet · hum · ปาปา. */
  steps: [StepMark, StepMark, StepMark];
}

const ORDER: CheckStep[] = ["settle", "hum", "papa"];

function steps(done: number, now: number | null): CheckScene["steps"] {
  return [0, 1, 2].map((i) => (i < done ? "done" : i === now ? "now" : "todo")) as CheckScene["steps"];
}

const QUIET_HINT = "ปิดปากเงียบ ๆ";

const secs = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

export function checkScene(v: CheckView): CheckScene {
  const at = ORDER.indexOf(v.step);
  const base = { say: v.promptKey ? CHILD_TEXT[v.promptKey] : null, count: null, tone: "calm", buddy: "idle", buddyWord: PAPA_SOUND, buddyLoop: false, picture: null, hint: null, steps: steps(at, at) } as const;

  if (v.stage === "waiting") {
    return { ...base, id: "waiting", word: "รอแป๊บนะ", label: "รอเครื่องแป๊บนะ", say: CHILD_TEXT["daily.waiting"], note: "ผู้ใหญ่: สัญญาณจากเครื่องขาดช่วง กำลังรอให้กลับมา · ช่วงนี้ไม่นับ" };
  }

  if (v.stage === "result" && v.result) {
    if (v.next === "lesson") {
      return {
        ...base,
        id: "ok",
        word: "พร้อมแล้ว!",
        label: "เช็กครบแล้ว",
        picture: "smile",
        note: `ผู้ใหญ่: เสียงจมูกกับปากแยกกันชัด · ไปเองใน ${secs(v.autoInMs ?? 0)} วินาที`,
        buddy: "success",
        steps: steps(3, null),
      };
    }
    // the quiet step or the signal can end the check before the later steps were reached
    const early = v.result.outcome === "noisyRoom" || v.result.outcome === "noDevice";
    const marks = steps(early ? at : 3, null);
    if (v.next === "listen") {
      return {
        ...base,
        id: "nomeasure",
        word: "ฟังแล้วแตะ",
        label: "ไปเล่นเกมฟัง",
        say: v.result.outcome === "congested" ? CHILD_TEXT["daily.congested"] : CHILD_TEXT["daily.listen"],
        note: "ผู้ใหญ่: เกมนี้ไม่วัดค่า เล่นแล้ววันนี้นับว่าได้ฝึก · จดผลเช็กวันนี้ไว้แล้ว",
        steps: marks,
      };
    }
    return { ...base, id: "unclear", word: "รอแป๊บนะ", label: "รอแป๊บนะ", note: "ผู้ใหญ่ช่วยเลือกต่อในสมุดนี้", steps: marks };
  }

  const asking = v.stage === "prompt";
  if (v.step === "settle") {
    if (asking && v.settleAttempt > 1) {
      return { ...base, id: "noisy", picture: "quiet", hint: QUIET_HINT, word: "อีกที", label: "เงียบอีกทีนะ", note: "ผู้ใหญ่: ยังมีเสียงในห้อง · นับใหม่เองได้ถึง 3 ครั้ง" };
    }
    return {
      ...base,
      id: "silence",
      picture: "quiet",
      hint: QUIET_HINT,
      word: "ชู่ว…",
      label: "เงียบกันก่อนนะ",
      count: asking ? null : secs(v.leftMs),
      note: "ผู้ใหญ่: ฟังเสียงในห้อง 3 วินาที (ปิดทีวี/พัดลมถ้าทำได้)",
    };
  }

  const hum = v.step === "hum";
  return {
    ...base,
    id: hum ? "hum" : "papa",
    picture: hum ? "hum" : "papa",
    hint: hum ? "ให้ลมออกทางจมูก" : "ให้ลมออกทางปาก",
    word: hum ? HUM_SOUND : PAPA_SOUND,
    label: asking ? "ฟังก่อนนะ" : hum ? "ตาหนูฮัมนะ" : "ตาหนูพูดนะ",
    tone: asking ? "calm" : "listen",
    note: asking ? "กระต่ายทำให้ดูก่อน แล้วค่อยเปิดไมค์" : hum ? "วงรอบรูปคือเวลาที่เหลือ" : `เหลืออีก ${secs(v.leftMs)} วินาที`,
    // มมม: the live picture would open the mouth with the voice, so the bunny hums along with its lips shut
    buddy: asking || hum ? "modelSpeaking" : "listening",
    buddyLoop: hum && !asking,
    buddyWord: hum ? HUM_SOUND : PAPA_SOUND,
  };
}

export interface CheckAdvice {
  title: string;
  /** Why, in the adult's words (ADULT_TEXT). */
  reason: string;
  /** Nasal % of มมม and ปาปา, with roughly where each should at least be. */
  compare: { hum: number; papa: number; humGoal: number; papaGoal: number } | null;
  retry: { title: string; sub: string };
  listen: { title: string; sub: string };
  foot: string;
}

const LISTEN_SUB = "เล่นเกมฟังที่ไม่วัดค่า · วันนี้ยังนับว่าได้ฝึก";
const REFIT = { title: "ลองใส่เครื่องใหม่", sub: "จัดแผ่นกั้นให้อยู่ใต้จมูกพอดี แล้วเช็กอีกครั้ง" };

const ADVICE: Record<DailyCheckDetail, { title: string; retry: CheckAdvice["retry"]; nose?: true }> = {
  "separation-small": { title: "วันนี้เสียงจมูกกับเสียงปากยังแยกกันไม่ชัด", retry: REFIT, nose: true },
  inverted: { title: "เสียงจมูกกับเสียงปากสลับข้างกันอยู่", retry: { title: "ลองใส่เครื่องใหม่", sub: "ให้ไมค์บนอยู่ด้านจมูก ไมค์ล่างอยู่ด้านปาก แล้วเช็กอีกครั้ง" } },
  "channel-dead": { title: "ไมค์ข้างหนึ่งยังไม่มีสัญญาณ", retry: { title: "ลองเช็กอีกครั้ง", sub: "ดูสายไมค์และไฟของเครื่องก่อน แล้วเริ่มเช็กใหม่" } },
  clipped: { title: "ไมค์อาจอยู่ชิดปากเกินไป", retry: { title: "ลองใส่เครื่องใหม่", sub: "เลื่อนไมค์ออกจากปากเล็กน้อย แล้วเช็กอีกครั้ง" } },
  "hum-low": { title: "วันนี้เสียง มมม ออกทางจมูกน้อย", retry: REFIT, nose: true },
  "hum-quiet": { title: "ยังไม่ได้ยินเสียง มมม พอจะวัด", retry: { title: "ลองอีกที", sub: "จัดเครื่องให้แนบ แล้วฮัมด้วยเสียงปกติตอนวงเป็นสีเหลือง" } },
  "papa-quiet": { title: "ยังไม่ได้ยินเสียง ปาปา พอจะวัด", retry: { title: "ลองอีกที", sub: "จัดเครื่องให้แนบ แล้วพูดด้วยเสียงปกติตอนวงเป็นสีเหลือง" } },
  spoke: { title: "ช่วงเงียบยังมีเสียงแทรกอยู่", retry: { title: "ลองอีกที", sub: "นั่งเงียบด้วยกัน 3 วินาทีตอนตัวเลขนับถอยหลัง" } },
  "room-too-loud": { title: "ตอนนี้ห้องยังเสียงดังอยู่", retry: { title: "ลองอีกที", sub: "ปิดทีวี พัดลม หรือย้ายไปห้องที่เงียบกว่า แล้วเช็กใหม่" } },
  "no-data": { title: "ยังไม่พบสัญญาณจากเครื่อง", retry: { title: "ลองหาเครื่องอีกครั้ง", sub: "เปิดเครื่อง และให้อยู่ใน Wi-Fi เดียวกับจอนี้" } },
};

const PATCHY = {
  title: "สัญญาณจากเครื่องขาดเป็นช่วง ๆ",
  retry: { title: "ลองอีกที", sub: "ขยับเครื่องให้ใกล้จอหรือเราเตอร์ Wi-Fi แล้วเช็กอีกครั้ง" },
  nose: undefined,
};

/** The adult's sheet, only when the check asks the adult what to do. */
export function checkAdvice(v: CheckView): CheckAdvice | null {
  const r = v.result;
  if (v.next !== "retryOrListen" || !r) return null;
  const detail = r.detail ?? "separation-small";
  const a = v.patchy ? PATCHY : ADVICE[detail];
  const { humMinPct, minSeparationPts } = DAILY_CHECK_DEFAULTS;
  const comparable = (detail === "separation-small" || detail === "inverted" || detail === "hum-low") && r.humPct !== undefined && r.papaPct !== undefined;
  return {
    title: a.title,
    reason: ADULT_TEXT.daily[detail],
    compare: comparable ? { hum: Math.round(r.humPct as number), papa: Math.round(r.papaPct as number), humGoal: humMinPct, papaGoal: humMinPct - minSeparationPts } : null,
    retry: a.retry,
    listen: { title: a.nose ? "วันนี้คัดจมูกไหม?" : "เล่นเกมฟังก่อน", sub: a.nose ? `ถ้าใช่ ${LISTEN_SUB}` : LISTEN_SUB },
    foot:
      v.patchy
        ? "สัญญาณขาดช่วงไม่ใช้จำนวนครั้งที่ลองได้"
        : r.outcome === "noDevice"
        ? "พอเครื่องกลับมา จะเริ่มเช็กใหม่เอง · หาเครื่องไม่เจอไม่ใช้จำนวนครั้งที่ลองได้"
        : `ลองใหม่ได้อีก ${v.repeatsLeft} ครั้ง ถ้ายังไม่พร้อม จะชวนเล่นเกมที่ไม่วัดค่าเอง และจดผลเช็กวันนี้ไว้ในเครื่องนี้`,
  };
}
