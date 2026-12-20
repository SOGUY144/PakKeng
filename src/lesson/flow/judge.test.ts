import { describe, expect, it } from "vitest";
import { judgeAttempt, judgeValues, judgeWord, unusableReason } from "./judge";
import type { LessonItemRef, UtteranceValues } from "./types";

const PLA: LessonItemRef = { id: "w-pla", word: "ปลา", resonance: "oral", threshold: { maxNasalance: 30, maxAirflow: 0.2 } };
const MA: LessonItemRef = { id: "w-ma", word: "มา", resonance: "nasal", threshold: { maxNasalance: 100, minNasalance: 45 } };

const values = (over: Partial<UtteranceValues> = {}): UtteranceValues => ({
  nasalance: 20,
  levels: { oralDb: -30, nasalDb: -40 },
  loudEnough: true,
  airflow: 0.1,
  ...over,
});

describe("judgeValues: inside the therapist's per-word threshold", () => {
  it("passes values inside every bound (bounds are inclusive)", () => {
    expect(judgeValues(values(), PLA.threshold)).toEqual({ usable: true, ok: true, reasons: [], airflowChecked: true });
    expect(judgeValues(values({ nasalance: 30, airflow: 0.2 }), PLA.threshold).ok).toBe(true);
  });

  it("flags nasal resonance above the bound", () => {
    expect(judgeValues(values({ nasalance: 31 }), PLA.threshold).reasons).toEqual(["nasalResonanceHigh"]);
  });

  it("flags nasal air leak separately from nasal resonance", () => {
    expect(judgeValues(values({ airflow: 0.5 }), PLA.threshold).reasons).toEqual(["nasalAirLeak"]);
    expect(judgeValues(values({ nasalance: 60, airflow: 0.5 }), PLA.threshold).reasons).toEqual(["nasalAirLeak", "nasalResonanceHigh"]);
  });

  it("flags too little nasal resonance on a word that should carry it", () => {
    expect(judgeValues(values({ nasalance: 40 }), MA.threshold).reasons).toEqual(["nasalResonanceLow"]);
    expect(judgeValues(values({ nasalance: 45 }), MA.threshold).ok).toBe(true);
  });

  it("never judges nasalance or airflow of a quiet attempt: speaking softly must not pass", () => {
    // a whisper can look perfectly oral; the loudness gate (#2) comes first
    const r = judgeValues(values({ loudEnough: false, nasalance: 5, airflow: 0 }), PLA.threshold);
    expect(r).toEqual({ usable: false, ok: false, reasons: ["tooQuiet"], airflowChecked: false });
  });

  it("does not judge a clipped (overloaded) attempt or one without a usable nasalance", () => {
    expect(judgeValues(values({ clipped: true }), PLA.threshold)).toMatchObject({ usable: false, reasons: ["tooLoud"] });
    expect(judgeValues(values({ nasalance: null }), PLA.threshold)).toMatchObject({ usable: false, reasons: ["noSignal"] });
    expect(judgeValues(values({ nasalance: Number.NaN }), PLA.threshold)).toMatchObject({ usable: false, reasons: ["noSignal"] });
    expect(unusableReason(values({ loudEnough: false, clipped: true, nasalance: null }))).toBe("tooQuiet");
    expect(unusableReason(values())).toBeNull();
  });

  it("does not fail anyone because the device has no airflow sensor", () => {
    const noSensor = values({ airflow: undefined });
    expect(judgeValues(noSensor, PLA.threshold)).toEqual({ usable: true, ok: true, reasons: [], airflowChecked: false });
  });

  it("does not check airflow when the therapist set no airflow bound", () => {
    expect(judgeValues(values({ airflow: 9 }), { maxNasalance: 30 })).toEqual({ usable: true, ok: true, reasons: [], airflowChecked: false });
  });
});

describe("judgeWord: the parent's button is the only word-likeness source (no speech recognition)", () => {
  it("maps the two buttons and the missing answer", () => {
    expect(judgeWord(PLA, { rating: "like" })).toEqual({ wordLike: true, clusterDropped: false });
    expect(judgeWord(PLA, { rating: "notLike" })).toEqual({ wordLike: false, clusterDropped: false });
    expect(judgeWord(PLA, { rating: null })).toEqual({ wordLike: null, clusterDropped: false });
  });

  it("never fails ปลา said as ปา, even when the parent pressed ไม่เหมือนตัวอย่าง because the ล was missing", () => {
    expect(judgeWord(PLA, { rating: "notLike", heardAs: "ปา" })).toEqual({ wordLike: true, clusterDropped: true });
    expect(judgeWord(PLA, { rating: "like", heardAs: "ปา" })).toEqual({ wordLike: true, clusterDropped: true });
  });

  it("heardAs only forgives a dropped cluster: not-like + the full word stays not-like", () => {
    // the parent heard something wrong (e.g. a sound made in the throat) and tapped the target in the picker
    expect(judgeWord(PLA, { rating: "notLike", heardAs: "ปลา" })).toEqual({ wordLike: false, clusterDropped: false });
    expect(judgeWord(PLA, { rating: "notLike", heardAs: "อา" })).toEqual({ wordLike: false, clusterDropped: false });
  });

  it("heardAs without a button is not a rating (a pass always needs the parent's button)", () => {
    expect(judgeWord(PLA, { rating: null, heardAs: "ปา" })).toEqual({ wordLike: null, clusterDropped: false });
    expect(judgeWord(PLA, { rating: null, heardAs: "ปลา" })).toEqual({ wordLike: null, clusterDropped: false });
  });

  it("lets a 'heard as' that is another word override a careless ‘like’", () => {
    expect(judgeWord(PLA, { rating: "like", heardAs: "อา" })).toEqual({ wordLike: false, clusterDropped: false });
  });

  it("ignores an empty 'heard as'", () => {
    expect(judgeWord(PLA, { rating: "notLike", heardAs: "  " })).toEqual({ wordLike: false, clusterDropped: false });
    expect(judgeWord(PLA, { rating: "like", heardAs: "" })).toEqual({ wordLike: true, clusterDropped: false });
  });

  it("uses the word bank's accepted forms when it lists them", () => {
    const strict: LessonItemRef = { ...PLA, clusterFreeForms: [] };
    expect(judgeWord(strict, { rating: "notLike", heardAs: "ปา" }).wordLike).toBe(false);
  });
});

describe("judgeAttempt: a pass needs BOTH the word like the example AND the values inside the threshold", () => {
  it("passes only when both hold", () => {
    const j = judgeAttempt(PLA, values(), { rating: "like" });
    expect(j.outcome).toBe("pass");
    expect(j.reasons).toEqual([]);
  });

  it("does not pass good values when the parent said not like the example", () => {
    const j = judgeAttempt(PLA, values(), { rating: "notLike" });
    expect(j.outcome).toBe("notYet");
    expect(j.reasons).toEqual(["parentNotLike"]);
  });

  it("does not pass a word said like the example when the values are outside the threshold", () => {
    const j = judgeAttempt(PLA, values({ nasalance: 55 }), { rating: "like" });
    expect(j.outcome).toBe("notYet");
    expect(j.reasons).toEqual(["nasalResonanceHigh"]);
  });

  it("no rating + good values = values-only, never a full pass (even with a heardAs)", () => {
    for (const heardAs of [undefined, "ปา", "ปลา"]) {
      const j = judgeAttempt(PLA, values(), { rating: null, heardAs });
      expect(j.outcome).toBe("valuesOnly");
      expect(j.wordLike).toBeNull();
      expect(j.valuesOk).toBe(true);
      expect(j.reasons).toEqual([]);
    }
  });

  it("no rating + values outside the threshold = not yet (the values alone already rule out a pass)", () => {
    const j = judgeAttempt(PLA, values({ airflow: 0.9 }), { rating: null });
    expect(j.outcome).toBe("notYet");
    expect(j.reasons).toEqual(["nasalAirLeak"]);
  });

  it("an unusable signal is not judged at all, whatever the parent pressed", () => {
    expect(judgeAttempt(PLA, values({ loudEnough: false }), { rating: "like" })).toMatchObject({ outcome: "unusable", reasons: ["tooQuiet"] });
    expect(judgeAttempt(PLA, values({ clipped: true }), { rating: "notLike" })).toMatchObject({ outcome: "unusable", reasons: ["tooLoud"] });
  });

  it("orders every reason by priority: parent, air leak, resonance", () => {
    const k = judgeAttempt(PLA, values({ nasalance: 70, airflow: 0.9 }), { rating: "notLike" });
    expect(k.reasons).toEqual(["parentNotLike", "nasalAirLeak", "nasalResonanceHigh"]);
  });

  it("passes ปลา said as ปา with good values (cluster drop is never a failure)", () => {
    const j = judgeAttempt(PLA, values(), { rating: "notLike", heardAs: "ปา" });
    expect(j.outcome).toBe("pass");
    expect(j.clusterDropped).toBe(true);
  });
});
