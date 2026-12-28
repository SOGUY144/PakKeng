import { describe, expect, it } from "vitest";
import { RESEARCH_NOTE } from "../data/copy";
import { labStatus, NOT_PASSED_TITLE, PROBLEM_TEXT, reasonLines, rowResultText } from "./copy";
import { addTake, createSession, DEFAULT_CONFIG, planSteps } from "./protocol";
import { summarize } from "./summary";
import type { Criteria, LabSession, SourceKind } from "./types";

const SET: Criteria = { minSeparation: 20, maxRange: 5, maxSd: null, minSpeechFrames: null };

function run(o: { criteria?: Criteria; source?: SourceKind; id?: string | null; baffle?: string; nasal?: number; fittings?: number } = {}): LabSession {
  const { criteria = SET, source = "device", id = "PK-1", baffle = "B", nasal = 60, fittings = 5 } = o;
  let s = createSession("T01", { ...DEFAULT_CONFIG, criteria }, new Date(), "s", baffle);
  for (let f = 1; f <= fittings; f++) {
    for (const p of planSteps(s.config)) {
      const nasalPercent = p.type === "oral" ? 20 : nasal;
      s = addTake(s, { id: `${f}-${p.step}`, fitting: f, step: p.step, startedAt: "x", durationMs: 1, source, deviceId: id, fw: id && "0.4", missedPackets: null, rows: [{ t: 0, nasalPercent, speechDetected: true }] });
    }
  }
  return s;
}
const status = (s: LabSession) => labStatus(s, summarize(s));

describe("lab wording", () => {
  it("shows the required research-prototype line word for word", () => {
    expect(RESEARCH_NOTE).toBe("ต้นแบบเพื่อการวิจัย ไม่ใช่เพื่อการวินิจฉัยหรือรักษา");
  });

  it("says 'not passed, do not use with children' in every state, criteria met included", () => {
    expect(NOT_PASSED_TITLE).toBe("ยังไม่ผ่าน · ห้ามใช้กับเด็ก");
    const cases: [string, LabSession][] = [
      ["met", run()],
      ["incomplete", run({ fittings: 2 })],
      ["no-criteria", run({ criteria: DEFAULT_CONFIG.criteria })],
      ["not-met", run({ nasal: 30 })],
      ["demo", run({ source: "demo" })],
      ["unknown-device", run({ id: null })],
      ["unknown-device", run({ baffle: "" })],
    ];
    for (const [outcome, s] of cases) expect(status(s)).toMatchObject({ title: NOT_PASSED_TITLE, outcome });
    expect(labStatus(null, null).title).toBe(NOT_PASSED_TITLE);
    expect(status(run()).detail).toBe("เข้าเกณฑ์รอบนี้แล้ว รอหมอยืนยัน");
  });

  it("another device, firmware or source on the line after the run asks for a new run", () => {
    const s = run();
    const now = { source: "device", deviceId: "PK-1", fw: "0.4" } as const;
    const at = (n: Parameters<typeof labStatus>[2]) => labStatus(s, summarize(s), n);
    expect(at(now).outcome).toBe("met");
    expect(at({ ...now, deviceId: "PK-2" })).toMatchObject({ title: NOT_PASSED_TITLE, outcome: "other-device" });
    expect(at({ ...now, fw: "0.5" }).detail).toContain("ทดสอบใหม่ทั้งชุด");
    // demo is what the page starts in after a reload, and a silent device has not said who it is
    expect(at({ source: "demo", deviceId: "MOCK", fw: "mock" }).outcome).toBe("met");
    expect(at({ source: "device", deviceId: null, fw: null }).outcome).toBe("met");
  });

  it("simulated numbers that meet the criteria are still only a demo", () => {
    const s = run({ source: "demo" });
    expect(summarize(s).met).toBe(true);
    expect(status(s).detail).toContain("ไม่นับเป็นผลของเครื่อง");
  });

  it("names each row's result without ever saying it passed", () => {
    expect((["wait", "unset", "no", "yes"] as const).map((r) => rowResultText(r, 5))).toEqual(["รอครบ 5", "ยังไม่ตั้งเกณฑ์", "ยังไม่ผ่าน", "เข้าเกณฑ์"]);
  });

  it("a take that does not count is put on the signal, not the reader", () => {
    for (const t of Object.values(PROBLEM_TEXT)) expect(t).not.toMatch(/ผิด|พลาด/);
  });

  it("turns each reason into one plain Thai line with the numbers", () => {
    expect(
      reasonLines(
        [
          { code: "missing-takes", fittings: [2, 3] },
          { code: "unusable", fittings: [1], takes: 2 },
          { code: "separation", fittings: [1, 3] },
          { code: "spread", type: "oral", measure: "range", value: 7.25 },
        ],
        SET,
      ),
    ).toEqual([
      "ยังอัดไม่ครบในครั้งที่ 2, 3",
      "มี 2 รอบที่สัญญาณใช้ไม่ได้ (ครั้งที่ 1) ให้อัดใหม่",
      "สองชนิดประโยคห่างกันไม่ถึง 20 จุด ในครั้งที่ 1, 3",
      "ค่าประโยคไม่มีเสียงนาสิกต่างกัน 7.3 จุดเมื่อใส่ใหม่ เกิน 5",
    ]);
  });
});
