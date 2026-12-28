import type { DemoDB, SignalKind } from "./schema";

export interface ReadyMark {
  at: string;
  /** "unknown": saved by the calibration screen before the pre-play check, which marked real devices as simulated too. */
  source: SignalKind | "unknown";
}

export const READY_SOURCE_LABEL: Record<ReadyMark["source"], string> = { device: "อุปกรณ์จริง", demo: "โหมดสาธิต", unknown: "ไม่ทราบแหล่ง" };

/** When the device was last ready for this child: the latest per source (a demo check never hides the device's), newest first. */
export function lastReady(db: Pick<DemoDB, "calibrations" | "dailyChecks">, childId: string): ReadyMark[] {
  const marks: ReadyMark[] = [];
  const cal = db.calibrations[childId];
  if (cal) {
    const old = (cal.aaNasal !== undefined || cal.maNasal !== undefined) && cal.valuesAt === undefined;
    marks.push({ at: cal.at, source: old ? "unknown" : cal.simulated ? "demo" : "device" });
  }
  for (const source of ["device", "demo"] as const) {
    const r = db.dailyChecks?.[childId]?.[source];
    if (r?.outcome === "ok") marks.push({ at: r.at, source });
  }
  marks.sort((a, b) => b.at.localeCompare(a.at));
  return marks.filter((m, i) => marks.findIndex((x) => x.source === m.source) === i);
}
