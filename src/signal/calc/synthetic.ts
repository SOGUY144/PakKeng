import { rmsToDb, type CalcSample } from "./sample";

/**
 * Synthetic device windows for tests and demos — no real child audio is ever needed to exercise the math.
 * Levels are given as band RMS (full scale 1.0); the wide-band level is derived from it with a fixed offset.
 */
export interface SynthSpec {
  /** Band RMS of each channel (linear, full scale 1.0). */
  nasalRms: number;
  oralRms: number;
  /** The firmware's speechDetected flag. Default false. */
  speech?: boolean;
  /** Wide-band level = band level + this many dB (speech has energy outside 350–650 Hz). Default 6. */
  wideAboveBandDb?: number;
  clip?: boolean;
  airflow?: number;
  /** Leave out the wide-band pair / the band pair / nasalPercent, to imitate older devices. */
  omit?: ReadonlyArray<"wide" | "band" | "percent">;
}

export const dbToRms = (db: number): number => 10 ** (db / 20);

/** Two independent sources add in power: √(a² + b²). */
export const addPower = (a: number, b: number): number => Math.sqrt(a * a + b * b);

export function synthSample(t: number, spec: SynthSpec): CalcSample {
  const { nasalRms: n, oralRms: o } = spec;
  const off = spec.wideAboveBandDb ?? 6;
  const omit = spec.omit ?? [];
  const s: CalcSample = { t, speechDetected: spec.speech ?? false };
  if (!omit.includes("percent")) s.nasalPercent = n + o > 0 ? (100 * n) / (n + o) : 0;
  if (!omit.includes("band")) {
    s.nasalRms = n;
    s.oralRms = o;
  }
  if (!omit.includes("wide")) {
    s.nasalDb = n > 0 ? (rmsToDb(n) as number) + off : null;
    s.oralDb = o > 0 ? (rmsToDb(o) as number) + off : null;
  }
  if (spec.clip) s.clip = true;
  if (spec.airflow !== undefined) s.airflow = spec.airflow;
  return s;
}

/** Windows every `frameMs` from `startT` (inclusive) to `startT + durationMs` (exclusive). */
export function synthRun(
  startT: number,
  durationMs: number,
  spec: SynthSpec | ((t: number, i: number) => SynthSpec),
  frameMs = 25,
): CalcSample[] {
  const out: CalcSample[] = [];
  const n = Math.round(durationMs / frameMs);
  for (let i = 0; i < n; i++) {
    const t = startT + i * frameMs;
    out.push(synthSample(t, typeof spec === "function" ? spec(t, i) : spec));
  }
  return out;
}
