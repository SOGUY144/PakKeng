import { describe, expect, it } from "vitest";
import { BuddyController } from "./buddyController";
import { scriptFor } from "./buddyScript";
import { emptyLiveRead, type LiveRead } from "./buddySignal";

const run = (c: BuddyController, seconds: number, dt = 1 / 60) => {
  for (let k = 0; k < Math.round(seconds / dt); k++) c.tick(dt, k * dt * 1000);
  return c.out;
};

describe("BuddyController", () => {
  it("“พูดให้ฟัง”: the example word plays once, then hands the turn to the child", () => {
    const c = new BuddyController({ state: "modelSpeaking", word: "ปา", loopModel: false });
    let done = 0;
    c.onModelDone = () => {
      done++;
      c.set({ state: "listening" });
    };
    run(c, scriptFor("ปา").duration + 0.3);
    expect(done).toBe(1);
    expect(c.c.state).toBe("listening");
    expect(c.out.listening).toBeGreaterThan(0.9);
  });

  it("during the example the lips close before the burst (seen through the whole chain)", () => {
    const s = scriptFor("ปา");
    const c = new BuddyController({ state: "modelSpeaking", word: "ปา", hold: s.release - 0.06 });
    expect(run(c, 0.3).lips).toBeGreaterThan(0.9);
    c.set({ hold: s.release + 0.04 });
    expect(run(c, 0.05).burst).toBeGreaterThan(0.5);
  });

  it("hold freezes the state clock but particles keep their own clock", () => {
    const c = new BuddyController({ state: "success", hold: 0.45 });
    run(c, 2);
    expect(c.out.celebrating).toBe(true);
    expect(c.fxTime).toBeGreaterThan(1.9);
  });

  it("entering success / tryAgain fires the models' one-shot gestures once", () => {
    const c = new BuddyController();
    c.set({ state: "success" });
    c.set({ loud: 0.5 });
    c.set({ state: "tryAgain", hint: "nose" });
    expect(c.cheer).toBe(1);
    expect(c.ask).toBe(1);
  });

  it("device source: uses the device's values, and the airflow slider only when the device has no airflow channel", () => {
    const fake = (air: number | null) => (_now: number, into: LiveRead) => {
      Object.assign(into, emptyLiveRead(), { fresh: true, hasAirflow: air !== null });
      into.live = { loudness: 0.8, nasalance: 65, airflow: air ?? 0 };
      return into;
    };
    const withAir = new BuddyController({ state: "listening", source: "device", air: 0 }, fake(0.9));
    const o = run(withAir, 0.3);
    expect(o.nasalRings).toBeGreaterThan(0.5);
    expect(o.nasalMist).toBeGreaterThan(0.5);
    const noAir = new BuddyController({ state: "listening", source: "device", air: 0 }, fake(null));
    expect(run(noAir, 0.3).nasalMist).toBe(0);
  });

  it("rhythm makes the effects pulse with syllables (gaps fall below the minimum)", () => {
    const c = new BuddyController({ state: "listening", rhythm: true, loud: 0.8, nasal: 15 });
    let on = 0;
    let offFrames = 0;
    for (let k = 0; k < 120; k++) {
      c.tick(1 / 60, k * 16.7);
      if (c.out.oralPuff > 0) on++;
      else offFrames++;
    }
    expect(on).toBeGreaterThan(20);
    expect(offFrames).toBeGreaterThan(20);
  });
});
