import { SampleRing } from "./sampleBuffer";
import type { ConnectionState, DeviceIdentity, SampleBatch, SignalSample, SignalSource } from "./types";

export type SpeechMode = "off" | "on" | "bursts";
export type ValuePattern = "manual" | "ramp" | "oscillate";
/** Simulated loudness of the child's voice at the mics. */
export type VoiceLevel = "normal" | "quiet" | "loud";
/** Simulated mic wiring: both alive, or one INMP441 channel dead (digital silence). */
export type MicChannels = "both" | "nasal-missing" | "oral-missing";
/**
 * Simulated nasal airflow sensor (the third value):
 * - "none": no airflow field at all (today's firmware has no sensor)
 * - "voice": flow follows the nasal share while speaking (nasal sounds let air out of the nose), none in silence
 * - "leak": as "voice", plus a puff of air through the nose on each simulated pressure consonant (nasal air emission)
 * - "steady": air through the nose at full strength for as long as there is speech
 * - "still": the sensor is there and reads 0
 * - "breath": as "voice", plus slow nose breathing between words (what scoring has to cut out)
 * Not to be confused with `leak` below (the phone speaker leaking into the mics).
 */
export type AirflowPattern = "none" | "voice" | "still" | "leak" | "steady" | "breath";
/** The simulated sensor itself: sending, unplugged, or not part of the device. Without it a packet has no airflow value. */
export type AirflowSensor = "on" | "lost" | "none";

export interface MockParams {
  /** Slider value: simulated oral % (nasal = 100 - oral). */
  oralPercent: number;
  speechMode: SpeechMode;
  /** True while the "hold to speak" button / Space key is held. */
  holding: boolean;
  pattern: ValuePattern;
  /** Oral-% centre used by the "oscillate near threshold" pattern. Set by the active screen. */
  oscillateCenter: number;
  /** Simulated device link. */
  linkUp: boolean;
  level: VoiceLevel;
  channels: MicChannels;
  /** Demo option: the phone speaker playing the example word leaks into the mics. */
  leak: boolean;
  /** Set by the demo panel while an example word is playing (used only when `leak` is on). */
  speaker: boolean;
  /** Simulated nasal airflow pattern (see AirflowPattern). */
  airflowPattern: AirflowPattern;
  airflowSensor: AirflowSensor;
  /** Peak simulated airflow, 0–100 in the mock's "raw" units (not ml/s). */
  airflowLevel: number;
}

/** Deterministic reset target for the demo "รีเซ็ต" button. */
export const MOCK_DEFAULTS: MockParams = {
  oralPercent: 75,
  speechMode: "off",
  holding: false,
  pattern: "manual",
  oscillateCenter: 70,
  linkUp: true,
  level: "normal",
  channels: "both",
  leak: false,
  speaker: false,
  airflowPattern: "voice",
  airflowSensor: "on",
  airflowLevel: 40,
};

/** Demo parameters (documented in DECISIONS.md) — not hardware facts. */
export const MOCK_TICK_MS = 20; // 50 Hz
export const MOCK_CONNECT_DELAY_MS = 800;
export const BURST_ON_MS = 1200;
export const BURST_PERIOD_MS = 2000;
export const RAMP_MIN = 40;
export const RAMP_MAX = 95;
export const RAMP_PERIOD_MS = 8000;
export const OSC_AMPLITUDE = 3;
export const OSC_PERIOD_MS = 1400;
/** Simulated loudest-channel level while speaking (dBFS) and the noise floor of a live mic. */
export const MOCK_LEVEL_DB: Record<VoiceLevel, number> = { normal: -22, quiet: -52, loud: 0 };
export const MOCK_FLOOR_DB = -80;
/** The simulated device announces itself like a v2 device would (records made in demo mode say so). */
export const MOCK_DEVICE_ID = "MOCK-0001";
export const MOCK_FW = "mock";
/** "leak" airflow: one pressure consonant every 450 ms ("ปา ปา ปา"), the nose puff lasting 120 ms. */
export const AIRFLOW_PUFF_PERIOD_MS = 450;
export const AIRFLOW_PUFF_MS = 120;
/** "breath" airflow: one slow nose breath every 3 s between words. */
export const BREATH_PERIOD_MS = 3000;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ampDb = (share: number) => 20 * Math.log10(Math.max(share, 0.02));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Pure: simulated oral % at `elapsedMs` since the pattern started. */
export function mockOralAt(params: MockParams, elapsedMs: number): number {
  switch (params.pattern) {
    case "manual":
      return clamp(params.oralPercent, 0, 100);
    case "ramp": {
      // Triangle wave RAMP_MIN → RAMP_MAX → RAMP_MIN
      const phase = (elapsedMs % RAMP_PERIOD_MS) / RAMP_PERIOD_MS;
      const tri = phase < 0.5 ? phase * 2 : 2 - phase * 2;
      return RAMP_MIN + (RAMP_MAX - RAMP_MIN) * tri;
    }
    case "oscillate":
      return clamp(
        params.oscillateCenter + OSC_AMPLITUDE * Math.sin((2 * Math.PI * elapsedMs) / OSC_PERIOD_MS),
        0,
        100,
      );
  }
}

/** Pure: simulated speechDetected at `elapsedMs` since the speech mode started. */
export function mockSpeechAt(params: MockParams, elapsedMs: number): boolean {
  if (params.holding) return true;
  if (params.leak && params.speaker) return true;
  switch (params.speechMode) {
    case "off":
      return false;
    case "on":
      return true;
    case "bursts":
      return elapsedMs % BURST_PERIOD_MS < BURST_ON_MS;
  }
}

/**
 * Pure: the device fields for one simulated window. Amplitudes split by the nasal share
 * (nasalance = A_nasal / (A_nasal + A_oral)), so a dead channel also skews nasalPercent — as real hardware would.
 * nasalRms / oralRms (v2) are chosen so the web's own formula gives back exactly this nasalPercent.
 */
export function mockReading(params: MockParams, oral: number, speech: boolean) {
  const share = clamp(100 - oral, 0, 100) / 100;
  const base = speech ? MOCK_LEVEL_DB[params.level] : MOCK_FLOOR_DB;
  let nasalDb = speech ? base + ampDb(share) : base;
  let oralDb = speech ? base + ampDb(1 - share) : base;
  let nasalPercent = Math.round(share * 1000) / 10;
  if (params.channels === "nasal-missing") {
    nasalDb = -Infinity;
    nasalPercent = 0;
  } else if (params.channels === "oral-missing") {
    oralDb = -Infinity;
    nasalPercent = 100;
  }
  const amp = 10 ** (base / 20);
  return {
    nasalPercent,
    speechDetected: speech,
    nasalDb: Math.round(nasalDb * 10) / 10,
    oralDb: Math.round(oralDb * 10) / 10,
    clip: speech && params.level === "loud",
    nasalRms: params.channels === "nasal-missing" ? 0 : (amp * nasalPercent) / 100,
    oralRms: params.channels === "oral-missing" ? 0 : (amp * (100 - nasalPercent)) / 100,
  };
}

/**
 * Pure: simulated nasal airflow ("raw" units, 0–100) at `elapsedMs` since the airflow pattern started.
 * `nasalShare` = 0–1. undefined = no sensor ("none").
 */
export function mockAirflowAt(params: MockParams, elapsedMs: number, speech: boolean, nasalShare: number): number | undefined {
  if (params.airflowSensor !== "on" || params.airflowPattern === "none") return undefined;
  if (params.airflowPattern === "still") return 0;
  const level = clamp(params.airflowLevel, 0, 100);
  if (params.airflowPattern === "steady") return speech ? round1(level) : 0;
  const voice = speech ? level * clamp(nasalShare, 0, 1) : 0;
  if (params.airflowPattern === "leak" && speech && elapsedMs % AIRFLOW_PUFF_PERIOD_MS < AIRFLOW_PUFF_MS) {
    return round1(Math.max(voice, level));
  }
  if (params.airflowPattern === "breath" && !speech) {
    return round1((level * (1 - Math.cos((2 * Math.PI * elapsedMs) / BREATH_PERIOD_MS))) / 2);
  }
  return round1(voice);
}

export class MockSignalSource implements SignalSource {
  readonly kind = "mock" as const;
  private params: MockParams = { ...MOCK_DEFAULTS };
  private sample: SignalSample | null = null;
  private ring = new SampleRing();
  private seq = 0;
  private bootAt: number;
  private airflowStart = 0;
  private conn: ConnectionState = "connected";
  private timer: ReturnType<typeof setInterval> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private patternStart = 0;
  private speechStart = 0;
  private listeners = new Set<() => void>();
  private now: () => number;

  constructor(now: () => number = () => performance.now()) {
    this.now = now;
    this.patternStart = now();
    this.speechStart = now();
    this.airflowStart = now();
    this.bootAt = now();
  }

  getParams(): MockParams {
    return this.params;
  }

  latest(): SignalSample | null {
    return this.sample;
  }

  samplesSince(cursor: number): SampleBatch {
    return this.ring.since(cursor);
  }

  identity(): DeviceIdentity {
    return { deviceId: MOCK_DEVICE_ID, fw: MOCK_FW };
  }

  connection(): ConnectionState {
    return this.conn;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setParams(patch: Partial<MockParams>): void {
    const prev = this.params;
    const next = { ...prev, ...patch };
    this.params = next;
    if (patch.pattern !== undefined && patch.pattern !== prev.pattern) this.patternStart = this.now();
    if (patch.speechMode !== undefined && patch.speechMode !== prev.speechMode) this.speechStart = this.now();
    if (patch.airflowPattern !== undefined && patch.airflowPattern !== prev.airflowPattern) this.airflowStart = this.now();
    if (patch.linkUp !== undefined && patch.linkUp !== prev.linkUp) this.applyLink(next.linkUp);
    // Emit immediately so the UI reacts on the next frame instead of waiting for the tick.
    this.tick();
    this.emit();
  }

  reset(): void {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
    this.params = { ...MOCK_DEFAULTS };
    this.conn = "connected";
    this.patternStart = this.now();
    this.speechStart = this.now();
    this.airflowStart = this.now();
    this.tick();
    this.emit();
  }

  start(): void {
    if (this.timer) return;
    this.tick();
    this.timer = setInterval(() => this.tick(), MOCK_TICK_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Produce one sample from the current parameters (no sample while the link is down). */
  tick(): void {
    if (this.conn !== "connected") return;
    const now = this.now();
    const oral = mockOralAt(this.params, now - this.patternStart);
    const speech = mockSpeechAt(this.params, now - this.speechStart);
    const s: SignalSample = {
      ...mockReading(this.params, oral, speech),
      seq: this.seq,
      deviceId: MOCK_DEVICE_ID,
      fw: MOCK_FW,
      deviceMs: Math.floor(now - this.bootAt) >>> 0,
      t: now,
    };
    const airflow = mockAirflowAt(this.params, now - this.airflowStart, speech, (100 - oral) / 100);
    if (airflow !== undefined) {
      s.airflow = airflow;
      s.airflowUnit = "raw";
    }
    this.seq = (this.seq + 1) >>> 0;
    this.sample = s;
    this.ring.push(s);
  }

  private applyLink(up: boolean): void {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
    // Nothing from before the drop may be read after it (no stale packet survives a reconnect).
    this.sample = null;
    this.ring.clear();
    if (!up) {
      this.conn = "disconnected";
      return;
    }
    this.conn = "connecting";
    this.connectTimer = setTimeout(() => {
      this.conn = "connected";
      this.connectTimer = null;
      this.tick();
      this.emit();
    }, MOCK_CONNECT_DELAY_MS);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}
