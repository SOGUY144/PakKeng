import type { ScriptFrame } from "./buddyDrive";

/**
 * ท่าปากของเพื่อนตอน “พูดให้ดู” เป็นเส้นเวลาของพยางค์ (ไม่ได้ฟังเสียงสังเคราะห์จริง) — เช่น “ปา”:
 * ปิดริมฝีปาก (แก้มป่องนิด ๆ) → เปิดปากพร้อมลมพุ่ง (burst) → อ้าปากกว้างเป็น “า” ลมออกทางปาก → หุบปาก
 * “ม” ปิดปากเหมือนกันแต่เสียงออกจมูก (ถูกต้องสำหรับ ม) และไม่มีลมพุ่ง
 * เป็นภาพประกอบเสียงตัวอย่างเท่านั้น ไม่ใช่การวัด และไม่ได้ซิงก์กับเสียงพูดแบบเป๊ะ
 */

export type Onset = "p" | "b" | "m" | "none";
export type WordPicture = "throw" | "crab" | "fish" | "cat";

export interface BuddyWord {
  word: string;
  /** What the adult sees next to the picture (short meaning). */
  meaning: string;
  picture: WordPicture;
  /** oral = air only through the mouth; nasal = the word has a nasal sound (ม) */
  resonance: "oral" | "nasal";
  onset: Onset;
  /** Vowel opening 0..1 and lip rounding 0..1. */
  open: number;
  round: number;
  /** Ends with ว (lips round and close). */
  codaW?: boolean;
}

/** Words of the prototype screen (ปลา is said like ปา, as Thai children and adults do). */
export const BUDDY_WORDS: BuddyWord[] = [
  { word: "ปา", meaning: "ปาลูกบอล", picture: "throw", resonance: "oral", onset: "p", open: 0.92, round: 0 },
  { word: "ปู", meaning: "ปู", picture: "crab", resonance: "oral", onset: "p", open: 0.42, round: 1 },
  { word: "ปลา", meaning: "ปลา", picture: "fish", resonance: "oral", onset: "p", open: 0.92, round: 0 },
  { word: "แมว", meaning: "แมว", picture: "cat", resonance: "nasal", onset: "m", open: 0.72, round: 0, codaW: true },
];

export function wordInfo(word: string): BuddyWord | undefined {
  return BUDDY_WORDS.find((w) => w.word === word);
}

type Track = readonly (readonly [number, number])[];

export interface BuddyScript {
  word: string;
  /** Seconds from start to rest again. */
  duration: number;
  /** Moment the lips open (ป บ ม), or the vowel onset. */
  release: number;
  mouth: Track;
  lips: Track;
  round: Track;
  oral: Track;
  nasal: Track;
  burst: Track;
}

const ZERO: Track = [[0, 0]];

function build(w: Pick<BuddyWord, "word" | "onset" | "open" | "round" | "codaW">): BuddyScript {
  const { open, round } = w;
  if (w.onset === "none") {
    return {
      word: w.word,
      duration: 1.3,
      release: 0.15,
      mouth: [[0.15, 0], [0.3, open], [0.8, open], [1.0, 0]],
      lips: ZERO,
      round: [[0.15, 0], [0.3, round], [0.8, round], [1.0, 0]],
      oral: [[0.15, 0], [0.28, 0.7], [0.8, 0.7], [0.98, 0]],
      nasal: ZERO,
      burst: ZERO,
    };
  }
  if (w.onset === "m") {
    // ม: lips shut while the voice hums through the nose, then they open into the vowel (no burst)
    const r = 0.5;
    const endVowel = w.codaW ? 0.9 : 1.0;
    return {
      word: w.word,
      duration: 1.55,
      release: r,
      lips: [[0.15, 0], [0.23, 1], [r, 1], [r + 0.06, 0]],
      nasal: [[0.18, 0], [0.26, 0.85], [r, 0.85], [r + 0.08, 0]],
      mouth: w.codaW
        ? [[r, 0], [r + 0.1, open], [endVowel, open], [1.05, 0.3], [1.25, 0]]
        : [[r, 0], [r + 0.1, open], [endVowel, open], [1.2, 0]],
      round: w.codaW ? [[endVowel, round], [1.05, 1], [1.25, 0]] : [[r, round], [endVowel, round], [1.2, 0]],
      oral: [[r, 0], [r + 0.08, 0.75], [1.0, 0.75], [1.22, 0]],
      burst: ZERO,
    };
  }
  // ป (voiceless, strong burst) / บ (voiced, softer burst): lips shut, pressure, release, vowel
  const r = 0.47;
  const strength = w.onset === "p" ? 1 : 0.5;
  return {
    word: w.word,
    duration: 1.5,
    release: r,
    lips: [[0.15, 0], [0.23, 1], [r, 1], [r + 0.04, 0]],
    burst: [[r, 0], [r + 0.005, strength], [r + 0.2, 0]],
    mouth: [[r, 0], [r + 0.09, open], [1.02, open], [1.22, 0]],
    round: [[r - 0.02, 0], [r + 0.08, round], [1.02, round], [1.22, 0]],
    oral: [[r, 0], [r + 0.06, 0.85], [1.02, 0.85], [1.2, 0]],
    nasal: ZERO,
  };
}

/** The two sounds of the device check (screen B). They are mouth demonstrations, not words of the lesson. */
export const HUM_SOUND = "มมม";
export const PAPA_SOUND = "ปา ปา";

/** มมม: lips shut from start to end, the whole sound through the nose. */
function humScript(): BuddyScript {
  return {
    word: HUM_SOUND,
    duration: 2.4,
    release: 2.1,
    lips: [[0.15, 0], [0.28, 1], [2.1, 1], [2.3, 0]],
    nasal: [[0.2, 0], [0.38, 0.85], [2.02, 0.85], [2.2, 0]],
    mouth: ZERO,
    round: ZERO,
    oral: ZERO,
    burst: ZERO,
  };
}

/** ปา ปา: the syllable ปา twice, each a little shorter than the single word. */
function papaScript(): BuddyScript {
  const open = 0.92;
  const [a, b] = [0.42, 1.12];
  return {
    word: PAPA_SOUND,
    duration: 1.9,
    release: a,
    lips: [[0.15, 0], [0.23, 1], [a, 1], [a + 0.04, 0], [b - 0.2, 0], [b - 0.12, 1], [b, 1], [b + 0.04, 0]],
    burst: [[a, 0], [a + 0.005, 1], [a + 0.2, 0], [b, 0], [b + 0.005, 1], [b + 0.2, 0]],
    mouth: [[a, 0], [a + 0.09, open], [b - 0.34, open], [b - 0.2, 0], [b, 0], [b + 0.09, open], [b + 0.4, open], [b + 0.6, 0]],
    oral: [[a, 0], [a + 0.06, 0.85], [b - 0.34, 0.85], [b - 0.22, 0], [b, 0], [b + 0.06, 0.85], [b + 0.4, 0.85], [b + 0.58, 0]],
    round: ZERO,
    nasal: ZERO,
  };
}

const cache = new Map<string, BuddyScript>();

/** The timeline for a word (built once). Unknown words get a plain open–close syllable. */
export function scriptFor(word: string): BuddyScript {
  let s = cache.get(word);
  if (!s) {
    const info = wordInfo(word);
    s = word === HUM_SOUND ? humScript() : word === PAPA_SOUND ? papaScript() : build(info ?? { word, onset: "none", open: 0.75, round: 0 });
    cache.set(word, s);
  }
  return s;
}

/** Eased (smoothstep) interpolation between keys; flat before the first and after the last key. */
function sample(track: Track, t: number): number {
  const n = track.length;
  if (t <= track[0][0]) return track[0][1];
  for (let i = 1; i < n; i++) {
    const [t1, v1] = track[i];
    if (t <= t1) {
      const [t0, v0] = track[i - 1];
      const u = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
      const e = u * u * (3 - 2 * u);
      return v0 + (v1 - v0) * e;
    }
  }
  return track[n - 1][1];
}

/** The frame at `t` seconds into the word. Pass `into` to reuse one object every frame. */
export function sampleScript(s: BuddyScript, t: number, into?: ScriptFrame): ScriptFrame {
  const f = into ?? { mouth: 0, lips: 0, round: 0, oral: 0, nasal: 0, burst: 0 };
  f.mouth = sample(s.mouth, t);
  f.lips = sample(s.lips, t);
  f.round = sample(s.round, t);
  f.oral = sample(s.oral, t);
  f.nasal = sample(s.nasal, t);
  f.burst = sample(s.burst, t);
  return f;
}
