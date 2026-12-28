import { describe, expect, it } from "vitest";
import { csvCell, csvFileName, RAW_COLUMNS, rawCsv, SUMMARY_COLUMNS, summaryCsv, TAKE_COLUMNS, takesCsv, takesFileName } from "./csv";
import { addTake, createSession, DEFAULT_CONFIG, planSteps } from "./protocol";
import { summarize } from "./summary";
import type { Criteria, LabSession, RawRow, SourceKind } from "./types";

const crit = (minSeparation: number): Criteria => ({ minSeparation, maxRange: null, maxSd: 5, minSpeechFrames: 1 });
const BOM = "﻿";

function tiny(source: SourceKind = "demo"): LabSession {
  let s = createSession("T01", { fittings: 2, perType: 1, criteria: DEFAULT_CONFIG.criteria }, new Date("2026-12-20T10:00:00Z"), "sess-1");
  for (let f = 1; f <= 2; f++) {
    for (const p of planSteps({ perType: 1 })) {
      const v = p.type === "oral" ? 20 : 60;
      const rows: RawRow[] = [
        { t: 0, nasalPercent: v, speechDetected: true, nasalDb: -30.5, oralDb: -22, clip: false },
        { t: 20, nasalPercent: 50, speechDetected: false },
      ];
      s = addTake(s, { id: `f${f}s${p.step}`, fitting: f, step: p.step, startedAt: "2026-12-20T10:00:00.000Z", durationMs: 40, source, deviceId: null, fw: null, missedPackets: null, rows });
    }
  }
  return s;
}

/** Split our own CSV (cells in this fixture never hold commas, quotes or newlines). */
const table = (csv: string) => csv.replace(BOM, "").trimEnd().split("\r\n").map((l) => l.split(","));

describe("CSV cells", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("ปู่ไปตกปลา")).toBe("ปู่ไปตกปลา");
  });

  it("writes numbers plainly (negatives too), -Infinity as -inf, and nothing for missing values", () => {
    expect(csvCell(-22.5)).toBe("-22.5");
    expect(csvCell(-Infinity)).toBe("-inf");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(Number.NaN)).toBe("");
    expect(csvCell(true)).toBe("1");
    expect(csvCell(false)).toBe("0");
  });

  it("defuses text that Excel would run as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@x")).toBe("'@x");
  });
});

describe("raw CSV", () => {
  it("starts with a UTF-8 BOM (Excel shows Thai), uses CRLF and the documented header", () => {
    const csv = rawCsv(tiny());
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv).toContain("\r\n");
    expect(table(csv)[0]).toEqual(RAW_COLUMNS.map((c) => c.key));
    expect(RAW_COLUMNS.every((c) => c.th.length > 0)).toBe(true);
  });

  it("has one row per recorded sample with its take metadata, silence rows included", () => {
    const [head, ...rows] = table(rawCsv(tiny()));
    expect(rows).toHaveLength(8);
    expect(rows.every((r) => r.length === head.length)).toBe(true);
    const col = (name: string) => head.indexOf(name);
    const first = rows[0];
    expect(first[col("tester_code")]).toBe("T01");
    expect(first[col("fitting")]).toBe("1");
    expect(first[col("sentence_id")]).toBe("o1");
    expect(first[col("sentence_type")]).toBe("oral");
    expect(first[col("sentence_text")]).toBe("ปู่ไปตกปลา");
    expect(first[col("nasal_percent")]).toBe("20");
    expect(first[col("speech_detected")]).toBe("1");
    expect(first[col("nasal_db")]).toBe("-30.5");
    expect(first[col("in_summary")]).toBe("1");
    expect(rows[1][col("speech_detected")]).toBe("0");
  });

  it("marks demo data as demo in every single row", () => {
    const [head, ...rows] = table(rawCsv(tiny("demo")));
    expect(rows.every((r) => r[head.indexOf("data_source")] === "demo")).toBe(true);
    const [h2, ...dev] = table(rawCsv(tiny("device")));
    expect(dev.every((r) => r[h2.indexOf("data_source")] === "device")).toBe(true);
  });

  it("keeps a redone take's rows, marked as not in the summary", () => {
    let s = tiny();
    s = addTake(s, { ...s.takes[0], id: "redo" });
    const [head, ...rows] = table(rawCsv(s));
    const old = rows.filter((r) => r[head.indexOf("take_id")] === "f1s1");
    expect(old.length).toBe(2);
    expect(old.every((r) => r[head.indexOf("in_summary")] === "0" && r[head.indexOf("attempt")] === "1")).toBe(true);
  });

  it("writes a dead channel as -inf", () => {
    let s = tiny();
    s = { ...s, takes: s.takes.map((t, i) => (i === 0 ? { ...t, rows: [{ t: 0, nasalPercent: 0, speechDetected: true, nasalDb: -Infinity, oralDb: -20 }] } : t)) };
    const [head, row] = table(rawCsv(s));
    expect(row[head.indexOf("nasal_db")]).toBe("-inf");
  });
});

describe("summary CSV", () => {
  it("has take, fitting and overall rows with the numbers and the result", () => {
    const s = tiny();
    const [head, ...rows] = table(summaryCsv(s, summarize(s, crit(20))));
    expect(head).toEqual(SUMMARY_COLUMNS.map((c) => c.key));
    const level = (l: string) => rows.filter((r) => r[head.indexOf("level")] === l);
    expect(level("take")).toHaveLength(4);
    expect(level("fitting")).toHaveLength(2);
    const overall = level("overall");
    expect(overall).toHaveLength(1);
    const f1 = level("fitting")[0];
    expect([f1[head.indexOf("oral_mean")], f1[head.indexOf("nasal_mean")], f1[head.indexOf("separation")], f1[head.indexOf("result")]]).toEqual(["20.00", "60.00", "40.00", "met"]);
    expect(overall[0][head.indexOf("result")]).toBe("met");
    expect(overall[0][head.indexOf("oral_sd")]).toBe("0.00");
    expect(overall[0][head.indexOf("min_separation")]).toBe("20");
    expect(rows.every((r) => r[head.indexOf("data_source")] === "demo")).toBe(true);
  });

  it("every row has exactly one cell per documented column, so take results land in the result column", () => {
    const s = tiny();
    const [head, ...rows] = table(summaryCsv(s, summarize(s, crit(20))));
    expect(rows.every((r) => r.length === head.length)).toBe(true);
    const take = rows.find((r) => r[head.indexOf("level")] === "take") as string[];
    expect([take[head.indexOf("mean_nasal_percent")], take[head.indexOf("result")], take[head.indexOf("note")]]).toEqual(["20.00", "ok", ""]);
  });

  it("writes not-met and the reasons when the criteria are not met", () => {
    const s = tiny();
    const [head, ...rows] = table(summaryCsv(s, summarize(s, crit(50))));
    const overall = rows.find((r) => r[head.indexOf("level")] === "overall") as string[];
    expect(overall[head.indexOf("result")]).toBe("not-met");
    expect(overall[head.indexOf("note")]).toContain("separation");
  });
});

describe("file name", () => {
  it("carries the date, the tester code, the kind, and says demo when demo data is inside", () => {
    const d = new Date(2026, 11, 20, 9, 5);
    expect(csvFileName(tiny("demo"), "raw", d)).toBe("pakkeng-lab_2026-12-20_T01_raw_demo.csv");
    expect(csvFileName(tiny("device"), "summary", d)).toBe("pakkeng-lab_2026-12-20_T01_summary.csv");
  });
});

describe("per-take CSV (the accuracy test's own format)", () => {
  it("starts with the agreed columns, in order", () => {
    expect(TAKE_COLUMNS.map((c) => c.key).slice(0, 13)).toEqual(["device_id", "firmware", "baffle", "tester_code", "fitting_no", "sentence_type", "take_no", "nasal_pct", "nasal_air", "level_ok", "clipped", "redo_of", "time"]);
  });

  it("numbers a redo as its own take and points at the one it replaces; unmeasured airflow stays empty", () => {
    let s: LabSession = { ...tiny("device"), baffle: "B" };
    s = addTake(s, { ...s.takes[0], id: "redo" });
    const [head, ...rows] = table(takesCsv(s));
    const col = (row: string[], k: string) => row[head.indexOf(k)];
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.length === head.length)).toBe(true);
    expect([col(rows[0], "take_no"), col(rows[0], "redo_of"), col(rows[0], "counts")]).toEqual(["1", "", "0"]);
    expect([col(rows[4], "take_no"), col(rows[4], "redo_of"), col(rows[4], "counts")]).toEqual(["2", "1", "1"]);
    expect([col(rows[4], "baffle"), col(rows[4], "nasal_pct"), col(rows[4], "nasal_air"), col(rows[4], "level_ok"), col(rows[4], "clipped")]).toEqual(["B", "20.00", "", "1", "0"]);
  });

  it("names the file after the device, cleaned; simulated takes are named DEMO and marked in every row", () => {
    const d = new Date(2026, 11, 20, 9, 5);
    const dev = tiny("device");
    const named = { ...dev, takes: dev.takes.map((t) => ({ ...t, deviceId: "PK/3F:7A" })) };
    expect(takesFileName(named, d)).toBe("pakkeng-accuracy_PK3F7A_2026-12-20.csv");
    expect(takesFileName(dev, d)).toBe("pakkeng-accuracy_unknown_2026-12-20.csv");
    expect(takesFileName(tiny("demo"), d)).toBe("pakkeng-accuracy_DEMO_2026-12-20.csv");
    const [head, ...rows] = table(takesCsv(tiny("demo")));
    expect(rows.every((r) => r[head.indexOf("data_source")] === "demo")).toBe(true);
  });
});
