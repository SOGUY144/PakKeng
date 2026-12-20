import { buddyDrive, emptyBuddyOut, type AirHint, type BuddyInput, type BuddyLive, type BuddyOut, type BuddyState, type ScriptFrame } from "./buddyDrive";
import type { BuddyWho } from "./buddyLook";
import { scriptFor, sampleScript } from "./buddyScript";
import { BuddySignalReader, emptyLiveRead, type LiveRead } from "./buddySignal";

/**
 * ตัวกลางของ “เพื่อนพูดเก่ง”: เก็บค่าที่หน้าทดลองตั้ง แล้วทุกเฟรมคำนวณ buddyDrive ลงวัตถุเดิม (ไม่จองหน่วยความจำใหม่)
 * ฉาก 3D (useFrame) และภาพสำรอง 2D (requestAnimationFrame) อ่าน `out` ตัวเดียวกัน — ไม่ import three
 */
export type BuddySource = "sliders" | "device";

export interface BuddyControls {
  state: BuddyState;
  who: BuddyWho;
  word: string;
  /** Child's turn values: the lab sliders, or the app's active signal source (demo mock / real device). */
  source: BuddySource;
  /** Slider values: loudness 0..1, nasalance 0..100, nasal airflow 0..1. */
  loud: number;
  nasal: number;
  air: number;
  /** Sliders only: the voice comes in syllables (the mouth opens and closes, air pulses). */
  rhythm: boolean;
  hint: AirHint;
  reduced: boolean;
  /** Seconds into the state / example word to hold still (screenshots, scrubbing); null = running. */
  hold: number | null;
  /** modelSpeaking repeats the word (lab viewing) instead of handing over to the child. */
  loopModel: boolean;
}

export const DEFAULT_CONTROLS: BuddyControls = {
  state: "idle",
  who: "bunny",
  word: "ปา",
  source: "sliders",
  loud: 0.75,
  nasal: 15,
  air: 0,
  rhythm: false,
  hint: null,
  reduced: false,
  hold: null,
  loopModel: true,
};

/** Pause between repeats of the example word when it loops. */
export const MODEL_GAP_S = 0.6;

/** Syllable-like loudness envelope (≈ 2.2 syllables/s with short gaps below the minimum). */
export function rhythmEnvelope(t: number): number {
  const s = Math.sin(2 * Math.PI * 2.2 * t);
  return s > 0 ? 0.12 + 0.88 * Math.pow(s, 0.6) : 0.12;
}

export class BuddyController {
  c: BuddyControls;
  readonly out: BuddyOut = emptyBuddyOut();
  /** Last device reading (source "device"). */
  readonly device: LiveRead = emptyLiveRead();
  stateTime = 0;
  /** Particle clock: keeps flowing even when `hold` freezes the state. */
  fxTime = 0;
  /** Bumped on entering success / tryAgain (the models play their own one-shot gesture). */
  cheer = 0;
  ask = 0;
  /** Called once when a non-looping example word has finished (the lab then hands the turn to the child). */
  onModelDone: (() => void) | null = null;

  /** Subscribe to “the model finished saying the word once”; returns the unsubscribe. */
  whenModelDone(cb: () => void): () => void {
    this.onModelDone = cb;
    return () => {
      if (this.onModelDone === cb) this.onModelDone = null;
    };
  }
  private doneFired = false;
  private readonly frame: ScriptFrame = { mouth: 0, lips: 0, round: 0, oral: 0, nasal: 0, burst: 0 };
  private readonly live: BuddyLive = { loudness: 0, nasalance: 0, airflow: 0 };
  private readonly inp: BuddyInput;
  private readonly read: (now: number, into: LiveRead) => LiveRead;

  constructor(controls: Partial<BuddyControls> = {}, read?: (now: number, into: LiveRead) => LiveRead) {
    this.c = { ...DEFAULT_CONTROLS, ...controls };
    const reader = new BuddySignalReader();
    this.read = read ?? ((now, into) => reader.read(now, into));
    this.inp = { state: this.c.state, stateTime: 0, dt: 0, live: this.live, script: null, hint: null, reduced: false };
    if (this.c.state === "success") this.cheer++;
    if (this.c.state === "tryAgain") this.ask++;
  }

  set(patch: Partial<BuddyControls>): void {
    const prev = this.c.state;
    this.c = { ...this.c, ...patch };
    const restart = patch.state !== undefined && (patch.state !== prev || patch.state === "modelSpeaking" || patch.state === "success");
    if (restart) {
      this.stateTime = 0;
      this.doneFired = false;
      if (this.c.state === "success") this.cheer++;
      if (this.c.state === "tryAgain") this.ask++;
    }
  }

  /** Seconds into the current state that the picture shows. */
  shownTime(): number {
    return this.c.hold ?? this.stateTime;
  }

  tick(dtRaw: number, now: number): BuddyOut {
    const dt = Math.min(Math.max(0, dtRaw), 0.1);
    const c = this.c;
    this.stateTime += dt;
    this.fxTime += dt;
    const t = this.shownTime();

    if (c.source === "device") {
      const r = this.read(now, this.device);
      this.live.loudness = r.live.loudness;
      this.live.nasalance = r.live.nasalance;
      // a device without an airflow sensor sends no `airflow` field: the lab slider stands in (labelled on screen)
      this.live.airflow = r.hasAirflow ? r.live.airflow : c.air;
    } else {
      this.live.loudness = c.loud * (c.rhythm ? rhythmEnvelope(this.fxTime) : 1);
      this.live.nasalance = c.nasal;
      this.live.airflow = c.air;
    }

    let script: ScriptFrame | null = null;
    if (c.state === "modelSpeaking") {
      const s = scriptFor(c.word);
      const at = c.loopModel ? t % (s.duration + MODEL_GAP_S) : Math.min(t, s.duration);
      script = sampleScript(s, at, this.frame);
      if (!c.loopModel && c.hold === null && !this.doneFired && t >= s.duration + 0.15) {
        this.doneFired = true;
        this.onModelDone?.();
      }
    }

    const inp = this.inp;
    inp.state = this.c.state;
    inp.stateTime = this.shownTime();
    inp.dt = dt;
    inp.script = this.c.state === "modelSpeaking" ? script : null;
    inp.hint = this.c.hint;
    inp.reduced = this.c.reduced;
    return buddyDrive(inp, this.out, this.out);
  }
}
