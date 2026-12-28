import { describe, expect, it } from "vitest";
import { liveFromSample } from "../three/buddy/buddySignal";
import { AIR_BUTTONS, DEMO_PRESETS, demoFaults, isPreset, pickAirPattern, shownAir, shownOral, sparkPath } from "./demoPanel";
import { MOCK_DEFAULTS, mockAirflowAt, MockSignalSource, type MockParams } from "./MockSignalSource";

const params = (over: Partial<MockParams> = {}): MockParams => ({ ...MOCK_DEFAULTS, ...over });
const preset = (id: string) => DEMO_PRESETS.find((p) => p.id === id)!;
/** Airflow of 3 s of speech, one value per 20 ms. */
const spoken = (over: Partial<MockParams>, speech = true) => Array.from({ length: 150 }, (_, i) => mockAirflowAt(params(over), i * 20, speech, 0.25));

describe("the four airflow patterns of the panel", () => {
  it("“ไม่มี” is a sensor that reads 0, not a missing sensor", () => {
    expect(new Set(spoken({ airflowPattern: "still", airflowLevel: 80 }))).toEqual(new Set([0]));
  });

  it("“รั่วตลอด” leaks at full strength as long as there is speech, and stops with it", () => {
    expect(new Set(spoken({ airflowPattern: "steady", airflowLevel: 60 }))).toEqual(new Set([60]));
    expect(new Set(spoken({ airflowPattern: "steady", airflowLevel: 60 }, false))).toEqual(new Set([0]));
  });

  it("“พ่นตอน ป ต ก” comes in puffs", () => {
    const v = spoken({ airflowPattern: "leak", airflowLevel: 60 });
    expect(v.filter((x) => x === 60).length).toBeGreaterThan(20);
    expect(v.filter((x) => x! < 20).length).toBeGreaterThan(80);
  });

  it("are the four buttons, and the starting pattern is none of them (the panel says so)", () => {
    expect(AIR_BUTTONS.map((b) => b.id)).toEqual(["still", "leak", "steady", "breath"]);
    expect(AIR_BUTTONS.some((b) => b.id === MOCK_DEFAULTS.airflowPattern)).toBe(false);
  });

  it("picking a pattern at strength 0 gives it some air, so the button never looks broken", () => {
    expect(pickAirPattern(params({ airflowLevel: 0 }), "steady")).toEqual({ airflowPattern: "steady", airflowLevel: 40 });
    expect(pickAirPattern(params({ airflowLevel: 70 }), "steady")).toEqual({ airflowPattern: "steady" });
    expect(pickAirPattern(params({ airflowLevel: 0 }), "still")).toEqual({ airflowPattern: "still" });
  });
});

describe("the airflow sensor on, lost or not there", () => {
  const sample = (over: Partial<MockParams>) => {
    let t = 1000;
    const src = new MockSignalSource(() => t);
    src.setParams({ speechMode: "on", airflowPattern: "steady", airflowLevel: 60, ...over });
    t += 20;
    src.tick();
    return { s: src.latest()!, t };
  };

  it("without one there is no airflow value at all (never 0), and the two mic values are untouched", () => {
    const on = sample({}).s;
    for (const airflowSensor of ["lost", "none"] as const) {
      const { s, t } = sample({ airflowSensor });
      expect(s.airflow).toBeUndefined();
      expect([s.nasalPercent, s.speechDetected, s.nasalDb]).toEqual([on.nasalPercent, on.speechDetected, on.nasalDb]);
      expect(liveFromSample(s, "connected", t)).toMatchObject({ fresh: true, hasAirflow: false });
    }
    expect(on.airflow).toBe(60);
  });

  it("the panel shows a dash for it", () => {
    expect(shownAir(params({ airflowSensor: "none" }))).toBeNull();
    expect(shownAir(params({ airflowSensor: "lost" }))).toBeNull();
    expect(shownAir(params({ airflowPattern: "none" }))).toBeNull();
    expect(shownAir(params({ airflowPattern: "still", airflowLevel: 70 }))).toBe(0);
    expect(shownAir(params({ airflowPattern: "leak", airflowLevel: 70 }))).toBe(70);
    expect(shownAir(params({ airflowPattern: "voice", airflowLevel: 40, oralPercent: 75 }))).toBe(10);
  });
});

describe("quick presets", () => {
  it("change the three values together", () => {
    const at = (id: string) => params(preset(id).set);
    expect(shownOral(at("clear"), null)).toBeGreaterThan(70);
    expect(shownAir(at("clear"))).toBe(0);
    expect(shownOral(at("nasal"), null)).toBeLessThan(50);
    expect(shownAir(at("nasal"))).toBe(0);
    expect(shownOral(at("puff"), null)).toBeGreaterThan(70);
    expect(shownAir(at("puff"))).toBeGreaterThan(40);
    expect(shownOral(at("both"), null)).toBeLessThan(50);
    expect(shownAir(at("both"))).toBeGreaterThan(40);
    expect(at("silent")).toMatchObject({ speechMode: "off", holding: false, airflowPattern: "still" });
  });

  it("work from a moving value pattern, and leave the speech switch alone (only “เงียบ” turns it off)", () => {
    for (const p of DEMO_PRESETS) {
      expect(p.set.pattern).toBe("manual");
      if (p.id !== "silent") expect(p.set).not.toHaveProperty("speechMode");
    }
  });

  it("one is marked at a time, and none once a value has been moved by hand", () => {
    for (const p of DEMO_PRESETS) {
      const now = params({ speechMode: "bursts", airflowPattern: "breath", ...p.set });
      expect(DEMO_PRESETS.filter((q) => isPreset(now, q)).map((q) => q.id)).toEqual([p.id]);
      expect(DEMO_PRESETS.some((q) => isPreset({ ...now, oralPercent: 55 }, q))).toBe(false);
    }
  });
});

describe("simulated faults are named, so a preset that seems to do nothing explains itself", () => {
  it("lists them, and nothing when all is well", () => {
    expect(demoFaults(params())).toEqual([]);
    expect(demoFaults(params({ linkUp: false, channels: "oral-missing", airflowSensor: "lost", level: "quiet" }))).toHaveLength(4);
  });
});

describe("the 3-second airflow line", () => {
  const now = 10_000;
  it("runs left to right, 0 at the bottom and 100 at the top", () => {
    const d = sparkPath([{ t: 7000, v: 0 }, { t: 8500, v: 100 }, { t: 10_000, v: 50 }], now, 300, 60);
    expect(d).toBe("M0 58L150 2L300 30");
  });
  it("breaks where there was no value and leaves out what is older than 3 s", () => {
    expect(sparkPath([{ t: 1000, v: 90 }, { t: 7000, v: 0 }, { t: 8000, v: null }, { t: 8500, v: 100 }, { t: 10_000, v: 100 }], now, 300, 60)).toBe("M0 58M150 2L300 2");
    expect(sparkPath([], now, 300, 60)).toBe("");
  });
});
