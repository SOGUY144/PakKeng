import { parseReading, seqGap } from "./protocol";
import { SampleRing } from "./sampleBuffer";
import type { AirflowUnit, ConnectionState, DeviceIdentity, SampleBatch, SignalSample, SignalSource } from "./types";

// The parser lives in protocol.ts (shared with other transports); kept importable from here for existing callers.
export { parseReading } from "./protocol";

/** Waits between reconnect tries after a drop: 1, 2, 4, then every 5 seconds. */
const RETRY_MS = [1000, 2000, 4000, 5000];
/** A try that has not opened by then is given up (an unreachable address can hang for a minute in the browser). */
const OPEN_TIMEOUT_MS = 4000;
/**
 * An open link with no message for this long is treated as lost (device hung, Wi-Fi gone without a close).
 * The firmware sends 40 messages a second even in silence, so 1.5 s is ~60 missing messages. The game's frame
 * already went "stale" (invalid) 300 ms after the last message — this only decides when to give up and reconnect.
 */
export const NO_DATA_MS = 1500;

export interface WebSocketSourceOptions {
  /** See NO_DATA_MS. */
  noDataMs?: number;
  /** Receipt clock for samples (tests). */
  now?: () => number;
}

/**
 * ESP32 ผ่าน WebSocket — ใช้ได้จากหน้า http (เช่น npm run dev ในวง Wi-Fi เดียวกับอุปกรณ์)
 * หน้า https บังคับให้ใช้ wss:// เท่านั้น · เฟิร์มแวร์: firmware/pakkeng_esp32
 * หลุดแล้วต่อใหม่เอง (รอ 1, 2, 4 แล้วทุก 5 วินาที) ระหว่างรอสถานะเป็น "disconnected" ให้ผู้ดูแลเห็นวิธีแก้
 * ต่ออยู่แต่ไม่มีข้อความเกิน 1.5 วินาที = หลุด (ปิดแล้วต่อใหม่) · เก็บทุกข้อความไว้ให้เกมนับครบ (SampleRing)
 */
export class WebSocketSignalSource implements SignalSource {
  readonly kind = "websocket" as const;
  private ws: WebSocket | null = null;
  private sample: SignalSample | null = null;
  private ring = new SampleRing();
  private conn: ConnectionState = "disconnected";
  private listeners = new Set<() => void>();
  /** start() was called and stop() was not: keep the link up. */
  private wanted = false;
  private retries = 0;
  /** `retries` when the current socket opened: a socket that opens but never sends does not reset the waits. */
  private retriesAtOpen = 0;
  private gotData = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private quietTimer: ReturnType<typeof setTimeout> | null = null;
  private deviceId: string | null = null;
  private fw: string | null = null;
  /** Airflow unit announced on this connection (a device may announce it once). */
  private airflowUnit: AirflowUnit | undefined;
  private lastSeq: number | null = null;
  private received = 0;
  private lost = 0;
  private noDataMs: number;
  private now: () => number;
  readonly url: string;

  constructor(url: string, opts: WebSocketSourceOptions = {}) {
    this.url = url;
    this.noDataMs = opts.noDataMs ?? NO_DATA_MS;
    this.now = opts.now ?? (() => performance.now());
  }

  latest(): SignalSample | null {
    return this.sample;
  }

  samplesSince(cursor: number): SampleBatch {
    return this.ring.since(cursor);
  }

  connection(): ConnectionState {
    return this.conn;
  }

  /** The last device identity seen on this link (kept across drops; a new device's packets replace it). */
  identity(): DeviceIdentity {
    return { deviceId: this.deviceId, fw: this.fw };
  }

  /** Messages read since start(), and how many the seq numbers say went missing on the way (lab check). */
  linkStats(): { received: number; lost: number } {
    return { received: this.received, lost: this.lost };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.retries = 0;
    this.setConn("connecting");
    this.open();
  }

  stop(): void {
    this.wanted = false;
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.clearQuietTimer();
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.setConn("disconnected");
  }

  private open(): void {
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      // Invalid URL or ws:// blocked on an https page: retrying cannot help.
      this.wanted = false;
      this.setConn("disconnected");
      return;
    }
    this.ws = ws;
    this.airflowUnit = undefined;
    this.lastSeq = null;
    this.gotData = false;
    let openTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      openTimer = null;
      if (this.ws === ws) ws.close();
    }, OPEN_TIMEOUT_MS);
    const clearOpenTimer = () => {
      if (openTimer !== null) clearTimeout(openTimer);
      openTimer = null;
    };
    // Events from a socket that has been replaced or stopped never touch the state.
    ws.onopen = () => {
      clearOpenTimer();
      if (this.ws !== ws) return;
      this.retriesAtOpen = this.retries;
      this.retries = 0;
      this.setConn("connected");
      this.armQuietTimer(ws);
    };
    ws.onclose = () => {
      clearOpenTimer();
      if (this.ws !== ws) return;
      this.ws = null;
      this.clearQuietTimer();
      this.setConn("disconnected");
      this.scheduleRetry();
    };
    ws.onerror = () => ws.close();
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      const reading = typeof ev.data === "string" ? parseReading(ev.data) : null;
      if (!reading) return;
      if (reading.airflowUnit) this.airflowUnit = reading.airflowUnit;
      else if (reading.airflow !== undefined && this.airflowUnit) reading.airflowUnit = this.airflowUnit;
      if (reading.deviceId) this.deviceId = reading.deviceId;
      if (reading.fw) this.fw = reading.fw;
      if (reading.seq !== undefined) {
        if (this.lastSeq !== null) this.lost += seqGap(this.lastSeq, reading.seq);
        this.lastSeq = reading.seq;
      }
      this.received += 1;
      this.gotData = true;
      const s: SignalSample = { ...reading, t: this.now() };
      this.sample = s;
      this.ring.push(s);
      if (this.conn === "connected") this.armQuietTimer(ws);
    };
  }

  /** (Re)start the no-data watch for the open socket. */
  private armQuietTimer(ws: WebSocket): void {
    this.clearQuietTimer();
    this.quietTimer = setTimeout(() => {
      this.quietTimer = null;
      if (this.ws !== ws) return;
      // Give the socket up now: a hung link can take a minute to finish closing, and its late close is ignored.
      this.ws = null;
      if (!this.gotData) this.retries = this.retriesAtOpen; // never worked: keep the waits growing
      this.setConn("disconnected");
      this.scheduleRetry();
      ws.close();
    }, this.noDataMs);
  }

  private clearQuietTimer(): void {
    if (this.quietTimer !== null) clearTimeout(this.quietTimer);
    this.quietTimer = null;
  }

  private scheduleRetry(): void {
    if (!this.wanted || this.retryTimer !== null) return;
    const wait = RETRY_MS[Math.min(this.retries, RETRY_MS.length - 1)];
    this.retries++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.wanted && !this.ws) this.open();
    }, wait);
  }

  private setConn(c: ConnectionState): void {
    // Packets from before a drop are never read after it: start every link state with no sample.
    if (c !== "connected") {
      this.sample = null;
      this.ring.clear();
    }
    this.conn = c;
    for (const l of this.listeners) l();
  }
}
