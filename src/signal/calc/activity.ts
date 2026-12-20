import { floorsFor, type BaselineResult } from "./baseline";
import { channelLevels, type CalcSample, type LevelKind } from "./sample";

/**
 * Speech activity relative to the noise baseline (brief 4.2 "only count real speech", 4.3 "must be loud enough").
 *
 * A window starts speech only when the louder channel (each channel against its own floor) is ≥ floor + marginDb
 * AND ≥ an absolute level, AND (by default) the firmware also says speechDetected, for at least onsetHoldMs.
 * Speech continues while the level stays ≥ floor + releaseMarginDb (hysteresis) and ends hangoverMs after the
 * last such window. Only windows that clear the full onset rule inside a speech segment are `useForNasalance`:
 * the onset hold, the dips and the hangover tail keep a word in one piece but never feed the ratio (room noise in
 * those windows pulls nasalance toward 50 %).
 */
export const ACTIVITY_DEFAULTS = {
  /** Onset margin over the noise floor, dB (brief asks 10–15). At +12 dB equal noise on both channels biases a true 20 % to ≈ 25 %. */
  marginDb: 12,
  /** Keep-going margin (hysteresis). The firmware uses +10 / +6. */
  releaseMarginDb: 6,
  /**
   * Never speech below this level, however quiet the room (dBFS). Wide −55 ≈ 65 dB SPL at the mic: soft speech
   * 3–5 cm from the lips is ≈ −44 dBFS, a whisper ≈ −55 to −65. Band −60: voiced speech has most of its energy
   * near 350–650 Hz, a whisper has little. The same hysteresis width applies: speech holds down to absolute − 6 dB.
   */
  absoluteMinDb: { band: -60, wide: -55 } as Record<LevelKind, number>,
  /**
   * Loudness must last this long before windows count: the first loud window starts the clock and speech is
   * confirmed on the first window ≥ 50 ms later — the 3rd consecutive 25 ms window (≈ 75 ms of sound). Rejects
   * taps and clicks; the 2 unconfirmed windows are never used for nasalance.
   */
  onsetHoldMs: 50,
  /** A segment ends this long after the last window above the release margin (same as the firmware). */
  hangoverMs: 150,
  /** "both" = level rule AND firmware speechDetected; "level" = ignore the firmware; "firmware" = ignore levels. */
  combine: "both" as ActivityCombine,
  /** "auto" = band when the sample and the floors have it, else wide-band. */
  levelKind: "auto" as "auto" | LevelKind,
  /** true = windows without any level data are never speech (an old device can then never be measured). */
  requireLevel: false,
  /** Wide-band level at or below this = dead channel (QUALITY_DEFAULTS.deadDb). Band: only digital zero. */
  deadDb: -96,
  /** A hole in the data longer than this (the processor's stale limit) ends any segment: unknown audio is never bridged. */
  maxGapMs: 300,
};

export type ActivityCombine = "both" | "level" | "firmware";
export type ActivityConfig = typeof ACTIVITY_DEFAULTS;
export type ChannelFloors = { nasal: number | null; oral: number | null };

/** Why a window is (not) used for nasalance — for the adult corner and for tests. */
export type FrameWhy =
  | "used"
  | "quiet"
  | "below-absolute"
  | "firmware-silent"
  | "onset-hold"
  | "weak"
  | "hangover"
  | "clip"
  | "channel"
  | "no-level";

export interface ActivityFrame {
  sample: CalcSample;
  t: number;
  /** Level kind the loudness rule used; null = no level rule (firmware only). */
  kind: LevelKind | null;
  /** Louder channel, dBFS. */
  levelDb: number | null;
  /** Each channel above its own floor, dB; null when the floor is unknown. */
  nasalAboveDb: number | null;
  oralAboveDb: number | null;
  /** max(nasalAboveDb, oralAboveDb). */
  aboveFloorDb: number | null;
  /** This window alone meets the onset rule (relative + absolute + firmware per `combine`). */
  loud: boolean;
  /** Inside a speech segment (after the onset hold, including dips and the hangover). */
  active: boolean;
  useForNasalance: boolean;
  why: FrameWhy;
}

export interface ActivityOptions {
  /** Floors come from here… */
  baseline?: BaselineResult | null;
  /** …or are given directly (wins over `baseline`). */
  floors?: Partial<Record<LevelKind, ChannelFloors | null>>;
  config?: Partial<ActivityConfig>;
}

const AUTO_KINDS: readonly LevelKind[] = ["band", "wide"];

export class ActivityDetector {
  private readonly cfg: ActivityConfig;
  private readonly floors: Partial<Record<LevelKind, ChannelFloors | null>>;
  private active = false;
  private pendingSince: number | null = null;
  private lastHoldT = Number.NEGATIVE_INFINITY;
  private lastT: number | null = null;

  constructor(opts: ActivityOptions = {}) {
    this.cfg = { ...ACTIVITY_DEFAULTS, ...opts.config };
    this.floors = opts.floors ?? {
      band: floorsFor(opts.baseline, "band"),
      wide: floorsFor(opts.baseline, "wide"),
    };
  }

  reset(): void {
    this.active = false;
    this.pendingSince = null;
    this.lastHoldT = Number.NEGATIVE_INFINITY;
    this.lastT = null;
  }

  private pickKind(s: CalcSample): { kind: LevelKind; floors: ChannelFloors | null } | null {
    if (this.cfg.combine === "firmware") return null;
    const kinds = this.cfg.levelKind === "auto" ? AUTO_KINDS : [this.cfg.levelKind];
    const usable = (f: ChannelFloors | null | undefined) => !!f && (f.nasal !== null || f.oral !== null);
    for (const k of kinds) if (channelLevels(s, k) && usable(this.floors[k])) return { kind: k, floors: this.floors[k]! };
    for (const k of kinds) if (channelLevels(s, k)) return { kind: k, floors: null };
    return null;
  }

  step(s: CalcSample): ActivityFrame {
    const cfg = this.cfg;
    if (this.lastT !== null && s.t - this.lastT > cfg.maxGapMs) this.reset();
    this.lastT = s.t;
    const picked = this.pickKind(s);
    const kind = picked?.kind ?? null;
    const lv = kind ? channelLevels(s, kind) : null;

    let levelDb: number | null = null;
    let nasalAboveDb: number | null = null;
    let oralAboveDb: number | null = null;
    let aboveFloorDb: number | null = null;
    let dead = false;
    let levelOnset: boolean;
    let levelHold: boolean;
    let relOnset = true;

    if (lv && kind) {
      const isDead = (v: number) => !Number.isFinite(v) || (kind === "wide" && v <= cfg.deadDb);
      dead = isDead(lv.nasal) || isDead(lv.oral);
      levelDb = Math.max(lv.nasal, lv.oral);
      const f = picked!.floors;
      if (f) {
        if (f.nasal !== null && Number.isFinite(lv.nasal)) nasalAboveDb = lv.nasal - f.nasal;
        if (f.oral !== null && Number.isFinite(lv.oral)) oralAboveDb = lv.oral - f.oral;
        const ups = [nasalAboveDb, oralAboveDb].filter((v) => v !== null);
        aboveFloorDb = ups.length > 0 ? Math.max(...ups) : null;
      }
      // One channel must meet both the margin over its own floor and the absolute level.
      const gap = cfg.marginDb - cfg.releaseMarginDb;
      const abs = cfg.absoluteMinDb[kind];
      const noFloor = aboveFloorDb === null;
      const chans = [
        { level: lv.nasal, up: nasalAboveDb },
        { level: lv.oral, up: oralAboveDb },
      ];
      const meets = (margin: number, minLevel: number) =>
        chans.some((c) => Number.isFinite(c.level) && c.level >= minLevel && (noFloor || (c.up !== null && c.up >= margin)));
      relOnset = noFloor || chans.some((c) => c.up !== null && c.up >= cfg.marginDb);
      levelOnset = !dead && meets(cfg.marginDb, abs);
      levelHold = !dead && meets(cfg.releaseMarginDb, abs - gap);
    } else {
      // No level data (or combine = "firmware"): only the firmware can say speech, unless levels are required.
      const allowed = cfg.combine === "firmware" || (!cfg.requireLevel && cfg.combine === "both");
      levelOnset = allowed;
      levelHold = allowed;
    }

    const fw = s.speechDetected;
    const useFw = cfg.combine !== "level";
    const onsetOk = levelOnset && (!useFw || fw);
    const holdOk = levelHold && (!useFw || fw);

    let pending = false;
    if (!this.active) {
      if (onsetOk) {
        if (this.pendingSince === null) this.pendingSince = s.t;
        if (s.t - this.pendingSince >= cfg.onsetHoldMs) {
          this.active = true;
          this.lastHoldT = s.t;
        } else pending = true;
      } else this.pendingSince = null;
    } else if (holdOk) {
      this.lastHoldT = s.t;
    } else if (s.t - this.lastHoldT > cfg.hangoverMs) {
      this.active = false;
      this.pendingSince = null;
    }

    const clip = s.clip === true;
    let why: FrameWhy;
    if (dead) why = "channel";
    else if (!lv && cfg.combine !== "firmware" && !levelOnset) why = "no-level";
    else if (this.active) why = onsetOk ? (clip ? "clip" : "used") : holdOk ? "weak" : "hangover";
    else if (pending) why = "onset-hold";
    else if (lv && levelOnset && useFw && !fw) why = "firmware-silent";
    else if (lv && relOnset && !levelOnset) why = "below-absolute";
    else why = "quiet";

    return {
      sample: s,
      t: s.t,
      kind,
      levelDb,
      nasalAboveDb,
      oralAboveDb,
      aboveFloorDb,
      loud: onsetOk,
      active: this.active,
      useForNasalance: why === "used",
      why,
    };
  }
}

/** Run a fresh detector over a whole recording (samples in time order). */
export function detectActivity(samples: readonly CalcSample[], opts: ActivityOptions = {}): ActivityFrame[] {
  const d = new ActivityDetector(opts);
  return samples.map((s) => d.step(s));
}

export interface SpeechSegment {
  /** Index of the first window (onset-hold windows included: that is where the voice began). */
  startIndex: number;
  /** Index of the last active window (inclusive; the hangover is part of the segment). */
  endIndex: number;
  startT: number;
  endT: number;
}

/** Contiguous speech segments of a detected recording. */
export function speechSegments(frames: readonly ActivityFrame[]): SpeechSegment[] {
  const out: SpeechSegment[] = [];
  let i = 0;
  while (i < frames.length) {
    if (!frames[i].active) {
      i++;
      continue;
    }
    let start = i;
    while (start > 0 && frames[start - 1].why === "onset-hold") start--;
    let end = i;
    while (end + 1 < frames.length && frames[end + 1].active) end++;
    out.push({ startIndex: start, endIndex: end, startT: frames[start].t, endT: frames[end].t });
    i = end + 1;
  }
  return out;
}
