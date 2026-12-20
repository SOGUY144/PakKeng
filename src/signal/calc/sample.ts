/**
 * The input of every module in src/signal/calc: one device window (one packet), plus the time it belongs to.
 *
 * This is a structural type on purpose: it matches the protocol-v2 reading fields (all optional) that the
 * transport layer adds to src/signal/types.ts, without importing them, so a `SignalSample` with the v2 fields
 * can be passed in as it is. `null` is accepted wherever the JSON protocol may send null (digital zero).
 *
 * Time `t` is in ms and must not go backwards within one call. Prefer a device-clock time (deviceMs, mapped onto
 * the page clock) when the packet carries one: receipt time jitters with Wi-Fi, device time does not. Whatever is
 * chosen, `t` and every `now` passed to BaselineCollector / DailyCheck must be on the SAME clock — mixing device
 * time with performance.now() drops samples or ends the daily check as noDevice.
 */
export interface CalcSample {
  t: number;
  /** The firmware's own speech gate (band level above its learned floor, 150 ms hangover). */
  speechDetected: boolean;
  /** 100·A_n/(A_n+A_o) computed by the device for this window — fallback when the RMS pair is missing. */
  nasalPercent?: number;
  /** Wide-band level of each channel, dBFS (DC removed). null or -Infinity = the channel sent only zeros. A pair. */
  nasalDb?: number | null;
  oralDb?: number | null;
  /** Linear RMS of the 350–650 Hz band of each channel, full scale = 1.0. A pair. */
  nasalRms?: number | null;
  oralRms?: number | null;
  /** A raw sample reached full scale in this window. */
  clip?: boolean;
  /** Nasal airflow, ≥ 0, unit "raw" or "ml/s" (the same unit throughout one session). */
  airflow?: number | null;
  seq?: number;
}

/** Which level a comparison uses: "band" = 350–650 Hz RMS in dBFS, "wide" = wide-band dBFS. Never mixed. */
export type LevelKind = "band" | "wide";

export interface ChannelPair {
  nasal: number;
  oral: number;
}

/** 20·log10(rms) with full scale 1.0. 0 → -Infinity (digital silence); missing / negative / NaN → null. */
export function rmsToDb(rms: number | null | undefined): number | null {
  if (rms === null || rms === undefined || Number.isNaN(rms) || rms < 0) return null;
  return rms === 0 ? -Infinity : 20 * Math.log10(rms);
}

/** One channel's dBFS value; null (JSON for digital zero) → -Infinity; undefined / NaN → undefined. */
function dbValue(v: number | null | undefined): number | undefined {
  if (v === null) return -Infinity;
  if (v === undefined || Number.isNaN(v)) return undefined;
  return v;
}

/**
 * Both channels' level of one kind, in dBFS. null when the sample does not carry that pair (or only half of it).
 * A digitally silent channel comes back as -Infinity, which every comparison treats as "dead".
 */
export function channelLevels(s: CalcSample, kind: LevelKind): ChannelPair | null {
  if (kind === "wide") {
    const nasal = dbValue(s.nasalDb);
    const oral = dbValue(s.oralDb);
    return nasal === undefined || oral === undefined ? null : { nasal, oral };
  }
  const nasal = s.nasalRms === null ? -Infinity : rmsToDb(s.nasalRms);
  const oral = s.oralRms === null ? -Infinity : rmsToDb(s.oralRms);
  return nasal === null || oral === null ? null : { nasal, oral };
}

/** Level kinds present in a sample, band first (band is what nasalance is computed from). */
export function levelKindsOf(s: CalcSample): LevelKind[] {
  const kinds: LevelKind[] = [];
  if (channelLevels(s, "band")) kinds.push("band");
  if (channelLevels(s, "wide")) kinds.push("wide");
  return kinds;
}

/** The band RMS pair as numbers ≥ 0, or null when it is missing or broken. */
export function rmsPair(s: CalcSample): ChannelPair | null {
  const n = s.nasalRms;
  const o = s.oralRms;
  if (typeof n !== "number" || typeof o !== "number" || !(n >= 0) || !(o >= 0)) return null;
  return { nasal: n, oral: o };
}

/** A finite airflow value, or null. */
export function airflowOf(s: CalcSample): number | null {
  return typeof s.airflow === "number" && Number.isFinite(s.airflow) ? s.airflow : null;
}
