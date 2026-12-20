import { describe, expect, it } from "vitest";
import { BUDDY_TUNE, buddyDrive, emptyBuddyOut, type BuddyInput, type BuddyLive, type BuddyOut, type ScriptFrame } from "./buddyDrive";

const LOUD = 0.8;
const live = (p: Partial<BuddyLive> = {}): BuddyLive => ({ loudness: LOUD, nasalance: 15, airflow: 0, ...p });

function input(p: Partial<BuddyInput> = {}): BuddyInput {
  return { state: "listening", stateTime: 0, dt: 1 / 60, live: live(), script: null, hint: null, reduced: false, ...p };
}

/** Run the drive for `seconds` with a fixed input (60 fps unless `dt` is given), starting from rest. */
function settle(p: Partial<BuddyInput>, seconds = 0.5, dt = 1 / 60, from: BuddyOut | null = null): BuddyOut {
  let out = from;
  let t = p.stateTime ?? 0;
  for (let k = 0; k < Math.round(seconds / dt); k++) {
    t += dt;
    out = buddyDrive(input({ ...p, dt, stateTime: t }), out);
  }
  return out as BuddyOut;
}

const silentFx = (o: BuddyOut) => [o.oralPuff, o.nasalRings, o.nasalMist, o.cleanOral, o.burst];

describe("buddyDrive: nothing shows below the minimum loudness", () => {
  it("a quiet voice gives no air, no rings, no mist — even with a very nasal value and strong airflow", () => {
    const o = settle({ live: live({ loudness: BUDDY_TUNE.minLoud - 0.05, nasalance: 70, airflow: 0.9 }) });
    expect(silentFx(o)).toEqual([0, 0, 0, 0, 0]);
    expect(o.gate).toBe(0);
  });

  it("a voice that is heard but too soft is flagged (the buddy asks for a bigger voice), never shown as a pass", () => {
    const o = settle({ live: live({ loudness: 0.2, nasalance: 10 }) });
    expect(o.tooQuiet).toBe(true);
    expect(o.cleanOral).toBe(0);
  });

  it("effects disappear within ~0.1 s when the voice stops", () => {
    const speaking = settle({ live: live({ nasalance: 60, airflow: 0.8 }) });
    expect(speaking.nasalRings).toBeGreaterThan(0.5);
    const after = settle({ live: live({ loudness: 0, nasalance: 60, airflow: 0.8 }) }, 0.1, 1 / 60, speaking);
    expect(silentFx(after)).toEqual([0, 0, 0, 0, 0]);
  });

  it("does not flicker on and off around the threshold (small hysteresis)", () => {
    const on = settle({ live: live({ loudness: BUDDY_TUNE.minLoud + 0.01 }) });
    expect(on.gate).toBe(1);
    const dip = settle({ live: live({ loudness: BUDDY_TUNE.minLoud - 0.02 }) }, 0.1, 1 / 60, on);
    expect(dip.gate).toBe(1);
  });
});

describe("buddyDrive: the picture uses the relative nasal vs oral value, not raw loudness", () => {
  it("clean oral speech → mouth air with sparkle, no nasal effects", () => {
    const o = settle({ live: live({ nasalance: 15, airflow: 0 }) });
    expect(o.oralPuff).toBeGreaterThan(0.8);
    expect(o.cleanOral).toBe(1);
    expect(o.nasalRings).toBe(0);
    expect(o.nasalMist).toBe(0);
  });

  it("loud but 50/50 → sound-wave rings at the nose are clearly visible and it does NOT look like a clean oral success", () => {
    const half = settle({ live: live({ loudness: 1, nasalance: 50 }) });
    const clean = settle({ live: live({ loudness: 1, nasalance: 15 }) });
    expect(half.nasalRings).toBeGreaterThanOrEqual(0.4);
    expect(half.cleanOral).toBe(0);
    expect(half.oralPuff).toBeLessThan(clean.oralPuff - 0.25);
  });

  it("speaking louder (or softer, above the minimum) does not change the oral/nasal picture", () => {
    const values = { nasalance: 50, airflow: 0.5 };
    const soft = settle({ live: live({ ...values, loudness: BUDDY_TUNE.minLoud + 0.02 }) });
    const loud = settle({ live: live({ ...values, loudness: 1 }) });
    for (const k of ["oralPuff", "nasalRings", "nasalMist", "cleanOral"] as const) expect(soft[k]).toBeCloseTo(loud[k], 5);
    // only the mouth follows loudness
    expect(loud.mouthOpen).toBeGreaterThan(soft.mouthOpen);
  });

  it("rings grow with nasalance", () => {
    const a = settle({ live: live({ nasalance: 40 }) }).nasalRings;
    const b = settle({ live: live({ nasalance: 60 }) }).nasalRings;
    const c = settle({ live: live({ nasalance: 90 }) }).nasalRings;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(c).toBeLessThanOrEqual(1);
  });
});

describe("buddyDrive: nasal resonance and nasal air leak are shown separately", () => {
  it("airflow without resonance → mist only (no rings), and not a clean pass", () => {
    const o = settle({ live: live({ nasalance: 15, airflow: 0.7 }) });
    expect(o.nasalMist).toBeGreaterThan(0.4);
    expect(o.nasalRings).toBe(0);
    expect(o.cleanOral).toBe(0);
  });

  it("resonance without airflow → rings only (no mist)", () => {
    const o = settle({ live: live({ nasalance: 70, airflow: 0 }) });
    expect(o.nasalRings).toBeGreaterThan(0.8);
    expect(o.nasalMist).toBe(0);
  });

  it("sensor noise below the airflow floor shows no mist", () => {
    expect(settle({ live: live({ airflow: BUDDY_TUNE.airMin * 0.8 }) }).nasalMist).toBe(0);
  });
});

describe("buddyDrive: smoothing stays short (≤ ~30 ms) so the picture follows the voice at once", () => {
  it("a step in nasalance is ≥ 63 % through in 30 ms and ≥ 95 % in 100 ms", () => {
    const before = settle({ live: live({ nasalance: 30 }) }, 0.3, 0.005);
    const target = settle({ live: live({ nasalance: 90 }) }, 1, 0.005).nasalRings;
    const at30 = settle({ live: live({ nasalance: 90 }) }, 0.03, 0.005, before).nasalRings;
    const at100 = settle({ live: live({ nasalance: 90 }) }, 0.1, 0.005, before).nasalRings;
    expect(at30).toBeGreaterThanOrEqual(0.63 * target);
    expect(at100).toBeGreaterThanOrEqual(0.95 * target);
  });

  it("the time constant itself is at most 30 ms", () => {
    expect(BUDDY_TUNE.tauMs).toBeLessThanOrEqual(30);
  });

  it("a long frame (tab switch) never overshoots", () => {
    const o = buddyDrive(input({ dt: 2, live: live({ nasalance: 90 }) }), null);
    expect(o.nasalRings).toBeLessThanOrEqual(1);
    expect(o.oralPuff).toBeLessThanOrEqual(1);
  });
});

describe("buddyDrive: reduced motion keeps the information as static indicators", () => {
  it("same levels, flagged static, no particle bursts", () => {
    const script: ScriptFrame = { mouth: 0.2, lips: 0, round: 0, oral: 0.9, nasal: 0, burst: 1 };
    const full = settle({ state: "modelSpeaking", script }, 0.3);
    const calm = settle({ state: "modelSpeaking", script, reduced: true }, 0.3);
    expect(full.staticFx).toBe(false);
    expect(full.burst).toBe(1);
    expect(calm.staticFx).toBe(true);
    expect(calm.burst).toBe(0);
    expect(calm.oralPuff).toBeCloseTo(full.oralPuff, 5);
  });

  it("live nasal values still show in reduced motion", () => {
    const o = settle({ reduced: true, live: live({ nasalance: 70, airflow: 0.6 }) });
    expect(o.staticFx).toBe(true);
    expect(o.nasalRings).toBeGreaterThan(0.5);
    expect(o.nasalMist).toBeGreaterThan(0.3);
  });
});

describe("buddyDrive: states", () => {
  it("idle: mouth closed, no effects, no cues", () => {
    const o = settle({ state: "idle", live: live({ nasalance: 80, airflow: 1 }) });
    expect(silentFx(o)).toEqual([0, 0, 0, 0, 0]);
    expect([o.mouthOpen, o.lips, o.listening, o.noseGlow]).toEqual([0, 0, 0, 0]);
  });

  it("modelSpeaking follows the scripted syllable, ignoring the live microphones", () => {
    const closed: ScriptFrame = { mouth: 0, lips: 1, round: 0, oral: 0, nasal: 0, burst: 0 };
    const o = settle({ state: "modelSpeaking", script: closed, live: live({ nasalance: 95, airflow: 1 }) });
    expect(o.lips).toBeCloseTo(1, 3);
    expect(o.mouthOpen).toBe(0);
    expect([o.nasalRings, o.nasalMist]).toEqual([0, 0]);
    const vowel: ScriptFrame = { mouth: 0.9, lips: 0, round: 0, oral: 0.85, nasal: 0, burst: 0 };
    const v = settle({ state: "modelSpeaking", script: vowel, live: live({ loudness: 0 }) });
    expect(v.mouthOpen).toBeCloseTo(0.9, 3);
    expect(v.oralPuff).toBeCloseTo(0.85, 3);
    expect(v.cleanOral).toBe(1);
  });

  it("listening: the child's-turn cue is on and the mouth follows the child's loudness", () => {
    const o = settle({ live: live({ loudness: 0.7 }) });
    expect(o.listening).toBe(1);
    expect(o.mouthOpen).toBeGreaterThan(0.5);
    const hush = settle({ live: live({ loudness: 0 }) });
    expect(hush.mouthOpen).toBe(0);
    expect(hush.listening).toBe(1);
  });

  it("success: a short celebration that is over by 1.2 s, with no air effects", () => {
    const mid = buddyDrive(input({ state: "success", stateTime: 0.4 }), null);
    expect(mid.celebrating).toBe(true);
    expect(mid.celebrate).toBeGreaterThan(0);
    expect(silentFx(mid)).toEqual([0, 0, 0, 0, 0]);
    expect(buddyDrive(input({ state: "success", stateTime: 1.2 }), null).celebrating).toBe(false);
    expect(BUDDY_TUNE.celebrateS).toBeLessThanOrEqual(1.2);
    expect(settle({ state: "success" }, 1.5).happy).toBeGreaterThan(0.9);
  });

  it("tryAgain: a soft nose glow shows where the air escaped; no live effects, no listening cue", () => {
    const nose = settle({ state: "tryAgain", hint: "nose", live: live({ nasalance: 80, airflow: 1 }) });
    expect(nose.noseGlow).toBeGreaterThan(0.5);
    expect(nose.noseGlow).toBeLessThanOrEqual(0.9);
    expect(silentFx(nose)).toEqual([0, 0, 0, 0, 0]);
    expect(nose.listening).toBe(0);
    const quiet = settle({ state: "tryAgain", hint: "quiet" });
    expect(quiet.noseGlow).toBe(0);
    expect(quiet.earGlow).toBeGreaterThan(0.5);
  });

  it("writes into the given output object (no per-frame allocation)", () => {
    const out = emptyBuddyOut();
    const r = buddyDrive(input(), out, out);
    expect(r).toBe(out);
    expect(out.oralPuff).toBeGreaterThan(0);
  });
});
