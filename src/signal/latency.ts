/**
 * Rolling record of "sample received → frame drawn" delay: how old the newest sample is when a game frame uses it
 * (receipt time in the browser → requestAnimationFrame). This is NOT end-to-end latency: voice → mic → the device's
 * 25 ms window → Wi-Fi → browser is not in it (no hardware measurement exists yet; docs/DEVICE_PROTOCOL.md describes
 * the slow-motion video check). Holds one source's records at a time, so demo and device numbers never mix.
 */
const SIZE = 120;
const buf: number[] = [];
let bufSource: string | null = null;

export function recordRenderDelay(ms: number, source = "mock"): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  if (source !== bufSource) {
    buf.length = 0;
    bufSource = source;
  }
  buf.push(ms);
  if (buf.length > SIZE) buf.shift();
}

/** Start over (the active source was switched). */
export function resetRenderDelay(): void {
  buf.length = 0;
  bufSource = null;
}

export function renderDelayStats(): { p50: number; p95: number; n: number; source: string } | null {
  if (buf.length < 10 || bufSource === null) return null;
  const s = [...buf].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
  return { p50: at(0.5), p95: at(0.95), n: s.length, source: bufSource };
}
