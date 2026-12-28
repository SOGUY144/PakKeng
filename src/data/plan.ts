import { CALL_WORDS, DEFAULT_CALL_WORDS } from "./callWords";
import { LESSON_LIMITS, lessonPlanOf } from "./lessonPlan";
import { DEFAULT_PLAN, PLAN_LIMITS } from "./planDefaults";
import type { GameId, Level, Plan } from "./schema";

export { DEFAULT_PLAN, PLAN_LIMITS };

export type PlanDraft = {
  words: string[];
  nasalWords: string[];
  oralThreshold: string;
  gateThreshold: string;
  dailyMinutes: string;
  balloonHoldSec: string;
  level: Level;
  games: Record<GameId, boolean>;
  gateEnabled: boolean;
  callWords: string[];
  lessonItems: string[];
  lessonSetSize: string;
  lessonSets: string;
};

export type PlanErrors = Partial<Record<keyof PlanDraft, string>>;

export function planToDraft(p: Plan): PlanDraft {
  const lesson = lessonPlanOf(p);
  return {
    words: [...p.words],
    nasalWords: [...p.nasalWords],
    oralThreshold: String(p.oralThreshold),
    gateThreshold: String(p.gateThreshold),
    dailyMinutes: String(p.dailyMinutes),
    balloonHoldSec: String(p.balloonHoldSec),
    level: p.level,
    games: { ...p.games },
    gateEnabled: p.gateEnabled,
    callWords: [...(p.callWords ?? DEFAULT_CALL_WORDS)],
    lessonItems: lesson.items,
    lessonSetSize: String(lesson.setSize),
    lessonSets: String(lesson.setsPerDay),
  };
}

function intIn(raw: string, min: number, max: number, unit: string): { value?: number; error?: string } {
  const t = raw.trim();
  if (!/^\d+$/.test(t)) return { error: `ใส่จำนวนเต็ม ${min}–${max} ${unit}` };
  const n = Number(t);
  if (n < min || n > max) return { error: `ต้องอยู่ระหว่าง ${min}–${max} ${unit}` };
  return { value: n };
}

export function cleanWord(w: string): string {
  return w.replace(/\s+/g, " ").trim();
}

export function wordError(word: string, existing: string[]): string | null {
  const w = cleanWord(word);
  if (!w) return "พิมพ์คำก่อนเพิ่ม";
  if (w.length > PLAN_LIMITS.words.maxLength) return `คำยาวได้ไม่เกิน ${PLAN_LIMITS.words.maxLength} ตัวอักษร`;
  if (/[0-9<>{}]/.test(w)) return "ใช้ได้เฉพาะตัวอักษร";
  if (existing.includes(w)) return "มีคำนี้แล้ว";
  return null;
}

export function validatePlan(d: PlanDraft): { ok: true; plan: Omit<Plan, "updatedAt"> } | { ok: false; errors: PlanErrors } {
  const errors: PlanErrors = {};
  const L = PLAN_LIMITS;
  const oral = intIn(d.oralThreshold, L.oralThreshold.min, L.oralThreshold.max, "%");
  const gate = intIn(d.gateThreshold, L.gateThreshold.min, L.gateThreshold.max, "%");
  const mins = intIn(d.dailyMinutes, L.dailyMinutes.min, L.dailyMinutes.max, "นาที");
  const hold = intIn(d.balloonHoldSec, L.balloonHoldSec.min, L.balloonHoldSec.max, "วินาที");
  const setSize = intIn(d.lessonSetSize, LESSON_LIMITS.setSize.min, LESSON_LIMITS.setSize.max, "ครั้ง");
  const sets = intIn(d.lessonSets, LESSON_LIMITS.setsPerDay.min, LESSON_LIMITS.setsPerDay.max, "ชุด");
  if (setSize.error) errors.lessonSetSize = setSize.error;
  if (sets.error) errors.lessonSets = sets.error;
  if (d.lessonItems.length < LESSON_LIMITS.items.min) errors.lessonItems = "ต้องเลือกอย่างน้อย 1 คำ";
  if (d.lessonItems.length > LESSON_LIMITS.items.max) errors.lessonItems = `ได้สูงสุด ${LESSON_LIMITS.items.max} คำ`;
  if (oral.error) errors.oralThreshold = oral.error;
  if (gate.error) errors.gateThreshold = gate.error;
  if (mins.error) errors.dailyMinutes = mins.error;
  if (hold.error) errors.balloonHoldSec = hold.error;

  const words = d.words.map(cleanWord).filter(Boolean);
  if (words.length < L.words.min) errors.words = "ต้องมีอย่างน้อย 1 คำ";
  if (words.length > L.words.max) errors.words = `ได้สูงสุด ${L.words.max} คำ`;
  const nasalWords = d.nasalWords.map(cleanWord).filter(Boolean);
  if (d.gateEnabled && nasalWords.length < 1) errors.nasalWords = "เปิดด่านประตูอยู่ ต้องมีคำนาสิกอย่างน้อย 1 คำ";

  if (!Object.values(d.games).some(Boolean)) errors.games = "เปิดอย่างน้อย 1 เกม";
  if (![1, 2, 3].includes(d.level)) errors.level = "เลือกด่าน";
  const callWords = CALL_WORDS.map((w) => w.id).filter((id) => d.callWords.includes(id));
  if (d.games.frog && callWords.length < 1) errors.callWords = "เปิดกบข้ามบึงอยู่ ต้องเลือกคำเรียกเพื่อนอย่างน้อย 1 คำ";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    plan: {
      words,
      nasalWords,
      oralThreshold: oral.value!,
      gateThreshold: gate.value!,
      dailyMinutes: mins.value!,
      balloonHoldSec: hold.value!,
      level: d.level,
      games: { ...d.games },
      gateEnabled: d.gateEnabled,
      callWords,
      lesson: { items: [...d.lessonItems], setSize: setSize.value!, setsPerDay: sets.value! },
    },
  };
}

/** The game that "เริ่มเล่น" opens: the mission's first enabled game. */
export function missionGame(p: Plan): GameId | null {
  if (p.games.runner) return "runner";
  if (p.games.balloon) return "balloon";
  if (p.games.frog) return "frog";
  if (p.games.kick) return "kick";
  if (p.games.tower) return "tower";
  if (p.games.train) return "train";
  if (p.games.plane) return "plane";
  if (p.games.bakery) return "bakery";
  return null;
}

/** Prompt text for oral-target words. Level 1 shows a prolonged form for words ending in "า". */
export function promptFor(word: string, level: Level): string {
  if (level === 1 && word.endsWith("า")) return `${word}าา`;
  if (level === 3) return `${word} ${word} ${word}`;
  return word;
}

export function promptInstruction(game: GameId, level: Level): string {
  if (game === "frog") return "ฟังคำ แล้วเรียกเพื่อน";
  if (game === "kick") return "พูดคำนี้ แล้วเตะลูกเข้าประตู";
  if (game === "tower") return "พูดคำนี้ แล้วกระโดดขึ้นเมฆหนึ่งชั้น";
  if (game === "train") return "พูดคำนี้ แล้วรถไฟวิ่งไปหนึ่งช่วง";
  if (game === "plane") return "พูดคำนี้ แล้วเครื่องบินเป่าฟองใส่เมฆ";
  if (game === "bakery") return "พูดคำนี้ แล้วหน้าขนมตกลงบนเค้ก";
  if (game === "balloon") return "พูดลากเสียงค้างไว้ ให้บอลลูนอยู่ในโซน";
  if (level === 1) return "พูดคำนี้ ลากเสียงให้ยาว";
  if (level === 2) return "พูดคำนี้ หนึ่งครั้ง";
  return "พูดคำนี้ต่อกัน 3 ครั้ง";
}
