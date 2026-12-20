import { describe, expect, it } from "vitest";
import { SignalProcessor, type SignalFrame } from "../signal/SignalProcessor";
import type { SignalSample } from "../signal/types";
import { SEGMENTER_DEFAULTS, SpeechSegmenter, type SegmentEvent } from "./segmenter";

/** One stretch of device packets: `db` = level of both channels (omit = the device sends no levels). */
interface Stretch {
  ms: number;
  nasal: number | ((i: number) => number);
  speech: boolean;
  db?: number;
}

const HZ = 40;
const PERIOD = 1000 / HZ;

/** Packets as the firmware sends them: one per 25 ms window, receipt time 3 ms after the window closes. */
function packets(stretches: Stretch[]): SignalSample[] {
  const out: SignalSample[] = [];
  let i = 0;
  for (const s of stretches) {
    const n = Math.round(s.ms / PERIOD);
    for (let k = 0; k < n; k++, i++) {
      const deviceMs = Math.round((i + 1) * PERIOD);
      out.push({
        nasalPercent: typeof s.nasal === "function" ? s.nasal(i) : s.nasal,
        speechDetected: s.speech,
        ...(s.db !== undefined ? { nasalDb: s.db, oralDb: s.db } : {}),
        seq: i,
        deviceMs,
        t: deviceMs + 3,
      });
    }
  }
  return out;
}

type Timed = SegmentEvent & { at: number };

/**
 * Plays packets into processor + segmenter at a frame rate, the way the game loop does: each frame gets every packet
 * that arrived since the previous one. `stall` = no frames in [from, to) (main thread blocked). `oldWay` = the code
 * before this change: one latest() per frame and frames without their samples.
 */
function play(list: SignalSample[], fps: number, opts: { stall?: [number, number]; oldWay?: boolean; seg?: SpeechSegmenter } = {}) {
  const seg = opts.seg ?? new SpeechSegmenter();
  const proc = new SignalProcessor();
  const dt = 1000 / fps;
  const events: Timed[] = [];
  let i = 0;
  let latest: SignalSample | null = null;
  const end = list[list.length - 1].t;
  for (let now = dt; now <= end; now += dt) {
    if (opts.stall && now >= opts.stall[0] && now < opts.stall[1]) continue;
    const batch: SignalSample[] = [];
    while (i < list.length && list[i].t <= now) {
      latest = list[i++];
      batch.push(latest);
    }
    const frame: SignalFrame = opts.oldWay ? { ...proc.step(latest, "connected", now), samples: undefined } : proc.step(latest, "connected", now, batch);
    const ev = seg.update(frame, now);
    if (ev) events.push({ ...ev, at: now });
  }
  return events;
}

const ends = (events: Timed[]) => events.flatMap((e) => (e.type === "end" ? [e.stats] : []));

describe("SpeechSegmenter — the segment mean uses device packets, not frames", () => {
  it("leaves the firmware's 150 ms speech-hangover tail out of the mean (room noise never drags it toward 50%)", () => {
    // 600 ms of speech at 20%, then the device's 150 ms hangover: still "speech", but it is the room (~50%)
    const list = packets([
      { ms: 600, nasal: 20, speech: true, db: -25 },
      { ms: 150, nasal: 50, speech: true, db: -25 },
      { ms: 400, nasal: 50, speech: false, db: -70 },
    ]);
    const [stats] = ends(play(list, 60));
    expect(stats.meanNasal).toBe(20);
    expect(stats.samples).toBe(24);
    expect(stats.basis).toBe("packets");
    // the old frame mean let the tail in
    const [old] = ends(play(list, 60, { oldWay: true }));
    expect(old.meanNasal).toBeGreaterThan(25);
  });

  it("leaves packets below the quiet level out of the mean (a pause inside a word the device still calls speech)", () => {
    const list = packets([
      { ms: 300, nasal: 20, speech: true, db: -25 },
      { ms: 100, nasal: 50, speech: true, db: -60 },
      { ms: 300, nasal: 20, speech: true, db: -25 },
      { ms: 400, nasal: 50, speech: false, db: -70 },
    ]);
    const [stats] = ends(play(list, 60));
    expect(stats.meanNasal).toBe(20);
    expect(stats.samples).toBe(12 + 12 - 6); // the dip is out, and so is the last 150 ms (tail)
  });

  it("counts every packet exactly once at 60 fps, 30 fps and across a 500 ms stall", () => {
    // every 4th packet is 100, the rest 0 — at 30 fps the old one-latest()-per-frame read skipped exactly those
    const list = packets([
      { ms: 1000, nasal: (i) => (i % 4 === 3 ? 100 : 0), speech: true, db: -25 },
      { ms: 400, nasal: 50, speech: false, db: -70 },
    ]);
    const counted = list.slice(0, 40 - 6); // all voiced packets but the 150 ms tail
    const truth = counted.reduce((s, p) => s + p.nasalPercent, 0) / counted.length;
    for (const run of [play(list, 60), play(list, 30), play(list, 60, { stall: [300, 800] }), play(list, 144)]) {
      const [stats] = ends(run);
      expect(stats.samples).toBe(counted.length);
      expect(stats.meanNasal).toBeCloseTo(truth, 10);
    }
    const [old] = ends(play(list, 30, { oldWay: true }));
    expect(old.meanNasal).toBeLessThan(truth - 20); // the bug this fixes
  });

  it("uses the device clock (deviceMs) for the tail when packets arrive in bursts", () => {
    // Wi-Fi delivers four 25 ms windows at a time: receipt times say nothing about where the tail starts
    const list: SignalSample[] = [];
    for (let i = 0; i < 30; i++) {
      list.push({ nasalPercent: 20, speechDetected: i < 20, nasalDb: -25, oralDb: -25, seq: i, deviceMs: 25 * i, t: 100 * Math.floor(i / 4) + 101 });
    }
    const [stats] = ends(play(list, 60));
    expect(stats.samples).toBe(20 - 6);
  });

  it("the tail length is a setting (0 = keep every voiced packet)", () => {
    const list = packets([
      { ms: 600, nasal: 20, speech: true, db: -25 },
      { ms: 150, nasal: 50, speech: true, db: -25 },
      { ms: 400, nasal: 50, speech: false, db: -70 },
    ]);
    expect(SEGMENTER_DEFAULTS.deviceTailMs).toBe(150);
    const [stats] = ends(play(list, 60, { seg: new SpeechSegmenter({ deviceTailMs: 0 }) }));
    expect(stats.samples).toBe(30);
    expect(stats.meanNasal).toBeCloseTo((24 * 20 + 6 * 50) / 30, 10);
  });

  it("a whole attempt below the quiet level still ends (the game says 'a bit louder'), averaged over every voiced packet", () => {
    const list = packets([
      { ms: 600, nasal: 30, speech: true, db: -60 },
      { ms: 400, nasal: 50, speech: false, db: -75 },
    ]);
    const [stats] = ends(play(list, 60));
    expect(stats.basis).toBe("all-voiced");
    expect(stats.meanNasal).toBe(30);
  });

  it("devices without level fields: only the tail rule applies", () => {
    const list = packets([
      { ms: 600, nasal: 20, speech: true },
      { ms: 150, nasal: 50, speech: true },
      { ms: 400, nasal: 50, speech: false },
    ]);
    const [stats] = ends(play(list, 60));
    expect(stats.meanNasal).toBe(20);
  });

  it("start and end events come at exactly the same frames as before (only the mean changed)", () => {
    const list = packets([
      { ms: 200, nasal: 30, speech: false, db: -70 },
      { ms: 700, nasal: 20, speech: true, db: -25 },
      { ms: 150, nasal: 50, speech: true, db: -60 },
      { ms: 500, nasal: 50, speech: false, db: -70 },
      { ms: 100, nasal: 20, speech: true, db: -25 }, // a blip: discarded as too short
      { ms: 500, nasal: 50, speech: false, db: -70 },
      { ms: 1200, nasal: 35, speech: true, db: -25 },
      { ms: 500, nasal: 50, speech: false, db: -70 },
    ]);
    for (const fps of [30, 60]) {
      const now = play(list, fps).map((e) => `${e.type}@${e.at.toFixed(3)}`);
      const before = play(list, fps, { oldWay: true }).map((e) => `${e.type}@${e.at.toFixed(3)}`);
      expect(now).toEqual(before);
      expect(now.filter((e) => e.startsWith("end"))).toHaveLength(2);
    }
  });

  it("flush() mid-word keeps the newest packets: the child is still speaking, so they are not a tail", () => {
    const seg = new SpeechSegmenter();
    const proc = new SignalProcessor();
    const list = packets([
      { ms: 400, nasal: 20, speech: true, db: -25 },
      { ms: 200, nasal: 40, speech: true, db: -25 },
    ]);
    let i = 0;
    let latest: SignalSample | null = null;
    for (let now = 1000 / 60; i < list.length; now += 1000 / 60) {
      const batch: SignalSample[] = [];
      while (i < list.length && list[i].t <= now) batch.push((latest = list[i++]));
      seg.update(proc.step(latest, "connected", now, batch), now);
    }
    const ev = seg.flush();
    expect(ev?.type).toBe("end");
    if (ev?.type !== "end") return;
    expect(ev.stats.samples).toBe(24);
    expect(ev.stats.meanNasal).toBeCloseTo((16 * 20 + 8 * 40) / 24, 10);
  });

  it("frames built by hand (no samples) keep the old per-frame mean", () => {
    const seg = new SpeechSegmenter();
    const frame = (nasal: number | null): SignalFrame => ({
      status: nasal === null ? "silent" : "ok",
      valid: true,
      speaking: nasal !== null,
      nasalRaw: nasal,
      nasal,
      oral: nasal === null ? null : 100 - nasal,
      quality: { known: false, levelDb: null, nasalDb: null, oralDb: null, clip: false, channels: "unknown" },
      sampleT: 0,
    });
    let t = 0;
    for (let k = 0; k < 20; k++) seg.update(frame(k < 10 ? 10 : 30), (t += 20));
    let ev: SegmentEvent | null = null;
    while (!ev) ev = seg.update(frame(null), (t += 20));
    expect(ev.type).toBe("end");
    if (ev.type !== "end") return;
    expect(ev.stats.basis).toBe("frames");
    expect(ev.stats.meanNasal).toBe(20);
  });
});
