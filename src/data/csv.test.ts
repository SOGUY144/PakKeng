import { describe, expect, it } from "vitest";
import dataModelDoc from "../../docs/DATA_MODEL.md?raw";
import { ATTEMPT_COLUMNS, attemptsCsv, BOM, csvCell, csvFileName, SESSION_COLUMNS, sessionsCsv } from "./csv";
import { createSeed } from "./seed";
import type { Session } from "./schema";
import { attemptRecord, MOCK } from "./testkit";

/** A small RFC 4180 reader, enough to check what Excel / a stats package would read back. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += ch;
  }
  return rows;
}

const NOW = new Date(2026, 11, 20, 10);
const device = attemptRecord({ airflow: 0.3, parentRating: "same" });
const demo = attemptRecord({ device: MOCK, attemptNo: 2 });
const sample = attemptRecord({ device: undefined, source: "sample", attemptNo: 3 });
const noSensor = attemptRecord({ attemptNo: 4 });

describe("attempts CSV", () => {
  const csv = attemptsCsv([sample, noSensor, demo, device]);
  const rows = parseCsv(csv.slice(1));
  const header = rows[0];
  const col = (r: string[], name: string) => r[header.indexOf(name)];

  it("is UTF-8 with a BOM and CRLF line ends, one header row, every row as wide as the header", () => {
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1).split("\r\n").at(-1)).toBe("");
    expect(csv.slice(1).replace(/\r\n/g, "")).not.toMatch(/\n/);
    expect(header).toEqual(ATTEMPT_COLUMNS.map((c) => c.header));
    for (const r of rows) expect(r).toHaveLength(header.length);
  });

  it("leaves sample rows out by default and labels demo rows", () => {
    expect(rows.slice(1).map((r) => col(r, "source"))).toEqual(["device", "demo", "device"]);
    expect(col(rows.find((r) => col(r, "source") === "demo")!, "source_label")).toBe("โหมดสาธิต (สัญญาณจำลอง)");
    const all = parseCsv(attemptsCsv([sample, device], { includeSample: true }).slice(1));
    expect(all.slice(1).map((r) => r[header.indexOf("source")])).toContain("sample");
    expect(parseCsv(attemptsCsv([demo, device], { sources: ["device"] }).slice(1))).toHaveLength(2);
  });

  it("keeps Thai text and the per-try values; a missing airflow reading is an empty cell, never 0", () => {
    const d = rows.find((r) => col(r, "attempt_id") === device.id)!;
    expect(col(d, "word")).toBe("ปา");
    expect(col(d, "nasalance_pct")).toBe("22.5");
    expect(col(d, "airflow")).toBe("0.3");
    expect(col(d, "parent_rating_label")).toBe("เหมือนตัวอย่าง");
    expect(col(d, "device_id")).toBe("pk-esp32-01");
    expect(col(d, "seq_first")).toBe("1200");
    const n = rows.find((r) => col(r, "attempt_id") === noSensor.id)!;
    expect(col(n, "airflow")).toBe("");
    expect(col(n, "parent_rating")).toBe("");
  });

  it("quotes commas, quotes and line breaks; text that looks like a formula is not run as one", () => {
    expect(csvCell('a,"b"\nc', true)).toBe('"a,""b""\nc"');
    expect(csvCell("=HYPERLINK(1)", true)).toBe("'=HYPERLINK(1)");
    expect(csvCell("-5")).toBe("-5");
    expect(csvCell(null)).toBe("");
    expect(csvCell(Number.NaN)).toBe("");
    const odd = attemptRecord({ word: '=1+1, "x"', attemptNo: 9 });
    const back = parseCsv(attemptsCsv([odd]).slice(1));
    expect(back[1][ATTEMPT_COLUMNS.findIndex((c) => c.header === "word")]).toBe(`'=1+1, "x"`);
  });

  it("every column is documented in docs/DATA_MODEL.md", () => {
    for (const c of [...ATTEMPT_COLUMNS, ...SESSION_COLUMNS]) expect(dataModelDoc).toContain(`\`${c.header}\``);
  });
});

describe("sessions CSV", () => {
  const seed = createSeed(NOW);
  const base = seed.sessions[0];
  const demoRound: Session = { ...base, id: "d-runner-1", source: "demo", words: ["ปา", "ตา"], startedAt: "2026-12-20T02:00:00.000Z" };
  const deviceRound: Session = { ...base, id: "d-kick-1", source: "device", game: "kick", deviceId: "pk-esp32-01", fw: "0.4.2", startedAt: "2026-12-20T03:00:00.000Z" };

  it("a fresh demo browser (sample only) exports just the header — sample is never exported by default", () => {
    expect(parseCsv(sessionsCsv(seed.sessions).slice(1))).toEqual([SESSION_COLUMNS.map((c) => c.header)]);
    expect(parseCsv(sessionsCsv(seed.sessions, { includeSample: true }).slice(1))).toHaveLength(seed.sessions.length + 1);
  });

  it("labels demo rounds, keeps Thai game names and device ids, and can be limited to one child", () => {
    const rows = parseCsv(sessionsCsv([...seed.sessions, deviceRound, demoRound]).slice(1));
    const h = rows[0];
    expect(rows.slice(1).map((r) => [r[h.indexOf("source")], r[h.indexOf("source_label")]])).toEqual([
      ["demo", "โหมดสาธิต (สัญญาณจำลอง)"],
      ["device", "อุปกรณ์จริง"],
    ]);
    expect(rows[1][h.indexOf("words")]).toBe("ปา ตา");
    expect(rows[2][h.indexOf("game_label")]).toBe("ยิงจุดโทษ");
    expect(rows[2][h.indexOf("device_id")]).toBe("pk-esp32-01");
    expect(parseCsv(sessionsCsv([deviceRound, { ...demoRound, childId: "C-021" }], { childId: "C-021" }).slice(1))).toHaveLength(2);
  });
});

describe("file name", () => {
  it("uses the child code and the local date, never a name", () => {
    expect(csvFileName("attempts", NOW, "C-014")).toBe("pakkeng-attempts-C-014-2026-12-20.csv");
    expect(csvFileName("sessions", NOW)).toBe("pakkeng-sessions-2026-12-20.csv");
  });
});
