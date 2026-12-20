import { sentenceById } from "./sentences";
import type { FailReason, LabSummary, SourceMix } from "./summary";
import type { LabSession } from "./types";

/**
 * ส่งออก CSV ของเครื่องมือทดสอบ: ไฟล์ค่าดิบ (หนึ่งแถวต่อหนึ่งค่าที่อุปกรณ์ส่งมา) และไฟล์สรุป
 * UTF-8 มี BOM (Excel เปิดภาษาไทยได้) ขึ้นบรรทัดแบบ CRLF ทศนิยมใช้จุด
 * ข้อมูลเดโมมีคำว่า demo ในคอลัมน์ data_source ทุกแถว และในชื่อไฟล์
 */

export interface ColumnDoc {
  key: string;
  th: string;
}

export const RAW_COLUMNS: readonly ColumnDoc[] = [
  { key: "session_id", th: "รหัสชุดทดสอบ (สุ่มตอนเริ่ม)" },
  { key: "tester_code", th: "รหัสผู้ทดสอบ (ไม่ใช่ชื่อ)" },
  { key: "data_source", th: "demo = สัญญาณจำลอง ไม่ใช่ค่าจริง · device = จากอุปกรณ์" },
  { key: "device_id", th: "รหัสอุปกรณ์ที่แพ็กเก็ตส่งมา (ว่าง = อุปกรณ์ยังไม่ส่ง)" },
  { key: "fw", th: "เวอร์ชันเฟิร์มแวร์ที่แพ็กเก็ตส่งมา (ว่าง = ยังไม่ส่ง)" },
  { key: "fitting", th: "รอบใส่เครื่องที่ (1 = ใส่ครั้งแรก)" },
  { key: "step", th: "ลำดับประโยคในรอบ" },
  { key: "sentence_id", th: "รหัสประโยค (o = ไม่มีเสียงนาสิก, n = เสียงนาสิกเยอะ)" },
  { key: "sentence_type", th: "oral = ไม่มีเสียงนาสิก · nasal = เสียงนาสิกเยอะ" },
  { key: "sentence_text", th: "ประโยคที่อ่าน" },
  { key: "take_id", th: "รหัสการอัดครั้งนี้" },
  { key: "attempt", th: "ครั้งที่อัดประโยคนี้ในรอบนี้ (2 ขึ้นไป = อัดใหม่)" },
  { key: "in_summary", th: "1 = ใช้ในสรุป · 0 = ถูกแทนด้วยการอัดใหม่" },
  { key: "take_started_at", th: "เวลาเริ่มอัด (ISO 8601, UTC)" },
  { key: "t_ms", th: "มิลลิวินาทีนับจากเริ่มอัด (เวลาที่เบราว์เซอร์ได้รับ)" },
  { key: "nasal_percent", th: "ค่าออกจมูก % ตามที่อุปกรณ์ส่ง (ค่าประมาณจากเสียง ไม่ใช่ลม)" },
  { key: "speech_detected", th: "1 = อุปกรณ์ว่ามีเสียงพูด (เฉพาะแถวนี้ที่นับในสรุป) · 0 = เงียบ" },
  { key: "nasal_db", th: "ระดับเสียงไมค์จมูก dBFS (-inf = ช่องเงียบสนิท/ไมค์หลุด)" },
  { key: "oral_db", th: "ระดับเสียงไมค์ปาก dBFS (-inf = ช่องเงียบสนิท/ไมค์หลุด)" },
  { key: "clip", th: "1 = สัญญาณล้น" },
  { key: "nasal_rms", th: "RMS ไมค์จมูก (protocol v2 ว่าง = ยังไม่ส่ง)" },
  { key: "oral_rms", th: "RMS ไมค์ปาก (protocol v2)" },
  { key: "airflow", th: "ค่าเซนเซอร์ลมจมูก (protocol v2 ยังไม่ต่อสาย)" },
  { key: "seq", th: "ลำดับแพ็กเก็ตจากอุปกรณ์ (protocol v2)" },
  { key: "device_ms", th: "เวลาในอุปกรณ์ ms (protocol v2)" },
];

export const SUMMARY_COLUMNS: readonly ColumnDoc[] = [
  { key: "session_id", th: "รหัสชุดทดสอบ" },
  { key: "tester_code", th: "รหัสผู้ทดสอบ" },
  { key: "data_source", th: "demo / device / mixed (ปนกัน) ของแถวนี้" },
  { key: "level", th: "take = ต่อการอัด · fitting = ต่อรอบใส่เครื่อง · overall = ทั้งชุด" },
  { key: "fitting", th: "รอบใส่เครื่องที่" },
  { key: "step", th: "ลำดับประโยค (เฉพาะแถว take)" },
  { key: "sentence_id", th: "รหัสประโยค (เฉพาะแถว take)" },
  { key: "sentence_type", th: "oral / nasal (เฉพาะแถว take)" },
  { key: "attempt", th: "ครั้งที่อัด (เฉพาะแถว take)" },
  { key: "in_summary", th: "1 = ใช้ในสรุป (เฉพาะแถว take)" },
  { key: "total_frames", th: "จำนวนค่าที่บันทึกทั้งหมด" },
  { key: "speech_frames", th: "จำนวนค่าที่มีเสียงพูด (ที่นับ)" },
  { key: "mean_nasal_percent", th: "ค่าเฉลี่ยออกจมูก % ของเฟรมที่มีเสียงพูด (แถว take)" },
  { key: "oral_mean", th: "ค่าเฉลี่ยของประโยคไม่มีเสียงนาสิก (เฉลี่ยรายประโยค)" },
  { key: "nasal_mean", th: "ค่าเฉลี่ยของประโยคเสียงนาสิกเยอะ (เฉลี่ยรายประโยค)" },
  { key: "separation", th: "nasal_mean − oral_mean (จุด %)" },
  { key: "oral_sd", th: "SD ข้ามรอบของ oral_mean (n−1, รอบที่ครบเท่านั้น)" },
  { key: "nasal_sd", th: "SD ข้ามรอบของ nasal_mean" },
  { key: "oral_range", th: "สูงสุด − ต่ำสุด ของ oral_mean ข้ามรอบ" },
  { key: "nasal_range", th: "สูงสุด − ต่ำสุด ของ nasal_mean ข้ามรอบ" },
  { key: "min_separation", th: "เกณฑ์: ระยะห่างขั้นต่ำทุกรอบ (ค่าตั้งต้นของต้นแบบ)" },
  { key: "max_sd", th: "เกณฑ์: SD ข้ามรอบสูงสุด (ค่าตั้งต้นของต้นแบบ)" },
  { key: "min_speech_frames", th: "เกณฑ์: เฟรมเสียงพูดขั้นต่ำต่อการอัด" },
  { key: "result", th: "take: ok/low-speech · fitting: pass/fail/incomplete · overall: pass/fail" },
  { key: "note", th: "เหตุผลที่ไม่ผ่าน (แถว overall)" },
];

/** A number written with a fixed count of decimals. */
interface Fixed {
  fixed: number | null;
  digits: number;
}

type Cell = string | number | boolean | null | undefined | Fixed;

const fixed = (v: number | null, digits = 2): Fixed => ({ fixed: v, digits });

export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") {
    if (Number.isNaN(v)) return "";
    if (v === -Infinity) return "-inf";
    if (v === Infinity) return "inf";
    return String(v);
  }
  if (typeof v === "object") return v.fixed === null || !Number.isFinite(v.fixed) ? "" : v.fixed.toFixed(v.digits);
  // text: never let Excel run it as a formula
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const BOM = "﻿";
const line = (cells: Cell[]) => cells.map(csvCell).join(",");
const file = (header: readonly ColumnDoc[], rows: Cell[][]) => BOM + [header.map((c) => c.key).join(","), ...rows.map(line)].join("\r\n") + "\r\n";

export function rawCsv(session: LabSession): string {
  const rows: Cell[][] = [];
  for (const take of session.takes) {
    const text = sentenceById(take.sentenceId)?.text ?? "";
    for (const r of take.rows) {
      rows.push([
        session.id,
        session.testerCode,
        take.source,
        r.deviceId ?? take.deviceId,
        r.fw ?? take.fw,
        take.fitting,
        take.step,
        take.sentenceId,
        take.sentenceType,
        text,
        take.id,
        take.attempt,
        !take.superseded,
        take.startedAt,
        r.t,
        r.nasalPercent,
        r.speechDetected,
        r.nasalDb,
        r.oralDb,
        r.clip,
        r.nasalRms,
        r.oralRms,
        r.airflow,
        r.seq,
        r.deviceMs,
      ]);
    }
  }
  return file(RAW_COLUMNS, rows);
}

function reasonText(r: FailReason): string {
  switch (r.code) {
    case "missing-takes":
      return `missing-takes fittings=${r.fittings.join("/")}`;
    case "low-speech":
      return `low-speech fittings=${r.fittings.join("/")} takes=${r.takes}`;
    case "separation":
      return `separation fittings=${r.fittings.join("/")}`;
    case "spread":
      return `spread-${r.type} sd=${r.sd.toFixed(2)}`;
  }
}

function mix(kinds: Iterable<string>): SourceMix {
  const set = new Set(kinds);
  return set.size === 0 ? "none" : set.size > 1 ? "mixed" : set.has("device") ? "device" : "demo";
}

export function summaryCsv(session: LabSession, summary: LabSummary): string {
  const c = summary.criteria;
  const rows: Cell[][] = [];
  const base = (source: string, level: string): Cell[] => [session.id, session.testerCode, source, level];
  const empty = (n: number): Cell[] => Array.from({ length: n }, () => null);
  const sourceOf = new Map(session.takes.map((t) => [t.id, t.source]));

  for (const t of summary.takes) {
    rows.push([
      ...base(sourceOf.get(t.takeId) ?? "", "take"),
      t.fitting,
      t.step,
      t.sentenceId,
      t.sentenceType,
      t.attempt,
      !t.superseded,
      t.totalFrames,
      t.speechFrames,
      fixed(t.mean),
      ...empty(10),
      t.enough ? "ok" : "low-speech",
      null,
    ]);
  }
  for (const f of summary.fittings) {
    const active = session.takes.filter((t) => t.fitting === f.fitting && !t.superseded);
    const counted = summary.takes.filter((t) => t.fitting === f.fitting && !t.superseded);
    rows.push([
      ...base(mix(active.map((t) => t.source)), "fitting"),
      f.fitting,
      ...empty(5),
      counted.reduce((a, t) => a + t.totalFrames, 0),
      counted.reduce((a, t) => a + t.speechFrames, 0),
      null,
      fixed(f.oralMean),
      fixed(f.nasalMean),
      fixed(f.separation),
      ...empty(4),
      c.minSeparation,
      null,
      c.minSpeechFrames,
      !f.complete ? "incomplete" : f.separationOk ? "pass" : "fail",
      null,
    ]);
  }
  rows.push([
    ...base(summary.source, "overall"),
    ...empty(9),
    null,
    null,
    null,
    fixed(summary.oral.sd),
    fixed(summary.nasal.sd),
    fixed(summary.oral.range),
    fixed(summary.nasal.range),
    c.minSeparation,
    c.maxSd,
    c.minSpeechFrames,
    summary.passed ? "pass" : "fail",
    summary.reasons.map(reasonText).join("; "),
  ]);
  return file(SUMMARY_COLUMNS, rows);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** pakkeng-lab_<local date>_<tester code>_<raw|summary>[_demo].csv */
export function csvFileName(session: LabSession, kind: "raw" | "summary", now: Date): string {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const code = session.testerCode.replace(/[^A-Z0-9_-]/gi, "") || "NOCODE";
  const demo = session.takes.some((t) => t.source === "demo") ? "_demo" : "";
  return `pakkeng-lab_${date}_${code}_${kind}${demo}.csv`;
}
