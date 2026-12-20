import { planSteps } from "./protocol";
import type { SentenceType } from "./sentences";
import type { Criteria, LabSession, LabTake } from "./types";

/**
 * สรุปผลการทดสอบความแม่น (pure)
 * - ต่อหนึ่งครั้งอัด: ค่าเฉลี่ย nasalPercent ของเฟรมที่มีเสียงพูดเท่านั้น (speechDetected = true และเป็นตัวเลข)
 * - ต่อหนึ่งรอบใส่เครื่อง: ค่าเฉลี่ยของประโยคปาก / ประโยคนาสิก (เฉลี่ยรายประโยค ประโยคละน้ำหนักเท่ากัน)
 *   และระยะห่าง = นาสิก − ปาก
 * - ข้ามรอบ: SD (แบบตัวอย่าง n−1) และช่วง (สูงสุด − ต่ำสุด) ของค่าเฉลี่ยแต่ละแบบ คิดจากรอบที่เก็บครบเท่านั้น
 * - ผ่านเมื่อ: ทุกรอบเก็บครบ (ทุกครั้งอัดมีเฟรมเสียงพูดพอ) · ระยะห่าง ≥ เกณฑ์ทุกรอบ · SD ของทั้งสองแบบ ≤ เกณฑ์
 */

export interface TakeStats {
  takeId: string;
  fitting: number;
  step: number;
  sentenceId: string;
  sentenceType: SentenceType;
  attempt: number;
  superseded: boolean;
  totalFrames: number;
  speechFrames: number;
  /** Mean nasal % over speech frames; null when there are none. */
  mean: number | null;
  /** speechFrames ≥ criteria.minSpeechFrames */
  enough: boolean;
  clipFrames: number;
  /** Frames where one mic channel was digitally silent (-Infinity dB). */
  deadFrames: number;
}

export interface FittingSummary {
  fitting: number;
  oralMean: number | null;
  nasalMean: number | null;
  /** nasalMean − oralMean (provisional while the fitting is incomplete). */
  separation: number | null;
  /** Steps with a take / steps planned. */
  recorded: number;
  expected: number;
  /** Takes in this fitting with too few speech frames. */
  lowSpeech: number;
  complete: boolean;
  /** Judged only for a complete fitting. */
  separationOk: boolean | null;
}

export interface Spread {
  /** Complete fittings the spread is computed from. */
  n: number;
  mean: number | null;
  /** Sample SD (n − 1); null below 2 fittings. */
  sd: number | null;
  range: number | null;
  min: number | null;
  max: number | null;
}

export type FailReason =
  | { code: "missing-takes"; fittings: number[] }
  | { code: "low-speech"; fittings: number[]; takes: number }
  | { code: "separation"; fittings: number[] }
  | { code: "spread"; type: SentenceType; sd: number };

export type SourceMix = "none" | "demo" | "device" | "mixed";

export interface LabSummary {
  criteria: Criteria;
  /** Every take, superseded ones included (marked). */
  takes: TakeStats[];
  fittings: FittingSummary[];
  oral: Spread;
  nasal: Spread;
  passed: boolean;
  reasons: FailReason[];
  /** Where the takes that count came from. */
  source: SourceMix;
}

const mean = (xs: number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

export function takeStats(take: LabTake, minSpeechFrames: number): TakeStats {
  const values: number[] = [];
  let clipFrames = 0;
  let deadFrames = 0;
  for (const r of take.rows) {
    if (r.clip === true) clipFrames++;
    if (r.nasalDb === -Infinity || r.oralDb === -Infinity) deadFrames++;
    if (r.speechDetected === true && typeof r.nasalPercent === "number" && Number.isFinite(r.nasalPercent)) values.push(r.nasalPercent);
  }
  return {
    takeId: take.id,
    fitting: take.fitting,
    step: take.step,
    sentenceId: take.sentenceId,
    sentenceType: take.sentenceType,
    attempt: take.attempt,
    superseded: take.superseded,
    totalFrames: take.rows.length,
    speechFrames: values.length,
    mean: mean(values),
    enough: values.length >= minSpeechFrames,
    clipFrames,
    deadFrames,
  };
}

export function spread(values: number[]): Spread {
  const n = values.length;
  const m = mean(values);
  if (n === 0 || m === null) return { n: 0, mean: null, sd: null, range: null, min: null, max: null };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const sd = n < 2 ? null : Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1));
  return { n, mean: m, sd, range: max - min, min, max };
}

export function summarize(session: LabSession, criteria: Criteria = session.config.criteria): LabSummary {
  const stats = session.takes.map((t) => takeStats(t, criteria.minSpeechFrames));
  const active = stats.filter((t) => !t.superseded);
  const expected = planSteps(session.config.perType).length;

  const fittings: FittingSummary[] = [];
  for (let f = 1; f <= session.config.fittings; f++) {
    const mine = active.filter((t) => t.fitting === f);
    const usable = mine.filter((t) => t.enough && t.mean !== null);
    const oralMean = mean(usable.filter((t) => t.sentenceType === "oral").map((t) => t.mean as number));
    const nasalMean = mean(usable.filter((t) => t.sentenceType === "nasal").map((t) => t.mean as number));
    const lowSpeech = mine.length - usable.length;
    const complete = mine.length === expected && lowSpeech === 0;
    const separation = oralMean !== null && nasalMean !== null ? nasalMean - oralMean : null;
    fittings.push({
      fitting: f,
      oralMean,
      nasalMean,
      separation,
      recorded: mine.length,
      expected,
      lowSpeech,
      complete,
      separationOk: complete && separation !== null ? separation >= criteria.minSeparation : null,
    });
  }

  const done = fittings.filter((f) => f.complete);
  const oral = spread(done.map((f) => f.oralMean as number));
  const nasal = spread(done.map((f) => f.nasalMean as number));

  const reasons: FailReason[] = [];
  const missing = fittings.filter((f) => f.recorded < f.expected).map((f) => f.fitting);
  if (missing.length) reasons.push({ code: "missing-takes", fittings: missing });
  const low = fittings.filter((f) => f.lowSpeech > 0);
  if (low.length) reasons.push({ code: "low-speech", fittings: low.map((f) => f.fitting), takes: low.reduce((a, f) => a + f.lowSpeech, 0) });
  const weak = fittings.filter((f) => f.separationOk === false).map((f) => f.fitting);
  if (weak.length) reasons.push({ code: "separation", fittings: weak });
  if (oral.sd !== null && oral.sd > criteria.maxSd) reasons.push({ code: "spread", type: "oral", sd: oral.sd });
  if (nasal.sd !== null && nasal.sd > criteria.maxSd) reasons.push({ code: "spread", type: "nasal", sd: nasal.sd });

  const kinds = new Set(session.takes.filter((t) => !t.superseded).map((t) => t.source));
  const source: SourceMix = kinds.size === 0 ? "none" : kinds.size > 1 ? "mixed" : kinds.has("device") ? "device" : "demo";

  return { criteria, takes: stats, fittings, oral, nasal, passed: reasons.length === 0, reasons, source };
}
