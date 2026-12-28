import { QUALITY_DEFAULTS } from "../signal/quality";
import { activeTake, planSteps } from "./protocol";
import type { SentenceType } from "./sentences";
import type { Criteria, LabSession, LabTake } from "./types";

/**
 * สรุปผลการทดสอบเครื่อง (pure)
 * - ต่อหนึ่งรอบอ่าน: ค่าเฉลี่ย nasalPercent ของเฟรมที่มีเสียงพูดเท่านั้น (speechDetected = true และเป็นตัวเลข)
 * - ต่อการใส่เครื่องหนึ่งครั้ง: ค่าเฉลี่ยและ SD ของรอบอ่านแต่ละแบบ ระยะห่าง = นาสิก − ปาก และลมจมูกเฉลี่ย
 * - ข้ามครั้ง: SD (n−1) และช่วง (สูงสุด − ต่ำสุด) ของค่าเฉลี่ยแต่ละแบบ คิดจากครั้งที่เก็บครบเท่านั้น
 * - เข้าเกณฑ์เมื่อ: ทุกครั้งเก็บครบ · ระยะห่าง ≥ เกณฑ์ทุกครั้ง · ค่าระหว่างครั้งต่างกันไม่เกินเกณฑ์
 *   เกณฑ์ที่ยังไม่มีคนตั้ง (null) = ยังตัดสินไม่ได้ ไม่ใช่เข้าเกณฑ์
 */

/** Why a take does not count: the signal, never the reader. */
export type TakeProblem = "mic-missing" | "clipped" | "low-speech" | "quiet";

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
  /** Mean nose airflow over speech frames; null when the sensor sent nothing. */
  air: number | null;
  /** null = the take counts. */
  problem: TakeProblem | null;
  /** Loud enough to use; null when the device sends no levels. */
  levelOk: boolean | null;
  clipFrames: number;
  /** Frames where one mic channel carried no signal. */
  deadFrames: number;
}

export interface FittingSummary {
  fitting: number;
  oralMean: number | null;
  nasalMean: number | null;
  /** Sample SD between the takes of this fitting; null below 2 takes. */
  oralSd: number | null;
  nasalSd: number | null;
  oralAir: number | null;
  nasalAir: number | null;
  /** nasalMean − oralMean (provisional while the fitting is incomplete). */
  separation: number | null;
  /** Steps with a take / steps planned. */
  recorded: number;
  expected: number;
  /** Takes in this fitting that do not count (too little speech, clipped, a mic missing). */
  unusable: number;
  complete: boolean;
  /** Judged only for a complete fitting, and only when the criterion is set. */
  separationOk: boolean | null;
  /** Worth doing again: too little separation, or the one furthest from the others when they differ too much. */
  flagged: boolean;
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
  | { code: "unusable"; fittings: number[]; takes: number }
  | { code: "separation"; fittings: number[] }
  | { code: "spread"; type: SentenceType; measure: "range" | "sd"; value: number };

export type SourceMix = "none" | "demo" | "device" | "mixed";
/** wait = not every fitting is complete · unset = nobody set the number */
export type RowResult = "wait" | "unset" | "no" | "yes";

export interface LabSummary {
  criteria: Criteria;
  /** Every take, superseded ones included (marked). */
  takes: TakeStats[];
  fittings: FittingSummary[];
  oral: Spread;
  nasal: Spread;
  /** Smallest separation of the complete fittings. */
  minSeparation: number | null;
  complete: boolean;
  separationResult: RowResult;
  repeatResult: RowResult;
  /** Both criteria set and met. Says nothing about use with children. */
  met: boolean;
  reasons: FailReason[];
  /** Where the takes that count came from. */
  source: SourceMix;
}

const mean = (xs: number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * `checkSignal` = also leave out takes with a clipped or missing channel or a level too low to use.
 * Runs saved by the first version were judged by speech frames alone and keep that rule.
 */
export function takeStats(take: LabTake, minSpeechFrames: number | null, checkSignal = true): TakeStats {
  const values: number[] = [];
  const air: number[] = [];
  let clipFrames = 0;
  let deadFrames = 0;
  let loudest: number | null = null;
  // same limits as the live signal chips (signal/quality.ts), so the page never shows a fault and then counts the take
  const deadDb = checkSignal ? QUALITY_DEFAULTS.deadDb : -Infinity;
  const clipDb = checkSignal ? QUALITY_DEFAULTS.clipDb : Infinity;
  for (const r of take.rows) {
    const levels = [r.nasalDb, r.oralDb].filter((v) => v !== undefined);
    if (r.clip === true || levels.some((v) => v >= clipDb)) clipFrames++;
    if (levels.some((v) => v <= deadDb)) deadFrames++;
    if (r.speechDetected !== true) continue;
    if (isNum(r.nasalPercent)) values.push(r.nasalPercent);
    if (isNum(r.airflow)) air.push(r.airflow);
    if (r.nasalDb !== undefined && r.oralDb !== undefined) loudest = Math.max(loudest ?? -Infinity, r.nasalDb, r.oralDb);
  }
  const levelOk = loudest === null ? null : loudest >= QUALITY_DEFAULTS.quietDb;
  const few = values.length < (minSpeechFrames ?? 1);
  const signal: TakeProblem | null = !checkSignal ? null : deadFrames > 0 ? "mic-missing" : clipFrames > 0 ? "clipped" : null;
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
    air: mean(air),
    problem: signal ?? (few ? "low-speech" : checkSignal && levelOk === false ? "quiet" : null),
    levelOk,
    clipFrames,
    deadFrames,
  };
}

/** The rule this run's takes are judged by. */
export function statsFor(session: LabSession, take: LabTake, criteria: Criteria = session.config.criteria): TakeStats {
  return takeStats(take, criteria.minSpeechFrames, session.config.plan === "blocks");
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

/** Move to the next step that still needs a take that counts, going on from here and then from the start; none left = null. */
export function nextOpen(session: LabSession): LabSession {
  const steps = planSteps(session.config).length;
  const total = session.config.fittings * steps;
  const at = session.cursor ? (session.cursor.fitting - 1) * steps + session.cursor.step - 1 : 0;
  for (let i = 0; i < total; i++) {
    const n = (at + i) % total;
    const cursor = { fitting: Math.floor(n / steps) + 1, step: (n % steps) + 1 };
    const take = activeTake(session, cursor.fitting, cursor.step);
    if (!take || statsFor(session, take).problem !== null) return { ...session, cursor };
  }
  return { ...session, cursor: null };
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function summarize(session: LabSession, criteria: Criteria = session.config.criteria): LabSummary {
  const stats = session.takes.map((t) => statsFor(session, t, criteria));
  const active = stats.filter((t) => !t.superseded);
  const expected = planSteps(session.config).length;

  const fittings: FittingSummary[] = [];
  for (let f = 1; f <= session.config.fittings; f++) {
    const mine = active.filter((t) => t.fitting === f);
    const usable = mine.filter((t) => t.problem === null);
    const of = (type: SentenceType) => usable.filter((t) => t.sentenceType === type);
    const oral = spread(of("oral").map((t) => t.mean as number));
    const nasal = spread(of("nasal").map((t) => t.mean as number));
    const air = (type: SentenceType) => mean(of(type).map((t) => t.air).filter(isNum));
    const complete = usable.length === expected;
    const separation = oral.mean !== null && nasal.mean !== null ? nasal.mean - oral.mean : null;
    const separationOk = complete && separation !== null && criteria.minSeparation !== null ? separation >= criteria.minSeparation : null;
    fittings.push({
      fitting: f,
      oralMean: oral.mean,
      nasalMean: nasal.mean,
      oralSd: oral.sd,
      nasalSd: nasal.sd,
      oralAir: air("oral"),
      nasalAir: air("nasal"),
      separation,
      recorded: mine.length,
      expected,
      unusable: mine.length - usable.length,
      complete,
      separationOk,
      flagged: separationOk === false,
    });
  }

  const done = fittings.filter((f) => f.complete);
  const complete = done.length === fittings.length;
  const oral = spread(done.map((f) => f.oralMean as number));
  const nasal = spread(done.map((f) => f.nasalMean as number));

  const reasons: FailReason[] = [];
  const missing = fittings.filter((f) => f.recorded < f.expected).map((f) => f.fitting);
  if (missing.length) reasons.push({ code: "missing-takes", fittings: missing });
  const low = fittings.filter((f) => f.unusable > 0);
  if (low.length) reasons.push({ code: "unusable", fittings: low.map((f) => f.fitting), takes: low.reduce((a, f) => a + f.unusable, 0) });
  const weak = fittings.filter((f) => f.separationOk === false).map((f) => f.fitting);
  if (weak.length) reasons.push({ code: "separation", fittings: weak });

  // first-version runs were judged by SD; new ones by the plain difference between fittings
  const measure = session.config.plan === "blocks" ? "range" : "sd";
  const allowed = measure === "range" ? criteria.maxRange : criteria.maxSd;
  let apart = false;
  for (const type of ["oral", "nasal"] as const) {
    const value = (type === "oral" ? oral : nasal)[measure];
    if (value === null || allowed === null || value <= allowed) continue;
    apart = true;
    reasons.push({ code: "spread", type, measure, value });
    const key = type === "oral" ? "oralMean" : "nasalMean";
    const mid = median(done.map((f) => f[key] as number));
    const off = done.map((f) => Math.abs((f[key] as number) - mid));
    done[off.indexOf(Math.max(...off))].flagged = true;
  }

  const row = (limit: number | null, bad: boolean): RowResult => (!complete ? "wait" : limit === null ? "unset" : bad ? "no" : "yes");
  const separationResult = row(criteria.minSeparation, weak.length > 0);
  const repeatResult = row(allowed, apart);

  const kinds = new Set(session.takes.filter((t) => !t.superseded).map((t) => t.source));
  const source: SourceMix = kinds.size === 0 ? "none" : kinds.size > 1 ? "mixed" : kinds.has("device") ? "device" : "demo";
  const gaps = done.map((f) => f.separation as number);

  return {
    criteria,
    takes: stats,
    fittings,
    oral,
    nasal,
    minSeparation: gaps.length ? Math.min(...gaps) : null,
    complete,
    separationResult,
    repeatResult,
    met: separationResult === "yes" && repeatResult === "yes",
    reasons,
    source,
  };
}
