import { signalSource } from "./mock";
import type { SignalFrame } from "./SignalProcessor";
import type { SignalSource } from "./types";

export type StatusKind = "pass" | "try" | "idle" | "warn" | "done";

export interface MeterStatus {
  kind: StatusKind;
  text: string;
}

/**
 * Status line shared by all games for the "no usable data" cases.
 * `source` = where the data comes from (default: the active source): only the demo's drop is labelled "(จำลอง)".
 */
export function signalProblem(frame: SignalFrame, source: SignalSource["kind"] = signalSource().kind): MeterStatus | null {
  if (frame.status === "disconnected") {
    return { kind: "warn", text: source === "mock" ? "อุปกรณ์หลุด (จำลอง) · เกมหยุดนับไว้ก่อน" : "อุปกรณ์หลุด · เกมหยุดนับไว้ก่อน" };
  }
  if (frame.status === "connecting") return { kind: "warn", text: "กำลังเชื่อมต่ออุปกรณ์… ยังไม่นับคะแนน" };
  if (frame.status === "stale") return { kind: "warn", text: "สัญญาณไม่พร้อม · รอสักครู่ ยังไม่นับคะแนน" };
  if (frame.status === "channel") return { kind: "warn", text: "ไมค์ช่องหนึ่งไม่มีสัญญาณ · ให้ผู้ใหญ่ตรวจสายไมค์ ยังไม่นับคะแนน" };
  return null;
}
