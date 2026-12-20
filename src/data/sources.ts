import type { Session } from "./schema";

/**
 * Where a record came from. Three different things that must never be averaged or summed together:
 *  - "sample": seeded example history (not a real child, never progress),
 *  - "demo":   played in this app on the labelled simulated signal (mock device),
 *  - "device": played on a real device.
 */
export type DataSource = Session["source"];

/** Every source, in the order a summary view prefers them: real device practice first, then the demo, then sample. */
export const DATA_SOURCES: readonly DataSource[] = ["device", "demo", "sample"];

/** Short Thai label for a source (for UI labels, CSV and reports). */
export const SOURCE_LABEL: Record<DataSource, string> = {
  device: "อุปกรณ์จริง",
  demo: "โหมดสาธิต (สัญญาณจำลอง)",
  sample: "ข้อมูลตัวอย่าง",
};

export function isDataSource(x: unknown): x is DataSource {
  return x === "device" || x === "demo" || x === "sample";
}

/**
 * The one source a summary view (chart, weekly numbers, practice days, star total) shows when the caller does not
 * name one: real device if there is any, else the labelled demo, else the seeded sample; null when there is nothing.
 * A view built from this never mixes sources.
 */
export function viewSource(records: readonly { source: DataSource }[]): DataSource | null {
  for (const s of DATA_SOURCES) if (records.some((r) => r.source === s)) return s;
  return null;
}

/** The records of one source (none when the source is null). */
export function ofSource<T extends { source: DataSource }>(records: readonly T[], source: DataSource | null): T[] {
  return source === null ? [] : records.filter((r) => r.source === source);
}
