/**
 * “เพื่อนพูดเก่ง” — ตรรกะล้วนของตัวละครที่นั่งข้างน้อง (brief ข้อ 4.3): แปลงค่าเสียง/ลม + สถานะ → ค่าที่ภาพใช้
 * ไม่ import three จึงใช้ได้ทั้งฉาก 3D และภาพสำรอง 2D และทดสอบได้ใน node
 *
 * กติกาหลัก (ห้ามเปลี่ยนโดยไม่คุยกับนักแก้ไขการพูด):
 * - ภาพลมใช้ค่า “เทียบกัน” (nasalance = จมูก ÷ (จมูก + ปาก)) ไม่ใช่ความดังดิบ — พูดเบาหรือดังภาพเดียวกัน
 * - ต้องดังถึงขั้นต่ำก่อน (minLoud) ต่ำกว่านั้นไม่มีลมใด ๆ ขึ้นเลย น้องจึงเรียนรู้ไม่ได้ว่า “พูดเบา = ผ่าน”
 * - เสียงขึ้นจมูก (คลื่นเสียงวงโค้งที่จมูก) กับลมรั่วออกจมูก (ควันลมฟุ้ง) แยกกันเสมอ
 * - เกลี่ยค่าสั้นมาก (τ ≈ 25 ms) ภาพจึงตามเสียงทันที
 */

export type BuddyState = "idle" | "modelSpeaking" | "listening" | "success" | "tryAgain";

/** Where the air went on the last try (tryAgain shows it softly). */
export type AirHint = "nose" | "quiet" | null;

/** One moment of the child's voice, already read from the device by buddySignal. */
export interface BuddyLive {
  /** 0..1: level of the louder mic above the room floor. */
  loudness: number;
  /** 0..100: relative nasal share (nasalance). */
  nasalance: number;
  /** 0..1: nasal airflow (leak) relative to the sensor's range. */
  airflow: number;
}

/** One moment of the buddy's own scripted example word (see buddyScript). */
export interface ScriptFrame {
  /** 0..1 jaw / mouth opening. */
  mouth: number;
  /** 0..1 lips pressed together (ป บ ม). */
  lips: number;
  /** 0..1 rounded lips (อุ โอ ว). */
  round: number;
  /** 0..1 air through the mouth. */
  oral: number;
  /** 0..1 sound through the nose (only on ม น ง). */
  nasal: number;
  /** 0..1 plosive release (decays right after ป/บ opens). */
  burst: number;
}

export interface BuddyInput {
  state: BuddyState;
  /** Seconds since the buddy entered `state`. */
  stateTime: number;
  /** Seconds since the previous call. */
  dt: number;
  live: BuddyLive;
  /** modelSpeaking only: the scripted frame for this moment. */
  script: ScriptFrame | null;
  hint: AirHint;
  /** Reduced motion: indicators stay still (no bursts, no flowing particles). */
  reduced: boolean;
}

export interface BuddyOut {
  state: BuddyState;
  /** 1 = the voice counts as speaking (loud enough), else 0. */
  gate: number;
  mouthOpen: number;
  lips: number;
  round: number;
  /** Blue air from the mouth. */
  oralPuff: number;
  /** Orange sound-wave rings at the nose (nasal resonance). */
  nasalRings: number;
  /** Peach smoke puffs at the nostrils (nasal air leak). */
  nasalMist: number;
  /** 1 = only mouth air (little sparkles in the stream). */
  cleanOral: number;
  /** Plosive release puff (0 with reduced motion). */
  burst: number;
  /** Happy open smile (success). */
  happy: number;
  /** 0..1 progress through the success celebration (0 when none). */
  celebrate: number;
  celebrating: boolean;
  /** Child's-turn cue (ear) 0..1. */
  listening: number;
  /** A voice is heard but it is below the minimum loudness. */
  tooQuiet: boolean;
  /** Soft glow on the nose: “the air came out here” (tryAgain). */
  noseGlow: number;
  /** Ear glow: “a bigger voice, please” (tryAgain after a too-quiet try). */
  earGlow: number;
  /** Reduced motion: draw static indicators instead of particles. */
  staticFx: boolean;
}

/**
 * ค่าตั้งต้นของต้นแบบ (ต้องปรับกับอุปกรณ์จริง):
 * minLoud 0.3 ≈ −45 dBFS ใน buddySignal (ตรงกับ quietDb ของ signal/quality) · nasalTarget 30 = 100 − oralThreshold 70 ของแผนเริ่มต้น
 */
export const BUDDY_TUNE = {
  /** Loudness that counts as speaking. */
  minLoud: 0.3,
  /** Once speaking, it stays on down to this level (no flicker at the threshold). */
  releaseLoud: 0.26,
  /** Above this a voice is "heard" (mouth moves, tooQuiet can show). */
  heardLoud: 0.06,
  /** Nasalance at or below this = clean oral; rings start above it. */
  nasalTarget: 30,
  /** Nasalance at which the rings are full size. */
  nasalFull: 75,
  /** Nasal airflow below this is sensor noise. */
  airMin: 0.12,
  /** Smoothing time constant (ms). */
  tauMs: 25,
  /** Success celebration length (s). */
  celebrateS: 1.1,
  /** Soft nose glow strength in tryAgain (never a strong colour). */
  noseGlow: 0.8,
} as const;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function emptyBuddyOut(): BuddyOut {
  return {
    state: "idle",
    gate: 0,
    mouthOpen: 0,
    lips: 0,
    round: 0,
    oralPuff: 0,
    nasalRings: 0,
    nasalMist: 0,
    cleanOral: 0,
    burst: 0,
    happy: 0,
    celebrate: 0,
    celebrating: false,
    listening: 0,
    tooQuiet: false,
    noseGlow: 0,
    earGlow: 0,
    staticFx: false,
  };
}

/** Exponential approach; lands exactly on the target when close (so "off" is really 0 and "full" really 1). */
function approach(v: number, target: number, a: number): number {
  const next = v + (target - v) * a;
  if (Math.abs(next - target) < 0.002) return target;
  if (target === 0 && next < 0.02) return 0;
  return next;
}

/**
 * Pure step: (input, previous output) → this frame's output. Pass `into` (it may be `prev`) to reuse one object
 * every frame; all targets are worked out before anything is written.
 */
export function buddyDrive(inp: BuddyInput, prev: BuddyOut | null, into?: BuddyOut): BuddyOut {
  const T = BUDDY_TUNE;
  const p = prev;
  const { state, live, reduced } = inp;
  const a = 1 - Math.exp(-(Math.max(0, inp.dt) * 1000) / T.tauMs);

  let gate = 0;
  let mouthT = 0;
  let lipsT = 0;
  let roundT = 0;
  let oralT = 0;
  let ringsT = 0;
  let mistT = 0;
  let cleanT = 0;
  let burst = 0;
  let happyT = 0;
  let listening = 0;
  let tooQuiet = false;
  let noseT = 0;
  let earT = 0;
  let celebrate = 0;
  let celebrating = false;

  switch (state) {
    case "listening": {
      const loud = Number.isFinite(live.loudness) ? live.loudness : 0;
      const wasOn = (p?.gate ?? 0) > 0 && p?.state === "listening";
      gate = loud >= (wasOn ? T.releaseLoud : T.minLoud) ? 1 : 0;
      listening = 1;
      mouthT = clamp01((loud - T.heardLoud) / (0.7 - T.heardLoud));
      tooQuiet = gate === 0 && loud > T.heardLoud;
      if (gate) {
        // relative values only: loudness above the gate changes nothing here
        const nasal = Math.min(100, Math.max(0, Number.isFinite(live.nasalance) ? live.nasalance : 0));
        const air = Number.isFinite(live.airflow) ? live.airflow : 0;
        oralT = 1 - nasal / 100;
        ringsT = clamp01((nasal - T.nasalTarget) / (T.nasalFull - T.nasalTarget));
        mistT = clamp01((air - T.airMin) / (1 - T.airMin));
        cleanT = ringsT === 0 && mistT === 0 ? 1 : 0;
      }
      break;
    }
    case "modelSpeaking": {
      const s = inp.script;
      gate = 1;
      if (s) {
        mouthT = clamp01(s.mouth);
        lipsT = clamp01(s.lips);
        roundT = clamp01(s.round);
        oralT = clamp01(s.oral);
        ringsT = clamp01(s.nasal);
        cleanT = s.oral > 0.3 && s.nasal < 0.05 ? 1 : 0;
        burst = reduced ? 0 : clamp01(s.burst);
      }
      break;
    }
    case "success": {
      happyT = 1;
      celebrating = inp.stateTime < T.celebrateS;
      celebrate = celebrating ? clamp01(inp.stateTime / T.celebrateS) : 0;
      break;
    }
    case "tryAgain": {
      noseT = inp.hint === "nose" ? T.noseGlow : 0;
      earT = inp.hint === "quiet" ? 1 : 0;
      break;
    }
    case "idle":
      break;
  }

  // every value is read from `prev` before anything is written, so `into` may be the same object
  const mouth = approach(p ? p.mouthOpen : 0, mouthT, a);
  const lips = approach(p ? p.lips : 0, lipsT, a);
  const round = approach(p ? p.round : 0, roundT, a);
  const oral = approach(p ? p.oralPuff : 0, oralT, a);
  const rings = approach(p ? p.nasalRings : 0, ringsT, a);
  const mist = approach(p ? p.nasalMist : 0, mistT, a);
  const clean = approach(p ? p.cleanOral : 0, cleanT, a);
  const happy = approach(p ? p.happy : 0, happyT, a);
  const listen = approach(p ? p.listening : 0, listening, a);
  const nose = approach(p ? p.noseGlow : 0, noseT, a);
  const ear = approach(p ? p.earGlow : 0, earT, a);

  const o = into ?? emptyBuddyOut();
  o.state = state;
  o.gate = gate;
  o.mouthOpen = mouth;
  o.lips = lips;
  o.round = round;
  o.oralPuff = oral;
  o.nasalRings = rings;
  o.nasalMist = mist;
  o.cleanOral = clean;
  o.burst = burst;
  o.happy = happy;
  o.celebrate = celebrate;
  o.celebrating = celebrating;
  o.listening = listen;
  o.tooQuiet = tooQuiet;
  o.noseGlow = nose;
  o.earGlow = ear;
  o.staticFx = reduced;
  return o;
}
