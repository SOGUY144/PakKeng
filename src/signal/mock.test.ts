import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordRenderDelay, renderDelayStats } from "./latency";
import { connectDevice, currentDevice, signalSource, switchToDemo } from "./mock";

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  constructor() {
    FakeSocket.all.push(this);
  }
  close() {
    this.onclose?.();
  }
}

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  switchToDemo();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("currentDevice — what a record should be stamped with", () => {
  it("demo mode: the simulated device", () => {
    expect(currentDevice()).toEqual({ kind: "mock", deviceId: "MOCK-0001", fw: "mock" });
  });

  it("a real device: unknown until its packets say who it is (v1 firmware never does)", () => {
    connectDevice("ws://192.168.4.1:81");
    expect(currentDevice()).toEqual({ kind: "websocket", deviceId: null, fw: null });
    const sock = FakeSocket.all[0];
    sock.onopen?.();
    sock.onmessage?.({ data: '{"nasalPercent":20,"speechDetected":true,"deviceId":"PK-1A2B3C","fw":"0.3.0","seq":1}' });
    expect(currentDevice()).toEqual({ kind: "websocket", deviceId: "PK-1A2B3C", fw: "0.3.0" });
    switchToDemo();
    expect(currentDevice().deviceId).toBe("MOCK-0001");
  });

  it("connectDevice passes options through (the no-data wait)", () => {
    connectDevice("ws://192.168.4.1:81", { noDataMs: 500 });
    FakeSocket.all[0].onopen?.();
    vi.advanceTimersByTime(500);
    expect(signalSource().connection()).toBe("disconnected");
  });

  it("switching source starts a fresh render-delay record", () => {
    for (let i = 0; i < 20; i++) recordRenderDelay(5, "mock");
    expect(renderDelayStats()).not.toBeNull();
    connectDevice("ws://192.168.4.1:81");
    expect(renderDelayStats()).toBeNull();
  });
});
