import { describe, expect, it } from "vitest";
import { nasalanceFromRms, parseReading, seqGap } from "./protocol";

describe("nasalanceFromRms — the same amplitude formula as firmware nasal_dsp.h", () => {
  it("is 100 · A_nasal / (A_nasal + A_oral) on RMS amplitudes (not energy)", () => {
    expect(nasalanceFromRms(0.01, 0.03)).toBeCloseTo(25, 10);
    expect(nasalanceFromRms(0.02, 0.02)).toBeCloseTo(50, 10);
    // energy (RMS²) would give 10% here — the amplitude ratio gives 25%
    expect(nasalanceFromRms(1, 3)).toBeCloseTo(25, 10);
  });

  it("gives 0 when both bands are silent, as the firmware does", () => {
    expect(nasalanceFromRms(0, 0)).toBe(0);
  });
});

describe("parseReading — protocol v2 (all new fields optional)", () => {
  const V2 =
    '{"nasalPercent":31.5,"speechDetected":true,"nasalDb":-30.2,"oralDb":-22.0,"clip":false,' +
    '"nasalRms":0.0123,"oralRms":0.0369,"airflow":12.5,"airflowUnit":"ml/s",' +
    '"seq":4021,"deviceId":"PK-1A2B3C","fw":"0.3.0","deviceMs":100525}';

  it("reads every v2 field", () => {
    const r = parseReading(V2);
    expect(r).toMatchObject({
      speechDetected: true,
      nasalDb: -30.2,
      oralDb: -22,
      clip: false,
      nasalRms: 0.0123,
      oralRms: 0.0369,
      airflow: 12.5,
      airflowUnit: "ml/s",
      seq: 4021,
      deviceId: "PK-1A2B3C",
      fw: "0.3.0",
      deviceMs: 100525,
    });
  });

  it("computes nasalPercent from the RMS pair itself instead of trusting the device value", () => {
    // device says 31.5, the band amplitudes say 25%
    expect(parseReading(V2)?.nasalPercent).toBeCloseTo(25, 10);
  });

  it("uses the device nasalPercent when only one RMS value is sent (they only count as a pair)", () => {
    const r = parseReading('{"nasalPercent":31.5,"speechDetected":true,"nasalRms":0.01}');
    expect(r?.nasalPercent).toBe(31.5);
    expect(r?.nasalRms).toBeUndefined();
    expect(r?.oralRms).toBeUndefined();
  });

  it("accepts a v2 message without nasalPercent when the RMS pair is there", () => {
    expect(parseReading('{"speechDetected":false,"nasalRms":0.002,"oralRms":0.006}')?.nasalPercent).toBeCloseTo(25, 10);
  });

  it("falls back to the device value when both RMS values are 0, and to 0 when there is none (firmware rule)", () => {
    expect(parseReading('{"nasalPercent":12,"speechDetected":false,"nasalRms":0,"oralRms":0}')?.nasalPercent).toBe(12);
    expect(parseReading('{"speechDetected":false,"nasalRms":0,"oralRms":0}')?.nasalPercent).toBe(0);
  });

  it("ignores broken v2 values instead of passing them on", () => {
    const r = parseReading(
      '{"nasalPercent":20,"speechDetected":true,"nasalRms":-1,"oralRms":0.1,"airflow":-3,"airflowUnit":"psi",' +
        '"seq":-1,"deviceId":"","fw":42,"deviceMs":1.5}',
    );
    expect(r).toEqual({ nasalPercent: 20, speechDetected: true });
  });

  it("keeps seq and deviceMs as uint32 (the largest value is allowed, one more is not)", () => {
    expect(parseReading('{"nasalPercent":1,"speechDetected":true,"seq":4294967295,"deviceMs":4294967295}')).toMatchObject({
      seq: 4294967295,
      deviceMs: 4294967295,
    });
    const over = parseReading('{"nasalPercent":1,"speechDetected":true,"seq":4294967296}');
    expect(over?.seq).toBeUndefined();
  });

  it("still needs speechDetected", () => {
    expect(parseReading('{"nasalRms":0.01,"oralRms":0.02}')).toBeNull();
  });

  it("v1 JSON and CSV still read exactly as before", () => {
    expect(parseReading('{"nasalPercent":31.5,"speechDetected":true,"nasalDb":-30.2,"oralDb":-22.0,"clip":false}')).toEqual({
      nasalPercent: 31.5,
      speechDetected: true,
      nasalDb: -30.2,
      oralDb: -22,
      clip: false,
    });
    expect(parseReading("28.5,1")).toEqual({ nasalPercent: 28.5, speechDetected: true });
    expect(parseReading("31.5,1,-30.2,-24.0,0")).toEqual({ nasalPercent: 31.5, speechDetected: true, nasalDb: -30.2, oralDb: -24, clip: false });
    expect(parseReading("28.5,1,-inf,-24.0,1")).toEqual({ nasalPercent: 28.5, speechDetected: true, nasalDb: -Infinity, oralDb: -24, clip: true });
    expect(parseReading("garbage")).toBeNull();
    expect(parseReading("")).toBeNull();
  });
});

describe("seqGap — packets lost between two sequence numbers (uint32, wraps)", () => {
  it("counts the numbers skipped", () => {
    expect(seqGap(10, 11)).toBe(0);
    expect(seqGap(10, 14)).toBe(3);
  });

  it("handles the wrap from 4294967295 to 0", () => {
    expect(seqGap(4294967295, 0)).toBe(0);
    expect(seqGap(4294967294, 1)).toBe(2);
  });

  it("a repeat or a jump backwards (device restarted) is not counted as loss", () => {
    expect(seqGap(10, 10)).toBe(0);
    expect(seqGap(5000, 0)).toBe(0);
  });
});
