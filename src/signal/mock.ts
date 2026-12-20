import { useSyncExternalStore } from "react";
import { resetRenderDelay } from "./latency";
import { MockSignalSource, type MockParams } from "./MockSignalSource";
import type { ConnectionState, DeviceIdentity, SignalSource } from "./types";
import { WebSocketSignalSource, type WebSocketSourceOptions } from "./WebSocketSignalSource";

/**
 * แหล่งสัญญาณของทั้งแอป: ค่าเริ่มต้นคือโหมดสาธิต (สัญญาณจำลอง)
 * เกมอ่านผ่าน signalSource() เท่านั้น จึงสลับไปใช้ ESP32 ได้โดยไม่แก้ตรรกะเกม
 */
export const mockSource = new MockSignalSource();

if (typeof window !== "undefined") mockSource.start();

let active: SignalSource = mockSource;
const sourceListeners = new Set<() => void>();

export function signalSource(): SignalSource {
  return active;
}

function setActive(next: SignalSource): void {
  if (next === active) return;
  if (active !== mockSource) active.stop();
  active = next;
  if (next !== mockSource) next.start();
  resetRenderDelay(); // demo and device delay numbers never mix
  for (const l of sourceListeners) l();
}

// Dev hot reload replaces this module: close the old device link, or it keeps reconnecting and holds one of the
// board's few WebSocket slots.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    if (active !== mockSource) active.stop();
  });
}

/** Where data comes from right now, as saved with each round: the labelled simulated demo, or a real device. */
export function signalKind(): "demo" | "device" {
  return signalSource().kind === "mock" ? "demo" : "device";
}

export interface CurrentDevice extends DeviceIdentity {
  kind: SignalSource["kind"];
}

/**
 * Who the data comes from right now, for stamping records: the source kind, plus the device id and firmware version
 * as the device's own packets last announced them (null = not known yet; v1 firmware never sends them).
 * Demo mode reports the simulated device MOCK-0001 / "mock".
 */
export function currentDevice(): CurrentDevice {
  const src = signalSource();
  const id = src.identity?.() ?? { deviceId: null, fw: null };
  return { kind: src.kind, deviceId: id.deviceId, fw: id.fw };
}

/** Switch to a real device over WebSocket (e.g. ws://192.168.4.1:81). */
export function connectDevice(url: string, opts?: WebSocketSourceOptions): void {
  setActive(new WebSocketSignalSource(url, opts));
}

/** Back to the labelled demo mode. */
export function switchToDemo(): void {
  setActive(mockSource);
}

function subscribeSource(cb: () => void): () => void {
  sourceListeners.add(cb);
  return () => {
    sourceListeners.delete(cb);
  };
}

/** The active source; components re-render when it is switched. */
export function useSignalSource(): SignalSource {
  return useSyncExternalStore(subscribeSource, signalSource, signalSource);
}

export function useMockParams(): MockParams {
  return useSyncExternalStore(
    (cb) => mockSource.subscribe(cb),
    () => mockSource.getParams(),
  );
}

/** Connection state of the active source (follows source switches). */
export function useConnection(): ConnectionState {
  const src = useSignalSource();
  return useSyncExternalStore(
    (cb) => src.subscribe(cb),
    () => src.connection(),
  );
}
