import { describe, expect, it } from "vitest";
import {
  AIRFLOW_PUFF_MS,
  AIRFLOW_PUFF_PERIOD_MS,
  BREATH_PERIOD_MS,
  MOCK_DEFAULTS,
  MOCK_DEVICE_ID,
  MOCK_FW,
  MockSignalSource,
  mockAirflowAt,
  mockReading,
  type MockParams,
} from "./MockSignalSource";
import { nasalanceFromRms } from "./protocol";

const params = (patch: Partial<MockParams> = {}): MockParams => ({ ...MOCK_DEFAULTS, ...patch });

describe("mockReading — the simulated device sends the v2 band amplitudes too", () => {
  it("nasalRms / oralRms give back the same nasalPercent through the web's formula", () => {
    for (const oral of [0, 25, 60, 75, 100]) {
      for (const speech of [true, false]) {
        const r = mockReading(params(), oral, speech);
        expect(nasalanceFromRms(r.nasalRms, r.oralRms)).toBeCloseTo(r.nasalPercent, 9);
      }
    }
  });

  it("louder voice = larger amplitudes; a dead channel sends 0 on its side", () => {
    expect(mockReading(params({ level: "loud" }), 75, true).oralRms).toBeGreaterThan(mockReading(params(), 75, true).oralRms);
    expect(mockReading(params({ channels: "nasal-missing" }), 75, true).nasalRms).toBe(0);
    expect(mockReading(params({ channels: "oral-missing" }), 75, true).oralRms).toBe(0);
  });

  it("keeps the v1 fields exactly as before (the 9 games' tests use them)", () => {
    expect(mockReading(params(), 75, true)).toMatchObject({ nasalPercent: 25, speechDetected: true, nasalDb: -34, oralDb: -24.5, clip: false });
  });
});

describe("mockAirflowAt — simulated nasal airflow (the third value)", () => {
  it("'none' sends no airflow at all, like today's firmware without the sensor", () => {
    expect(mockAirflowAt(params({ airflowPattern: "none" }), 100, true, 0.5)).toBeUndefined();
  });

  it("'voice': follows the nasal share while speaking, nothing in silence", () => {
    const p = params({ airflowPattern: "voice", airflowLevel: 40 });
    expect(mockAirflowAt(p, 100, true, 0.25)).toBe(10);
    expect(mockAirflowAt(p, 100, false, 0.25)).toBe(0);
  });

  it("'leak': puffs of air through the nose on the pressure consonants while speaking", () => {
    const p = params({ airflowPattern: "leak", airflowLevel: 40 });
    expect(mockAirflowAt(p, 10, true, 0.1)).toBe(40); // inside a puff
    expect(mockAirflowAt(p, AIRFLOW_PUFF_MS + 10, true, 0.1)).toBe(4); // between puffs: the voice flow
    expect(mockAirflowAt(p, AIRFLOW_PUFF_PERIOD_MS + 10, true, 0.1)).toBe(40);
    expect(mockAirflowAt(p, 10, false, 0.1)).toBe(0);
  });

  it("'breath': nose breathing between words (what the scoring must cut out)", () => {
    const p = params({ airflowPattern: "breath", airflowLevel: 40 });
    expect(mockAirflowAt(p, 0, false, 0.1)).toBe(0);
    expect(mockAirflowAt(p, BREATH_PERIOD_MS / 2, false, 0.1)).toBe(40);
    expect(mockAirflowAt(p, BREATH_PERIOD_MS / 2, true, 0.25)).toBe(10); // speaking: voice flow only
  });

  it("level is clamped to 0–100", () => {
    expect(mockAirflowAt(params({ airflowPattern: "voice", airflowLevel: 500 }), 0, true, 1)).toBe(100);
    expect(mockAirflowAt(params({ airflowPattern: "voice", airflowLevel: -5 }), 0, true, 1)).toBe(0);
  });
});

describe("MockSignalSource — emits like a v2 device", () => {
  const make = () => {
    let clock = 1000;
    const src = new MockSignalSource(() => clock);
    return { src, advance: (ms: number) => (clock += ms) };
  };

  it("says it is MOCK-0001 / fw mock, with an incrementing seq and a device clock", () => {
    const { src, advance } = make();
    src.tick();
    advance(20);
    src.tick();
    const cursor = 0;
    const [a, b] = src.samplesSince(cursor).samples;
    expect(a).toMatchObject({ deviceId: MOCK_DEVICE_ID, fw: MOCK_FW, seq: 0, deviceMs: 0 });
    expect(b).toMatchObject({ deviceId: "MOCK-0001", fw: "mock", seq: 1, deviceMs: 20 });
    expect(src.identity()).toEqual({ deviceId: "MOCK-0001", fw: "mock" });
  });

  it("carries the three values: nasal band, oral band and airflow (unit 'raw')", () => {
    const { src } = make();
    src.setParams({ speechMode: "on", airflowPattern: "voice", airflowLevel: 40 });
    const s = src.latest();
    expect(s?.nasalRms).toBeGreaterThan(0);
    expect(s?.oralRms).toBeGreaterThan(0);
    expect(s?.airflow).toBe(10); // 40 × 25% nasal share
    expect(s?.airflowUnit).toBe("raw");
    src.setParams({ airflowPattern: "none" });
    expect(src.latest()?.airflow).toBeUndefined();
    expect(src.latest()?.airflowUnit).toBeUndefined();
  });

  it("keeps every tick for the game, and a simulated drop clears what was not read", () => {
    const { src, advance } = make();
    const cursor = src.samplesSince(Infinity).next;
    for (let i = 0; i < 3; i++) {
      src.tick();
      advance(20);
    }
    expect(src.samplesSince(cursor).samples).toHaveLength(3);
    src.setParams({ linkUp: false });
    expect(src.samplesSince(cursor).samples).toHaveLength(0);
    expect(src.latest()).toBeNull();
  });

  it("the airflow defaults are part of the reset target", () => {
    expect(MOCK_DEFAULTS.airflowPattern).toBe("voice");
    expect(MOCK_DEFAULTS.airflowLevel).toBe(40);
    const { src } = make();
    src.setParams({ airflowPattern: "leak", airflowLevel: 90 });
    src.reset();
    expect(src.getParams()).toEqual(MOCK_DEFAULTS);
  });
});
