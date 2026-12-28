import { describe, expect, it } from "vitest";
import { DAILY_CHECK_DEFAULTS, DailyCheck, dailyCheckConfigFromReference, runDailyCheck } from "./dailyCheck";
import { CHILD_TEXT } from "./messages";
import type { CalcSample } from "./sample";
import { dbToRms, synthRun, type SynthSpec } from "./synthetic";

// Fake 25 ms device windows. Default phases: settle 3 s, hum 3.5 s, papa 3.5 s (10 s, under the brief's 15 s).
const roomAt = (bandDb: number) => (_t: number, i: number): SynthSpec => {
  const r = dbToRms(bandDb + 0.8 * Math.sin(i * 1.7));
  return { nasalRms: r, oralRms: r };
};
const quietRoom = roomAt(-80);

/** Settle window: quiet room, optionally with someone talking in [talkFrom, talkTo). */
const settle = (start: number, opts: { room?: number; talk?: [number, number]; nasalDead?: boolean } = {}) =>
  synthRun(start, 3000, (t, i) => {
    const base = roomAt(opts.room ?? -80)(t, i);
    if (opts.nasalDead) return { ...base, nasalRms: 0 };
    if (opts.talk && t - start >= opts.talk[0] && t - start < opts.talk[1]) return { nasalRms: 0.003, oralRms: 0.03, speech: true };
    return base;
  });

/** "มมม" at `pct` % nasalance (nasal channel at `db` band) from 0.5 s to 3 s into the phase. */
const hum = (start: number, pct: number, db = -35, extra: Partial<SynthSpec> = {}) =>
  synthRun(start, 3500, (t, i) => {
    const k = t - start;
    if (k < 500 || k >= 3000) return quietRoom(t, i);
    const n = dbToRms(db);
    return { nasalRms: n, oralRms: (n * (100 - pct)) / pct, speech: true, ...extra };
  });

/** "ปา" 0.5–0.8 s, closure 0.8–0.9 s, "ปา" 0.9–1.2 s at `pct` % (oral channel at `db` band). */
const papa = (start: number, pct: number, db = -30, extra: Partial<SynthSpec> = {}) =>
  synthRun(start, 3500, (t, i) => {
    const k = t - start;
    const voiced = (k >= 500 && k < 800) || (k >= 900 && k < 1200);
    if (!voiced) return quietRoom(t, i);
    const o = dbToRms(db);
    return { oralRms: o, nasalRms: (o * pct) / (100 - pct), speech: true, ...extra };
  });

const fullCheck = (humPct: number, papaPct: number): CalcSample[] => [...settle(0), ...hum(3000, humPct), ...papa(6500, papaPct)];

describe("outcomes", () => {
  it("ok: mmm high, papa low, well separated → play the measuring games", () => {
    const r = runDailyCheck(fullCheck(90, 15), 0);
    expect(r.outcome).toBe("ok");
    expect(r.humPct).toBeCloseTo(90, 6);
    expect(r.papaPct).toBeCloseTo(15, 6);
    expect(r.separationPts).toBeCloseTo(75, 6);
    expect(r.flagForClinician).toBe(false);
    expect(r.switchToNonMeasuringGame).toBe(false);
    expect(r.messageKey).toBe("daily.ok");
    expect(r.finishedAt).toBe(10000);
  });

  it("ok: a quick 'ปาปา' with 200 ms vowels is enough speech", () => {
    const quick = synthRun(6500, 3500, (t, i) => {
      const k = t - 6500;
      const voiced = (k >= 500 && k < 700) || (k >= 800 && k < 1000);
      const o = dbToRms(-30);
      return voiced ? { oralRms: o, nasalRms: (o * 15) / 85, speech: true } : quietRoom(t, i);
    });
    const r = runDailyCheck([...settle(0), ...hum(3000, 90), ...quick], 0);
    expect(r.papa?.usedMs).toBe(350);
    expect(r.outcome).toBe("ok");
  });

  it("refit: separation smaller than 20 points → 'ลองใส่เครื่องใหม่'", () => {
    const r = runDailyCheck(fullCheck(60, 50), 0);
    expect(r.outcome).toBe("refit");
    expect(r.detail).toBe("separation-small");
    expect(CHILD_TEXT[r.messageKey]).toContain("ลองใส่เครื่องใหม่");
    expect(r.flagForClinician).toBe(true);
    expect(r.switchToNonMeasuringGame).toBe(true);
    expect(r.canRetry).toBe(true);
  });

  it("refit: papa above mmm (channels swapped or device on backwards)", () => {
    const r = runDailyCheck(fullCheck(20, 80), 0);
    expect(r.outcome).toBe("refit");
    expect(r.detail).toBe("inverted");
  });

  it("congested: mmm too low while papa is low as expected → 'วันนี้คัดจมูกไหม'", () => {
    const r = runDailyCheck(fullCheck(35, 12), 0);
    expect(r.outcome).toBe("congested");
    expect(r.detail).toBe("hum-low");
    expect(CHILD_TEXT[r.messageKey]).toContain("วันนี้คัดจมูกไหม");
    expect(r.flagForClinician).toBe(true);
    expect(r.switchToNonMeasuringGame).toBe(true);
    expect(r.canRetry).toBe(false);
  });

  it("tooQuiet: a hum below the absolute loudness floor is not measured", () => {
    const r = runDailyCheck([...settle(0), ...hum(3000, 90, -66), ...papa(6500, 15)], 0);
    expect(r.outcome).toBe("tooQuiet");
    expect(r.detail).toBe("hum-quiet");
    expect(r.humPct).toBeUndefined();
    expect(r.canRetry).toBe(true);
    expect(CHILD_TEXT[r.messageKey]).not.toMatch(/ตะโกน|ดัง ๆ|ดังๆ/);
  });

  it("tooQuiet: no papa at all", () => {
    const r = runDailyCheck([...settle(0), ...hum(3000, 90), ...synthRun(6500, 3500, quietRoom)], 0);
    expect(r.outcome).toBe("tooQuiet");
    expect(r.detail).toBe("papa-quiet");
  });

  it("noDevice: no data at all (time passes through tick)", () => {
    const c = new DailyCheck();
    c.start(0);
    c.tick(2999);
    expect(c.phase()).toBe("settle");
    c.tick(3000);
    expect(c.phase()).toBe("result");
    expect(c.result()?.outcome).toBe("noDevice");
    expect(c.result()?.detail).toBe("no-data");
  });

  it("noDevice: the link drops in the middle of the hum (a gap over 1 s)", () => {
    const samples = [...settle(0), ...hum(3000, 90).filter((s) => s.t < 4000)];
    const c = new DailyCheck();
    c.start(0);
    for (const s of samples) c.push(s);
    c.tick(6500);
    expect(c.result()?.outcome).toBe("noDevice");
    expect(c.result()?.baseline?.ok).toBe(true);
  });

  it("noisyRoom: the quiet window stays too loud through all 3 repeats", () => {
    const loud = [0, 3000, 6000, 9000].flatMap((t) => settle(t, { room: -55 }));
    const r = runDailyCheck([...loud, ...hum(12000, 90), ...papa(15500, 15)], 0);
    expect(r.outcome).toBe("noisyRoom");
    expect(r.detail).toBe("room-too-loud");
    expect(r.messageKey).toBe("daily.noisyRoom");
  });

  it("refit: a dead mic channel in the quiet window", () => {
    const r = runDailyCheck([...settle(0, { nasalDead: true }), ...hum(3000, 90), ...papa(6500, 15)], 0);
    expect(r.outcome).toBe("refit");
    expect(r.detail).toBe("channel-dead");
    // a dead mic is a wiring fault: ask an adult instead of asking the child to refit again and again
    expect(r.messageKey).toBe("baseline.channel");
  });

  it("refit: clipping in most of the papa windows", () => {
    const r = runDailyCheck([...settle(0), ...hum(3000, 90), ...papa(6500, 15, -30, { clip: true })], 0);
    expect(r.outcome).toBe("refit");
    expect(r.detail).toBe("clipped");
  });
});

describe("the quiet window is retried when someone speaks", () => {
  it("speech in the first quiet window → settle again once, then carry on", () => {
    const samples = [...settle(0, { talk: [1000, 2000] }), ...settle(3000), ...hum(6000, 90), ...papa(9500, 15)];
    const r = runDailyCheck(samples, 0);
    expect(r.settleAttempts).toBe(2);
    expect(r.outcome).toBe("ok");
    expect(r.finishedAt).toBe(13000);
  });

  it("a loud room gets the same repeats: quiet again on the last one → carry on", () => {
    const loud = [0, 3000, 6000].flatMap((t) => settle(t, { room: -55 }));
    const r = runDailyCheck([...loud, ...settle(9000), ...hum(12000, 90), ...papa(15500, 15)], 0);
    expect(r.settleAttempts).toBe(4);
    expect(r.outcome).toBe("ok");
  });

  it("the quiet step repeats 3 times (decision 10), then ends as noisyRoom (detail spoke)", () => {
    const talk = [0, 3000, 6000, 9000].flatMap((t) => settle(t, { talk: [500, 2500] }));
    const c = new DailyCheck();
    c.start(0);
    for (const s of talk) c.push(s);
    c.tick(11999);
    expect(c.phase()).toBe("settle");
    c.tick(12000);
    expect(c.result()).toMatchObject({ outcome: "noisyRoom", detail: "spoke", settleAttempts: 4, canRetry: true, switchToNonMeasuringGame: true });
  });

  it("view() counts the quiet attempts and says why it repeats", () => {
    const c = new DailyCheck();
    c.start(0);
    expect(c.view(0).settleAttempt).toBe(1);
    for (const s of settle(0, { talk: [500, 2500] })) c.push(s);
    c.tick(3000);
    expect(c.view(3000)).toMatchObject({ phase: "settle", settleAttempt: 2, promptKey: "baseline.spoke" });
    for (const s of settle(3000, { room: -55 })) c.push(s);
    c.tick(6000);
    expect(c.view(6000)).toMatchObject({ settleAttempt: 3, promptKey: "baseline.roomTooLoud" });
  });
});

describe("restartStep: the same step again, nothing held against the child", () => {
  it("restarts the current step from `now` and forgets what it heard, keeping the finished steps", () => {
    const c = new DailyCheck();
    c.start(0);
    for (const s of settle(0)) c.push(s);
    c.tick(3000);
    for (const s of hum(3000, 20).filter((x) => x.t < 5000)) c.push(s); // heard half a (bad) hum, then a pause
    c.restartStep(20000);
    expect(c.view(20000)).toMatchObject({ phase: "hum", phaseElapsedMs: 0 });
    for (const s of hum(20000, 90)) c.push(s);
    for (const s of papa(23500, 15)) c.push(s);
    c.tick(27000);
    expect(c.result()).toMatchObject({ outcome: "ok", settleAttempts: 1 });
    expect(c.result()?.humPct).toBeCloseTo(90, 6);
  });

  it("ignores windows from before the restart that arrive late in the same frame", () => {
    const c = new DailyCheck();
    c.start(0);
    c.restartStep(500);
    for (const s of settle(0, { talk: [0, 500] }).filter((x) => x.t < 500)) c.push(s);
    for (const s of settle(500)) c.push(s);
    c.tick(3500);
    expect(c.phase()).toBe("hum");
  });

  it("does not use up a quiet repeat, and does nothing before the start or after the result", () => {
    const c = new DailyCheck();
    c.restartStep(100);
    expect(c.phase()).toBe("idle");
    c.start(0);
    for (let i = 1; i <= 6; i++) c.restartStep(i * 100);
    expect(c.view(700).settleAttempt).toBe(1);
    c.tick(10000);
    expect(c.phase()).toBe("result");
    c.restartStep(11000);
    expect(c.phase()).toBe("result");
  });
});

describe("state machine and safety", () => {
  it("walks settle → hum → papa → result with a child prompt for each step", () => {
    const c = new DailyCheck();
    expect(c.phase()).toBe("idle");
    c.start(1000);
    expect(c.view(1500)).toMatchObject({ phase: "settle", promptKey: "daily.prompt.settle", phaseElapsedMs: 500, phaseMs: 3000 });
    for (const s of fullCheck(90, 15).map((x) => ({ ...x, t: x.t + 1000 }))) c.push(s);
    // the last window is at 10975 — papa ends at 11000
    expect(c.phase()).toBe("papa");
    expect(c.view(10000).promptKey).toBe("daily.prompt.papa");
    c.tick(11000);
    expect(c.view(11000)).toMatchObject({ phase: "result", promptKey: "daily.ok" });
    expect(DAILY_CHECK_DEFAULTS.settleMs + DAILY_CHECK_DEFAULTS.humMs + DAILY_CHECK_DEFAULTS.papaMs).toBeLessThanOrEqual(15000);
  });

  it("never touches streaks: the result says so and carries no streak data", () => {
    for (const [h, p] of [
      [90, 15],
      [35, 12],
      [60, 50],
    ]) {
      const r = runDailyCheck(fullCheck(h, p), 0);
      expect(r.affectsStreak).toBe(false);
      expect(Object.keys(r).filter((k) => /streak/i.test(k))).toEqual(["affectsStreak"]);
    }
  });

  it("is deterministic: the same stream gives the same result", () => {
    expect(runDailyCheck(fullCheck(60, 50), 0)).toEqual(runDailyCheck(fullCheck(60, 50), 0));
  });
});

describe("per-child thresholds from the clinic reference", () => {
  it("a child whose clinic papa is 50 % (marked hypernasality) is not told to refit every day", () => {
    const generic = runDailyCheck(fullCheck(65, 50), 0);
    expect(generic.outcome).toBe("refit");
    const own = runDailyCheck(fullCheck(65, 50), 0, dailyCheckConfigFromReference({ humPct: 68, papaPct: 50 }));
    expect(own.outcome).toBe("ok");
  });

  it("derives humMinPct = ref hum − 15 (≥ 20) and minSeparation = half the reference separation (≥ 5)", () => {
    expect(dailyCheckConfigFromReference({ humPct: 90, papaPct: 15 })).toEqual({ humMinPct: 75, minSeparationPts: 37.5 });
    expect(dailyCheckConfigFromReference({ humPct: 30, papaPct: 28 })).toEqual({ humMinPct: 20, minSeparationPts: 5 });
  });
});
