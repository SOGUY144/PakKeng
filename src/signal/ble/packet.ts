/**
 * PakKeng BLE protocol v1 — the bytes the ESP32 sends over Bluetooth Low Energy and how the app reads them.
 * Spec for the hardware side: docs/BLE_PROTOCOL.md (keep the two in step; the tests in packet.test.ts pin the layout).
 *
 * Pure functions only: no Bluetooth, no timers, no DOM — so they run the same in tests, the app and a future mock device.
 */

/** Custom 128-bit UUIDs (lowercase: the Capacitor BLE plugin only accepts that form). */
export const BLE_SERVICE_UUID = "0c9d1000-7fe5-4802-b78c-f2e920a53bf8";
/** Notify: one 20-byte data packet per measurement window (40 Hz target, 20 Hz minimum). */
export const BLE_DATA_CHAR_UUID = "0c9d1001-7fe5-4802-b78c-f2e920a53bf8";
/** Read: 16-byte device info (ID, firmware, capabilities). */
export const BLE_INFO_CHAR_UUID = "0c9d1002-7fe5-4802-b78c-f2e920a53bf8";
/** Write (with response): one command per write. */
export const BLE_COMMAND_CHAR_UUID = "0c9d1003-7fe5-4802-b78c-f2e920a53bf8";

export const PACKET_VERSION = 1;
/** v1 data packet size: fits the default ATT payload (MTU 23 − 3 = 20 bytes), so no MTU request is needed. */
export const DATA_PACKET_BYTES = 20;
export const INFO_VERSION = 1;
export const INFO_BYTES = 16;
/** i16 code for −∞ dBFS (a channel that delivered only zero samples = mic missing). */
export const DB_MINUS_INFINITY_CODE = -32768;

/** dB values outside this range (other than −∞) mean the packet is garbled. */
const DB_MIN = -200;
const DB_MAX = 10;
/** RMS is normalised to full scale 1.0; anything above 2 means the firmware sent raw counts or garbage. */
const RMS_MAX = 2;

const FLAG_SPEECH = 0x01;
const FLAG_CLIP = 0x02;
const FLAG_HANGOVER = 0x04;
const FLAG_AIRFLOW = 0x08;
const FLAG_RMS = 0x10;

/** One data packet exactly as it travels (wire level). */
export interface BlePacket {
  version: number;
  /** uint32, +1 per window since boot, wraps to 0 after 0xFFFFFFFF. */
  seq: number;
  /** uint32 milliseconds since the device booted (wraps after ~49.7 days). */
  deviceMs: number;
  /** Device says speech is present (includes the hangover tail, same meaning as WebSocket speechDetected). */
  speech: boolean;
  /** A sample reached full scale in this window. */
  clip: boolean;
  /** `speech` is set only because of the hangover tail after speech ended (not voiced sound itself). */
  hangover: boolean;
  /** Linear RMS of the 350–650 Hz band, full scale 1.0. Undefined when the device marks RMS as not present. */
  nasalRms?: number;
  oralRms?: number;
  /** Wide-band dBFS, 0.01 dB resolution; −Infinity = dead channel. */
  nasalDb: number;
  oralDb: number;
  /** Raw u16 airflow code (unit from the info characteristic). Undefined when no airflow value was sent — never 0 for "missing". */
  airflow?: number;
}

export type PacketError = "length" | "version" | "range";
export type DecodeResult = { ok: true; packet: BlePacket } | { ok: false; error: PacketError };

export type AirflowUnit = "raw" | "ml/s";

/** Read characteristic: who the device is and what it can do. */
export interface BleDeviceInfo {
  infoVersion: number;
  /** Data packet version the firmware sends (the app speaks 1). */
  packetVersion: number;
  /** "PK-1A2B3C": the same text as the advertised name and the QR sticker. */
  deviceId: string;
  /** "major.minor.patch" */
  fw: string;
  /** Microphone sample rate (e.g. 16000). */
  micSampleRateHz: number;
  /** Data packets per second currently sent (e.g. 40). */
  frameRateHz: number;
  /** null = no airflow sensor fitted. */
  airflowUnit: AirflowUnit | null;
  /** Learned noise floor of the band level, dBFS; null = not learned yet. */
  noiseFloorDb: number | null;
}

/**
 * The canonical logical reading (protocol v2 fields shared by every signal source).
 * Declared here, not in src/signal/types.ts, so this folder does not depend on parallel edits to that file.
 */
export interface BleReading {
  nasalPercent: number;
  speechDetected: boolean;
  nasalDb: number;
  oralDb: number;
  clip: boolean;
  nasalRms?: number;
  oralRms?: number;
  /** Nasal airflow ≥ 0 in `airflowUnit`; absent when the device sent none. */
  airflow?: number;
  airflowUnit?: AirflowUnit;
  seq: number;
  deviceId: string;
  fw: string;
  deviceMs: number;
}

export type BleCommand =
  | { op: "relearn-noise-floor"; durationMs?: number }
  | { op: "start-stream" }
  | { op: "stop-stream" }
  | { op: "set-rate"; hz: number };

export const COMMAND_OPCODES = { "relearn-noise-floor": 0x01, "start-stream": 0x02, "stop-stream": 0x03, "set-rate": 0x04 } as const;
export const RATE_MIN_HZ = 20;
export const RATE_MAX_HZ = 50;
const RELEARN_DEFAULT_MS = 3000;
const RELEARN_MIN_MS = 500;
const RELEARN_MAX_MS = 10000;

// ---------------------------------------------------------------------------------------------
// IEEE 754 binary16 ("half float") — the RMS encoding. 11 significant bits = relative step ≤ 0.1 %
// (rounding error ≤ 0.05 %) over the whole range 6e-8 … 65504, so quiet and loud windows keep the same precision.
// Written by hand because DataView.getFloat16 is too new for the Android WebViews this app targets.

/** float16 bits → number (exact). */
export function float16BitsToNumber(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
  const exp = (bits >> 10) & 0x1f;
  const frac = bits & 0x3ff;
  if (exp === 0) return sign * frac * 2 ** -24;
  if (exp === 0x1f) return frac ? Number.NaN : sign * Infinity;
  return sign * (1 + frac / 1024) * 2 ** (exp - 15);
}

function roundHalfEven(v: number): number {
  const f = Math.floor(v);
  const d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/** number → float16 bits, round-half-to-even (same result as DataView.setFloat16). */
export function numberToFloat16Bits(value: number): number {
  if (Number.isNaN(value)) return 0x7e00;
  const sign = value < 0 || Object.is(value, -0) ? 0x8000 : 0;
  const x = Math.abs(value);
  if (x === Infinity) return sign | 0x7c00;
  if (x === 0) return sign;
  let e = Math.floor(Math.log2(x));
  if (2 ** e > x) e--;
  else if (2 ** (e + 1) <= x) e++;
  if (e < -14) {
    // Subnormal: multiples of 2^-24. A result of 1024 is exactly the smallest normal number (0x0400).
    return sign | roundHalfEven(x / 2 ** -24);
  }
  let m = roundHalfEven((x / 2 ** e - 1) * 1024);
  if (m === 1024) {
    m = 0;
    e++;
  }
  if (e > 15) return sign | 0x7c00;
  return sign | ((e + 15) << 10) | m;
}

// ---------------------------------------------------------------------------------------------

function asView(data: DataView | Uint8Array | ArrayBuffer): DataView {
  if (data instanceof DataView) return data;
  if (data instanceof ArrayBuffer) return new DataView(data);
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

function dbToCode(db: number): number {
  if (db === -Infinity || Number.isNaN(db)) return DB_MINUS_INFINITY_CODE;
  return Math.round(Math.min(DB_MAX, Math.max(DB_MIN, db)) * 100);
}

/** null = out of range (garbled). */
function codeToDb(code: number): number | null {
  if (code === DB_MINUS_INFINITY_CODE) return -Infinity;
  const db = code / 100;
  return db >= DB_MIN && db <= DB_MAX ? db : null;
}

/** null = negative, NaN, infinite or above RMS_MAX. */
function codeToRms(code: number): number | null {
  if (code & 0x8000) return null;
  const v = float16BitsToNumber(code);
  return Number.isFinite(v) && v <= RMS_MAX ? v : null;
}

/** Decodes one notification. Never throws: anything that is not a valid v1 packet is an error result. */
export function decodePacket(data: DataView | Uint8Array | ArrayBuffer): DecodeResult {
  const v = asView(data);
  if (v.byteLength !== DATA_PACKET_BYTES) return { ok: false, error: "length" };
  const version = v.getUint8(0);
  if (version !== PACKET_VERSION) return { ok: false, error: "version" };
  const flags = v.getUint8(1);
  const nasalDb = codeToDb(v.getInt16(14, true));
  const oralDb = codeToDb(v.getInt16(16, true));
  if (nasalDb === null || oralDb === null) return { ok: false, error: "range" };
  const packet: BlePacket = {
    version,
    seq: v.getUint32(2, true),
    deviceMs: v.getUint32(6, true),
    speech: (flags & FLAG_SPEECH) !== 0,
    clip: (flags & FLAG_CLIP) !== 0,
    hangover: (flags & FLAG_HANGOVER) !== 0,
    nasalDb,
    oralDb,
  };
  if (flags & FLAG_RMS) {
    const n = codeToRms(v.getUint16(10, true));
    const o = codeToRms(v.getUint16(12, true));
    if (n === null || o === null) return { ok: false, error: "range" };
    packet.nasalRms = n;
    packet.oralRms = o;
  }
  if (flags & FLAG_AIRFLOW) packet.airflow = v.getUint16(18, true);
  return { ok: true, packet };
}

/** Encodes a packet (used by tests and as the reference for firmware). Out-of-range dB is clamped, never wrapped. */
export function encodePacket(p: Omit<BlePacket, "version"> & { version?: number }): Uint8Array {
  const out = new Uint8Array(DATA_PACKET_BYTES);
  const v = new DataView(out.buffer);
  const hasRms = p.nasalRms !== undefined && p.oralRms !== undefined;
  const hasAir = p.airflow !== undefined;
  let flags = 0;
  if (p.speech) flags |= FLAG_SPEECH;
  if (p.clip) flags |= FLAG_CLIP;
  if (p.hangover) flags |= FLAG_HANGOVER;
  if (hasAir) flags |= FLAG_AIRFLOW;
  if (hasRms) flags |= FLAG_RMS;
  v.setUint8(0, p.version ?? PACKET_VERSION);
  v.setUint8(1, flags);
  v.setUint32(2, p.seq >>> 0, true);
  v.setUint32(6, p.deviceMs >>> 0, true);
  if (hasRms) {
    v.setUint16(10, numberToFloat16Bits(Math.max(0, p.nasalRms ?? 0)), true);
    v.setUint16(12, numberToFloat16Bits(Math.max(0, p.oralRms ?? 0)), true);
  }
  v.setInt16(14, dbToCode(p.nasalDb), true);
  v.setInt16(16, dbToCode(p.oralDb), true);
  if (hasAir) v.setUint16(18, Math.min(0xffff, Math.max(0, Math.round(p.airflow ?? 0))), true);
  return out;
}

/**
 * Packet + device info → the canonical reading. null when the window carries no RMS (a heartbeat):
 * nasalance cannot be computed, and a made-up number must never reach the game.
 * nasalPercent = 100·A_n/(A_n + A_o) with A = band RMS — the same formula as firmware/pakkeng_esp32/nasal_dsp.h
 * (both channels silent = 0, also like the firmware; the −∞ dB then marks the frame unusable downstream).
 */
export function toReading(p: BlePacket, info: BleDeviceInfo): BleReading | null {
  if (p.nasalRms === undefined || p.oralRms === undefined) return null;
  const sum = p.nasalRms + p.oralRms;
  const reading: BleReading = {
    nasalPercent: sum > 0 ? (100 * p.nasalRms) / sum : 0,
    speechDetected: p.speech,
    nasalDb: p.nasalDb,
    oralDb: p.oralDb,
    clip: p.clip,
    nasalRms: p.nasalRms,
    oralRms: p.oralRms,
    seq: p.seq,
    deviceId: info.deviceId,
    fw: info.fw,
    deviceMs: p.deviceMs,
  };
  if (p.airflow !== undefined) {
    const unit: AirflowUnit = info.airflowUnit ?? "raw";
    reading.airflow = unit === "ml/s" ? p.airflow / 10 : p.airflow;
    reading.airflowUnit = unit;
  }
  return reading;
}

/**
 * Follows seq across one connection: counts packets lost in gaps (wrap-aware) and drops duplicates/older packets.
 * A difference of more than 2^31 forward is read as "older" (serial-number arithmetic, RFC 1982).
 */
export class SeqTracker {
  private last: number | null = null;
  received = 0;
  lost = 0;
  /** Duplicates and out-of-order packets that were dropped. */
  stale = 0;

  accept(seq: number): { fresh: boolean; missing: number } {
    const s = seq >>> 0;
    if (this.last === null) {
      this.last = s;
      this.received++;
      return { fresh: true, missing: 0 };
    }
    const diff = (s - this.last) >>> 0;
    if (diff === 0 || diff > 0x80000000) {
      this.stale++;
      return { fresh: false, missing: 0 };
    }
    this.last = s;
    this.received++;
    this.lost += diff - 1;
    return { fresh: true, missing: diff - 1 };
  }

  /** Forget the last seq (call on every new connection). Counters are kept. */
  reset(): void {
    this.last = null;
  }
}

// ---------------------------------------------------------------------------------------------
// Info characteristic (read), 16 bytes little-endian — see docs/BLE_PROTOCOL.md

const AIRFLOW_UNIT_CODES: Record<number, AirflowUnit | null> = { 0: null, 1: "raw", 2: "ml/s" };

const DEVICE_ID_RE = /^PK-([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/;
const FW_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function hex2(n: number): string {
  return n.toString(16).toUpperCase().padStart(2, "0");
}

export function decodeInfo(data: DataView | Uint8Array | ArrayBuffer): BleDeviceInfo | null {
  const v = asView(data);
  if (v.byteLength < INFO_BYTES) return null;
  const infoVersion = v.getUint8(0);
  if (infoVersion !== INFO_VERSION) return null;
  const unitCode = v.getUint8(11);
  if (!(unitCode in AIRFLOW_UNIT_CODES)) return null;
  const floor = v.getInt16(12, true);
  return {
    infoVersion,
    packetVersion: v.getUint8(1),
    deviceId: `PK-${hex2(v.getUint8(2))}${hex2(v.getUint8(3))}${hex2(v.getUint8(4))}`,
    fw: `${v.getUint8(5)}.${v.getUint8(6)}.${v.getUint8(7)}`,
    micSampleRateHz: v.getUint16(8, true),
    frameRateHz: v.getUint8(10),
    airflowUnit: AIRFLOW_UNIT_CODES[unitCode],
    noiseFloorDb: floor === DB_MINUS_INFINITY_CODE ? null : floor / 100,
  };
}

/** Reference encoder (tests, mock device, firmware cross-check). Throws RangeError on a malformed ID or version. */
export function encodeInfo(info: BleDeviceInfo): Uint8Array {
  const id = DEVICE_ID_RE.exec(info.deviceId);
  const fw = FW_RE.exec(info.fw);
  if (!id) throw new RangeError(`device ID must look like PK-1A2B3C: ${info.deviceId}`);
  if (!fw || fw.slice(1).some((x) => Number(x) > 255)) throw new RangeError(`fw must be major.minor.patch (0–255 each): ${info.fw}`);
  const out = new Uint8Array(INFO_BYTES);
  const v = new DataView(out.buffer);
  v.setUint8(0, info.infoVersion);
  v.setUint8(1, info.packetVersion);
  for (let i = 0; i < 3; i++) v.setUint8(2 + i, parseInt(id[1 + i], 16));
  for (let i = 0; i < 3; i++) v.setUint8(5 + i, Number(fw[1 + i]));
  v.setUint16(8, info.micSampleRateHz, true);
  v.setUint8(10, info.frameRateHz);
  v.setUint8(11, info.airflowUnit === "raw" ? 1 : info.airflowUnit === "ml/s" ? 2 : 0);
  v.setInt16(12, info.noiseFloorDb === null ? DB_MINUS_INFINITY_CODE : dbToCode(info.noiseFloorDb), true);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Commands (write characteristic): opcode byte + little-endian arguments.

export function encodeCommand(cmd: BleCommand): Uint8Array {
  const op = COMMAND_OPCODES[cmd.op];
  switch (cmd.op) {
    case "relearn-noise-floor": {
      const ms = cmd.durationMs ?? RELEARN_DEFAULT_MS;
      if (!Number.isInteger(ms) || ms < RELEARN_MIN_MS || ms > RELEARN_MAX_MS) {
        throw new RangeError(`relearn duration must be ${RELEARN_MIN_MS}–${RELEARN_MAX_MS} ms: ${ms}`);
      }
      return new Uint8Array([op, ms & 0xff, ms >> 8]);
    }
    case "set-rate":
      if (!Number.isInteger(cmd.hz) || cmd.hz < RATE_MIN_HZ || cmd.hz > RATE_MAX_HZ) {
        throw new RangeError(`rate must be an integer ${RATE_MIN_HZ}–${RATE_MAX_HZ} Hz: ${cmd.hz}`);
      }
      return new Uint8Array([op, cmd.hz]);
    case "start-stream":
    case "stop-stream":
      return new Uint8Array([op]);
  }
}
