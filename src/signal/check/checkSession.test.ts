import { describe, expect, it } from "vitest";
import type { CalcSample } from "../calc/sample";
import { dbToRms } from "../calc/synthetic";
import { MockSignalSource } from "../MockSignalSource";
import { CHECK_SESSION_DEFAULTS, CheckSession, type CheckView } from "./checkSession";
import { DEMO_CHECKS, demoSignalFor, type DemoCheck } from "./demoChecks";

const STEP = 20;
const D = CHECK_SESSION_DEFAULTS;

/** What the fake device hears at one moment, given what the screen is asking for. null = no packet. */
type World = (v: CheckView, t: number) => Omit<CalcSample, "t"> | null;

const quiet = { speechDetected: false, nasalRms: dbToRms(-80), oralRms: dbToRms(-80) };
const voice = (nasalPct: number) => ({ speechDetected: true, nasalRms: (dbToRms(-30) * nasalPct) / 100, oralRms: (dbToRms(-30) * (100 - nasalPct)) / 100 });

/** A child who hums and says ปาปา as asked, but only while the mic listens. */
const child = (humPct: number, papaPct: number): World => (v) => {
  if (v.stage !== "listen" || v.step === "settle" || v.stepElapsedMs < 400 || v.stepElapsedMs > 3000) return quiet;
  return voice(v.step === "hum" ? humPct : papaPct);
};

class Rig {
  now = 1000;
  readonly s = new CheckSession();
  /** Every stage change, e.g. "prompt:settle". */
  readonly log: string[] = [];
  world: World;
  /** The bunny's voice ends this long after each prompt starts (Infinity = the voice never reports an end). */
  voiceMs = 1600;
  private prompt = { id: -1, at: 0 };
  constructor(world: World) {
    this.world = world;
  }
  step(): CheckView {
    this.now += STEP;
    const before = this.s.view(this.now);
    const heard = this.world(before, this.now);
    this.s.tick(heard ? [{ ...heard, t: this.now }] : [], this.now);
    const v = this.s.view(this.now);
    const key = v.stage === "result" ? `result:${v.result?.outcome}` : `${v.stage}:${v.step}`;
    if (this.log[this.log.length - 1] !== key) this.log.push(key);
    if (v.stage === "prompt") {
      if (this.prompt.id !== v.promptId) this.prompt = { id: v.promptId, at: this.now };
      if (this.now - this.prompt.at >= this.voiceMs) this.s.promptDone(v.promptId, this.now);
    }
    return v;
  }
  run(ms: number): CheckView {
    let v = this.s.view(this.now);
    for (const end = this.now + ms; this.now < end; ) v = this.step();
    return v;
  }
  until(f: (v: CheckView) => boolean, maxMs = 120_000): CheckView {
    for (const end = this.now + maxMs; this.now < end; ) {
      const v = this.step();
      if (f(v)) return v;
    }
    throw new Error(`never happened; saw ${this.log.join(" → ")}`);
  }
}
const isResult = (v: CheckView) => v.stage === "result";
const listening = (step: string) => (v: CheckView) => v.stage === "listen" && v.step === step;

describe("the check, step by step", () => {
  it("speaks before each step, then listens, and ends ready", () => {
    const rig = new Rig(child(90, 15));
    const v = rig.until(isResult);
    expect(rig.log).toEqual(["prompt:settle", "listen:settle", "prompt:hum", "listen:hum", "prompt:papa", "listen:papa", "result:ok"]);
    expect(v.next).toBe("lesson");
    expect(v.result?.humPct).toBeCloseTo(90, 0);
  });

  it("never hears the bunny: sound during a prompt changes nothing", () => {
    const calm = child(90, 15);
    // a loud nasal-less voice through the speaker during every prompt would spoil the quiet step and the hum
    const rig = new Rig((v, t) => (v.stage === "prompt" ? voice(5) : calm(v, t)));
    const v = rig.until(isResult);
    expect(v.result).toMatchObject({ outcome: "ok", settleAttempts: 1 });
    expect(v.result?.humPct).toBeCloseTo(90, 0);
  });

  it("the mic opens only after the voice has ended and its echo died away", () => {
    const rig = new Rig(child(90, 15));
    rig.voiceMs = 3000;
    rig.run(3000);
    expect(rig.s.view(rig.now).stage).toBe("prompt");
    const from = rig.now;
    rig.until(listening("settle"));
    expect(rig.now - from).toBeGreaterThanOrEqual(D.promptTailMs - STEP);
  });

  it("without a Thai voice (it 'ends' at once) the prompt still stays long enough to read; a voice that never ends cannot hang it", () => {
    const silent = new Rig(child(90, 15));
    silent.voiceMs = 0;
    silent.until(listening("settle"));
    expect(silent.now - 1000).toBeGreaterThanOrEqual(D.promptMinMs);
    const stuck = new Rig(child(90, 15));
    stuck.voiceMs = Infinity;
    stuck.until(listening("settle"), D.promptMaxMs + 200);
  });

  it("a late 'voice ended' from an earlier prompt does not open the mic", () => {
    const rig = new Rig(child(90, 15));
    rig.until(listening("settle"));
    const old = rig.s.view(rig.now).promptId;
    rig.until((v) => v.stage === "prompt" && v.step === "hum");
    rig.voiceMs = Infinity;
    rig.s.promptDone(old, rig.now);
    expect(rig.run(D.promptMinMs + D.promptTailMs + 200).stage).toBe("prompt");
  });

  it("shows the time left: 3 s for the quiet step, then hum and ปาปา as one ring", () => {
    const rig = new Rig(child(90, 15));
    expect(rig.step()).toMatchObject({ leftMs: 3000, totalMs: 3000 });
    rig.until(listening("hum"));
    expect(rig.s.view(rig.now)).toMatchObject({ leftMs: 7000, totalMs: 7000 });
    rig.until((v) => v.stage === "prompt" && v.step === "papa");
    expect(rig.s.view(rig.now).leftMs).toBe(3500);
  });
});

describe("nothing counts against the child", () => {
  it("a pause in the middle of the hum runs the hum again, prompt first, and uses up nothing", () => {
    const rig = new Rig(child(90, 15));
    rig.until((v) => listening("hum")(v) && v.stepElapsedMs > 2000);
    rig.s.interrupt();
    rig.now += 60_000;
    expect(rig.step()).toMatchObject({ stage: "prompt", step: "hum" });
    const v = rig.until(isResult);
    expect(v.result).toMatchObject({ outcome: "ok", settleAttempts: 1 });
    expect(v.repeatsLeft).toBe(2);
  });

  it("ten pauses in the quiet step are not ten quiet tries", () => {
    const rig = new Rig(child(90, 15));
    for (let i = 0; i < 10; i++) {
      rig.until((v) => listening("settle")(v) && v.stepElapsedMs > 1000);
      rig.s.interrupt();
    }
    expect(rig.until(isResult).result).toMatchObject({ outcome: "ok", settleAttempts: 1 });
  });

  it("a short signal drop waits, then repeats the same step from its prompt", () => {
    const calm = child(90, 15);
    let dropFrom = Infinity;
    const rig = new Rig((v, t) => (t >= dropFrom && t < dropFrom + 4000 ? null : calm(v, t)));
    rig.until((v) => listening("hum")(v) && v.stepElapsedMs > 1000);
    dropFrom = rig.now;
    rig.until((v) => v.stage === "waiting");
    const v = rig.until(isResult);
    expect(rig.log.slice(3)).toEqual(["listen:hum", "waiting:hum", "prompt:hum", "listen:hum", "prompt:papa", "listen:papa", "result:ok"]);
    expect(v.repeatsLeft).toBe(2);
  });

  it("short holes in the quiet step's data (busy phone, weak Wi-Fi) just ask for quiet again: the device is there", () => {
    const rig = new Rig(child(90, 15));
    const calm = rig.world;
    let holes = 2;
    rig.world = (v, t) => {
      if (holes > 0 && v.stage === "listen" && v.step === "settle" && v.stepElapsedMs > 1000 && v.stepElapsedMs < 1600) return null;
      if (holes > 0 && v.stage === "listen" && v.stepElapsedMs >= 1600 && v.stepElapsedMs < 1600 + STEP) holes -= 1;
      return calm(v, t);
    };
    rig.until(listening("hum"));
    expect(rig.log.filter((x) => x === "listen:settle")).toHaveLength(3);
    expect(rig.until(isResult)).toMatchObject({ next: "lesson", repeatsLeft: 2 });
  });

  it("data that keeps having holes stops after a few tries and says so; it does not loop or claim that no device exists", () => {
    const rig = new Rig((v) => (v.stage === "listen" && v.stepElapsedMs > 1000 && v.stepElapsedMs < 1600 ? null : quiet));
    const v = rig.until(isResult);
    expect(v).toMatchObject({ patchy: true, next: "retryOrListen", repeatsLeft: 2 });
    expect(rig.run(5000).stage).toBe("result");
    rig.world = child(90, 15);
    rig.s.retry();
    expect(rig.until(isResult)).toMatchObject({ next: "lesson", patchy: false, repeatsLeft: 2 });
  });

  it("a signal that stays away ends as noDevice, starts by itself when it is back, and never uses up a repeat", () => {
    const calm = child(90, 15);
    let up = false;
    const rig = new Rig((v, t) => (up ? calm(v, t) : null));
    for (let i = 0; i < 4; i++) {
      const v = rig.until(isResult);
      expect(v).toMatchObject({ next: "retryOrListen", repeatsLeft: 2 });
      expect(v.result?.outcome).toBe("noDevice");
      rig.s.retry();
    }
    rig.until(isResult);
    up = true;
    expect(rig.until((v) => v.stage === "prompt").step).toBe("settle");
    expect(rig.until(isResult).result?.outcome).toBe("ok");
  });
});

describe("decision 10: how often, then a way out", () => {
  it("a check that does not separate can run again twice, then the listening game is the way on", () => {
    const rig = new Rig(child(60, 50));
    for (const left of [2, 1]) {
      expect(rig.until(isResult)).toMatchObject({ next: "retryOrListen", repeatsLeft: left });
      expect(rig.s.retry()).toBe(true);
      expect(rig.step().stage).toBe("prompt");
    }
    expect(rig.until(isResult)).toMatchObject({ next: "listen", repeatsLeft: 0 });
    expect(rig.s.retry()).toBe(false);
  });

  it("the quiet step repeats 3 times by itself, saying why, then offers the way out", () => {
    const rig = new Rig((v) => (v.stage === "listen" ? voice(30) : quiet));
    const again = rig.until((v) => v.stage === "prompt" && v.settleAttempt === 2);
    expect(["baseline.spoke", "baseline.roomTooLoud"]).toContain(again.promptKey);
    const v = rig.until(isResult);
    expect(v.result).toMatchObject({ outcome: "noisyRoom", settleAttempts: 4 });
    expect(v.next).toBe("retryOrListen");
  });

  it("a blocked nose is not repeated: straight to the listening game", () => {
    expect(new Rig(child(35, 12)).until(isResult)).toMatchObject({ next: "listen", result: { outcome: "congested" } });
  });

  it("the adult can choose the listening game before the repeats are used up", () => {
    const rig = new Rig(child(60, 50));
    rig.until(isResult);
    rig.s.chooseListening();
    expect(rig.step().next).toBe("listen");
  });
});

describe("ready → lesson by itself", () => {
  it("counts 3 s, and a pause starts the count again", () => {
    const rig = new Rig(child(90, 15));
    rig.until(isResult);
    expect(rig.run(1500).autoInMs).toBeLessThan(1600);
    rig.s.interrupt();
    rig.now += 60_000;
    expect(rig.step().autoInMs).toBe(D.autoGoMs);
    expect(rig.run(D.autoGoMs).autoInMs).toBe(0);
  });

  it("never moves on by itself after any other result", () => {
    const rig = new Rig(child(35, 12));
    rig.until(isResult);
    expect(rig.run(10_000).autoInMs).toBeNull();
  });
});

describe("demo: every result is reachable with the simulated device", () => {
  const play = (demo: DemoCheck) => {
    let now = 0;
    const src = new MockSignalSource(() => now);
    const s = new CheckSession();
    let cursor = 0;
    let prompt = { id: -1, at: 0 };
    for (let i = 0; i < 120_000 / STEP; i++) {
      now += STEP;
      const v = s.view(now);
      if (v.stage === "result") return v;
      const want = demoSignalFor(demo, v);
      const cur = src.getParams();
      if (Object.entries(want).some(([k, x]) => cur[k as keyof typeof cur] !== x)) src.setParams(want);
      src.tick();
      const batch = src.samplesSince(cursor);
      cursor = batch.next;
      s.tick(batch.samples, now);
      const w = s.view(now);
      if (w.stage === "prompt") {
        if (prompt.id !== w.promptId) prompt = { id: w.promptId, at: now };
        if (now - prompt.at > 1500) s.promptDone(w.promptId, now);
      }
    }
    throw new Error("no result");
  };
  it.each(DEMO_CHECKS.map((d) => d.id))("%s", (id) => {
    expect(play(id).result?.outcome).toBe(id);
  });
});
