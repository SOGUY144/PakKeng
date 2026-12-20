/**
 * Small, dependency-free statistics for the signal math. Every function returns NaN for an
 * empty input (never a made-up 0) so callers must decide what "no data" means.
 */

export function mean(xs: readonly number[]): number {
  if (xs.length === 0) return Number.NaN;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Sample standard deviation (n − 1). NaN for fewer than two values. */
export function sampleSd(xs: readonly number[]): number {
  if (xs.length < 2) return Number.NaN;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) * (x - m);
  return Math.sqrt(s / (xs.length - 1));
}

/** Percentile p (0–100) with linear interpolation between ranks (same as numpy's default). */
export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return Number.NaN;
  const sorted = [...xs].sort((a, b) => a - b);
  const rank = (Math.min(100, Math.max(0, p)) / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sorted[lo];
  // -Infinity (digital silence) must not turn into NaN through -Inf * 0
  if (!Number.isFinite(sorted[lo]) || !Number.isFinite(sorted[hi])) return rank - lo < 0.5 ? sorted[lo] : sorted[hi];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

export function median(xs: readonly number[]): number {
  return percentile(xs, 50);
}

/** Robust standard deviation: 1.4826 × median absolute deviation (equals the SD for normal data). */
export function madSd(xs: readonly number[]): number {
  if (xs.length === 0) return Number.NaN;
  const m = median(xs);
  return 1.4826 * median(xs.map((x) => Math.abs(x - m)));
}

/** Typical spacing of sample times in ms (median of positive steps), or `fallback` if it cannot be told. */
export function typicalStepMs(times: readonly number[], fallback: number): number {
  const steps: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const d = times[i] - times[i - 1];
    if (d > 0 && Number.isFinite(d)) steps.push(d);
  }
  return steps.length > 0 ? median(steps) : fallback;
}
