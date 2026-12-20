import { describe, expect, it } from "vitest";
import { recordRenderDelay, renderDelayStats, resetRenderDelay } from "./latency";
import { SignalProcessor } from "./SignalProcessor";
import { signalProblem } from "./status";

const frame = (conn: "connected" | "connecting" | "disconnected") => new SignalProcessor().step(null, conn, 0);

describe("signalProblem — '(จำลอง)' only when the data really is simulated", () => {
  it("the demo source says its drop is simulated", () => {
    expect(signalProblem(frame("disconnected"), "mock")?.text).toContain("(จำลอง)");
  });

  it("a real device's drop is never called simulated", () => {
    for (const kind of ["websocket", "serial"] as const) {
      const text = signalProblem(frame("disconnected"), kind)?.text ?? "";
      expect(text).toContain("อุปกรณ์หลุด");
      expect(text).not.toContain("จำลอง");
    }
  });

  it("follows the active source when none is given (the app starts in demo mode)", () => {
    expect(signalProblem(frame("disconnected"))?.text).toContain("(จำลอง)");
  });

  it("other states are unchanged", () => {
    expect(signalProblem(frame("connecting"), "websocket")?.text).toBe("กำลังเชื่อมต่ออุปกรณ์… ยังไม่นับคะแนน");
    expect(signalProblem(frame("connected"), "websocket")?.text).toBe("สัญญาณไม่พร้อม · รอสักครู่ ยังไม่นับคะแนน");
    expect(signalProblem(new SignalProcessor().step({ nasalPercent: 20, speechDetected: false, t: 0 }, "connected", 0), "websocket")).toBeNull();
  });
});

describe("render-delay record (sample received → frame drawn; not end-to-end)", () => {
  it("reports p50 / p95 once there are 10 records, tagged with the source they came from", () => {
    resetRenderDelay();
    for (let i = 1; i <= 9; i++) recordRenderDelay(i, "mock");
    expect(renderDelayStats()).toBeNull();
    recordRenderDelay(10, "mock");
    expect(renderDelayStats()).toEqual({ p50: 6, p95: 10, n: 10, source: "mock" });
  });

  it("never mixes sources: data from another source starts a fresh record", () => {
    resetRenderDelay();
    for (let i = 0; i < 20; i++) recordRenderDelay(1, "mock");
    recordRenderDelay(40, "websocket");
    expect(renderDelayStats()).toBeNull();
    for (let i = 0; i < 9; i++) recordRenderDelay(40, "websocket");
    expect(renderDelayStats()).toMatchObject({ p50: 40, n: 10, source: "websocket" });
  });

  it("ignores impossible values", () => {
    resetRenderDelay();
    recordRenderDelay(-1, "mock");
    recordRenderDelay(Number.NaN, "mock");
    for (let i = 0; i < 9; i++) recordRenderDelay(5, "mock");
    expect(renderDelayStats()).toBeNull();
  });
});
