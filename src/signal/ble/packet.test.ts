import { describe, expect, it } from "vitest";
import {
  BLE_COMMAND_CHAR_UUID,
  BLE_DATA_CHAR_UUID,
  BLE_INFO_CHAR_UUID,
  BLE_SERVICE_UUID,
  DATA_PACKET_BYTES,
  DB_MINUS_INFINITY_CODE,
  decodeInfo,
  decodePacket,
  encodeCommand,
  encodeInfo,
  encodePacket,
  float16BitsToNumber,
  INFO_BYTES,
  numberToFloat16Bits,
  SeqTracker,
  toReading,
  type BleDeviceInfo,
  type BlePacket,
} from "./packet";

const PACKET: BlePacket = {
  version: 1,
  seq: 123456,
  deviceMs: 987654,
  speech: true,
  clip: false,
  hangover: false,
  nasalRms: 0.0125,
  oralRms: 0.05,
  nasalDb: -30.21,
  oralDb: -22,
  airflow: 512,
};

const INFO: BleDeviceInfo = {
  infoVersion: 1,
  packetVersion: 1,
  deviceId: "PK-1A2B3C",
  fw: "0.4.2",
  micSampleRateHz: 16000,
  frameRateHz: 40,
  airflowUnit: "raw",
  noiseFloorDb: -68.5,
};

/** Builds a DataView over a copy, the way a BLE stack hands notifications to JavaScript. */
function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.slice().buffer);
}

function decoded(bytes: Uint8Array): BlePacket {
  const r = decodePacket(view(bytes));
  if (!r.ok) throw new Error(`expected a packet, got ${r.error}`);
  return r.packet;
}

describe("UUIDs", () => {
  it("are distinct lowercase 128-bit UUIDs (the BLE plugin rejects anything else)", () => {
    const all = [BLE_SERVICE_UUID, BLE_DATA_CHAR_UUID, BLE_INFO_CHAR_UUID, BLE_COMMAND_CHAR_UUID];
    for (const u of all) expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(new Set(all).size).toBe(4);
  });
});

describe("float16 (the RMS encoding)", () => {
  // Node 24+ has DataView.setFloat16/getFloat16 — used here only as the reference implementation.
  type F16View = DataView & { getFloat16(o: number, le?: boolean): number; setFloat16(o: number, v: number, le?: boolean): void };
  const ref = new DataView(new ArrayBuffer(2)) as F16View;

  it("decodes every one of the 65 536 codes exactly like the reference", () => {
    for (let code = 0; code <= 0xffff; code++) {
      ref.setUint16(0, code, true);
      const want = ref.getFloat16(0, true);
      const got = float16BitsToNumber(code);
      if (Number.isNaN(want)) expect(Number.isNaN(got)).toBe(true);
      else expect(Object.is(got, want)).toBe(true);
    }
  });

  it("encodes with round-half-to-even exactly like the reference", () => {
    const values = [0, 1, 0.5, 0.0125, 0.05, 1e-3, 1e-5, 5.96e-8, 2.98e-8, 2.99e-8, 6.1e-5, 65504, 65519, 65520, 1e9];
    // plus every midpoint between neighbouring codes in the useful range, and a deterministic sweep
    for (let code = 0; code < 0x3c00; code += 97) {
      values.push((float16BitsToNumber(code) + float16BitsToNumber(code + 1)) / 2);
    }
    let x = 1e-9;
    while (x < 2) {
      values.push(x);
      x *= 1.0137;
    }
    for (const v of values) {
      ref.setFloat16(0, v, true);
      expect(numberToFloat16Bits(v), `value ${v}`).toBe(ref.getUint16(0, true));
    }
  });

  it("keeps the relative error of a speech-level RMS under 0.05 %", () => {
    for (const rms of [1.8e-4, 5.6e-3, 0.0125, 0.3, 0.707]) {
      const back = float16BitsToNumber(numberToFloat16Bits(rms));
      expect(Math.abs(back - rms) / rms).toBeLessThan(0.0005);
    }
  });
});

describe("data packet: encode → decode", () => {
  it("is exactly 20 bytes, so it fits the default ATT payload (MTU 23) with no MTU request", () => {
    expect(DATA_PACKET_BYTES).toBe(20);
    expect(encodePacket(PACKET).byteLength).toBe(20);
  });

  it("round-trips every field (RMS within float16 precision, dB to 0.01)", () => {
    const p = decoded(encodePacket(PACKET));
    expect(p.version).toBe(1);
    expect(p.seq).toBe(123456);
    expect(p.deviceMs).toBe(987654);
    expect(p.speech).toBe(true);
    expect(p.clip).toBe(false);
    expect(p.hangover).toBe(false);
    expect(p.nasalRms).toBeCloseTo(0.0125, 5);
    expect(p.oralRms).toBeCloseTo(0.05, 4);
    expect(p.nasalDb).toBe(-30.21);
    expect(p.oralDb).toBe(-22);
    expect(p.airflow).toBe(512);
  });

  it("writes the documented byte layout (little-endian)", () => {
    const b = encodePacket({ ...PACKET, seq: 0x04030201, deviceMs: 0x0d0c0b0a, nasalRms: 1, oralRms: 0.5, nasalDb: -0.01, oralDb: -Infinity, airflow: 0xbeef, clip: true, hangover: true });
    expect(b[0]).toBe(1); // version
    expect(b[1]).toBe(0b0001_1111); // speech | clip | hangover | airflow | rms
    expect([...b.slice(2, 6)]).toEqual([0x01, 0x02, 0x03, 0x04]); // seq
    expect([...b.slice(6, 10)]).toEqual([0x0a, 0x0b, 0x0c, 0x0d]); // deviceMs
    expect([...b.slice(10, 12)]).toEqual([0x00, 0x3c]); // 1.0 as float16 = 0x3C00
    expect([...b.slice(12, 14)]).toEqual([0x00, 0x38]); // 0.5 = 0x3800
    expect([...b.slice(14, 16)]).toEqual([0xff, 0xff]); // -0.01 dB × 100 = -1
    expect([...b.slice(16, 18)]).toEqual([0x00, 0x80]); // -∞ code 0x8000
    expect([...b.slice(18, 20)]).toEqual([0xef, 0xbe]); // airflow
  });

  it("reads each flag bit on its own", () => {
    const bits: [keyof BlePacket, number][] = [
      ["speech", 0x01],
      ["clip", 0x02],
      ["hangover", 0x04],
    ];
    for (const [field, bit] of bits) {
      const b = encodePacket(PACKET);
      b[1] = bit | 0x10; // plus rms-present
      const p = decoded(b);
      expect(p[field]).toBe(true);
      for (const [other] of bits) if (other !== field) expect(p[other]).toBe(false);
    }
  });

  it("decodes from a DataView that is a window into a larger buffer", () => {
    const big = new Uint8Array(40);
    big.set(encodePacket(PACKET), 7);
    const r = decodePacket(new DataView(big.buffer, 7, 20));
    expect(r.ok && r.packet.seq).toBe(123456);
  });

  it("also accepts a Uint8Array", () => {
    const r = decodePacket(encodePacket(PACKET));
    expect(r.ok && r.packet.deviceMs).toBe(987654);
  });
});

describe("data packet: what the decoder refuses", () => {
  it("refuses an unknown version", () => {
    const b = encodePacket(PACKET);
    for (const v of [0, 2, 255]) {
      b[0] = v;
      expect(decodePacket(view(b))).toEqual({ ok: false, error: "version" });
    }
  });

  it("refuses short and long packets (a 20-byte packet cut by a small MTU, or two glued together)", () => {
    const b = encodePacket(PACKET);
    for (const n of [0, 1, 2, 10, 19]) expect(decodePacket(view(b.slice(0, n)))).toEqual({ ok: false, error: "length" });
    const long = new Uint8Array(21);
    long.set(b);
    expect(decodePacket(view(long))).toEqual({ ok: false, error: "length" });
  });

  it("refuses RMS that is negative, NaN or infinite (garbled or not normalised to full scale 1.0)", () => {
    for (const code of [0x8001, 0xbc00, 0x7e00, 0x7c00]) {
      const b = encodePacket(PACKET);
      b[10] = code & 0xff;
      b[11] = code >> 8;
      expect(decodePacket(view(b))).toEqual({ ok: false, error: "range" });
    }
    // 47 000 = raw 24-bit counts sent by mistake instead of a 0–1 value
    const raw = encodePacket(PACKET);
    new DataView(raw.buffer).setUint16(12, numberToFloat16Bits(47000), true);
    expect(decodePacket(view(raw))).toEqual({ ok: false, error: "range" });
  });

  it("refuses dB outside −200 … +10 dBFS (other than the −∞ code)", () => {
    for (const code of [1001, 32767, -20001, -32767]) {
      const b = encodePacket(PACKET);
      new DataView(b.buffer).setInt16(14, code, true);
      expect(decodePacket(view(b))).toEqual({ ok: false, error: "range" });
    }
  });

  it("never throws on random bytes", () => {
    let s = 12345;
    const rnd = () => (s = (s * 1103515245 + 12345) >>> 0) & 0xff;
    for (let i = 0; i < 2000; i++) {
      const b = new Uint8Array(i % 25);
      for (let j = 0; j < b.length; j++) b[j] = rnd();
      expect(() => decodePacket(view(b))).not.toThrow();
    }
  });
});

describe("data packet: −∞ dB and missing values", () => {
  it("a dead (all-zero) channel's dB travels as the code 0x8000 and comes back as −Infinity", () => {
    expect(DB_MINUS_INFINITY_CODE).toBe(-32768);
    const p = decoded(encodePacket({ ...PACKET, oralDb: -Infinity }));
    expect(p.oralDb).toBe(-Infinity);
    expect(p.nasalDb).toBe(-30.21);
  });

  it("clamps dB that cannot be represented instead of wrapping", () => {
    expect(decoded(encodePacket({ ...PACKET, nasalDb: -500 })).nasalDb).toBe(-200);
    expect(decoded(encodePacket({ ...PACKET, nasalDb: 40 })).nasalDb).toBe(10);
  });

  it("no airflow sensor: airflow is undefined, never 0", () => {
    const { airflow: _drop, ...noAir } = PACKET;
    const b = encodePacket(noAir);
    expect(b[1] & 0x08).toBe(0);
    const p = decoded(b);
    expect(p.airflow).toBeUndefined();
    expect("airflow" in p).toBe(false);
  });

  it("airflow present and really 0 stays 0", () => {
    expect(decoded(encodePacket({ ...PACKET, airflow: 0 })).airflow).toBe(0);
  });

  it("ignores the airflow bytes when the flag is clear, whatever they hold", () => {
    const b = encodePacket(PACKET);
    b[1] &= ~0x08;
    expect(decoded(b).airflow).toBeUndefined();
  });

  it("rms-present clear: no RMS values (undefined), and those bytes are not checked", () => {
    const { nasalRms: _n, oralRms: _o, ...noRms } = PACKET;
    const b = encodePacket(noRms);
    expect(b[1] & 0x10).toBe(0);
    b[10] = 0xff; // garbage where RMS would be: ignored because the flag says "not present"
    const p = decoded(b);
    expect(p.nasalRms).toBeUndefined();
    expect(p.oralRms).toBeUndefined();
  });

  it("ignores the three reserved flag bits", () => {
    const b = encodePacket(PACKET);
    b[1] |= 0xe0;
    expect(decoded(b).seq).toBe(123456);
  });
});

describe("toReading — the canonical fields the app uses", () => {
  it("fills every canonical field", () => {
    const r = toReading(decoded(encodePacket(PACKET)), INFO);
    expect(r).not.toBeNull();
    expect(r?.nasalPercent).toBeCloseTo(20, 2); // 100 × 0.0125 / (0.0125 + 0.05)
    expect(r).toMatchObject({
      speechDetected: true,
      nasalDb: -30.21,
      oralDb: -22,
      clip: false,
      airflow: 512,
      airflowUnit: "raw",
      seq: 123456,
      deviceId: "PK-1A2B3C",
      fw: "0.4.2",
      deviceMs: 987654,
    });
    expect(r?.nasalRms).toBeCloseTo(0.0125, 5);
    expect(r?.oralRms).toBeCloseTo(0.05, 4);
  });

  it("nasalPercent follows the firmware formula 100·A_n/(A_n+A_o), and both silent = 0 like the firmware", () => {
    const pct = (n: number, o: number) => toReading(decoded(encodePacket({ ...PACKET, nasalRms: n, oralRms: o })), INFO)?.nasalPercent;
    expect(pct(0.01, 0.01)).toBe(50);
    expect(pct(0.03, 0.01)).toBeCloseTo(75, 1);
    expect(pct(0, 0.02)).toBe(0);
    expect(pct(0.02, 0)).toBe(100);
    expect(pct(0, 0)).toBe(0);
  });

  it("airflow in ml/s is sent as tenths", () => {
    const r = toReading(decoded(encodePacket({ ...PACKET, airflow: 1234 })), { ...INFO, airflowUnit: "ml/s" });
    expect(r?.airflow).toBeCloseTo(123.4, 6);
    expect(r?.airflowUnit).toBe("ml/s");
  });

  it("no airflow in the packet: neither airflow nor its unit appear", () => {
    const { airflow: _drop, ...noAir } = PACKET;
    const r = toReading(decoded(encodePacket(noAir)), INFO);
    expect(r && "airflow" in r).toBe(false);
    expect(r && "airflowUnit" in r).toBe(false);
  });

  it("airflow flagged but the device said it has no sensor: the number is passed on as raw", () => {
    const r = toReading(decoded(encodePacket(PACKET)), { ...INFO, airflowUnit: null });
    expect(r?.airflow).toBe(512);
    expect(r?.airflowUnit).toBe("raw");
  });

  it("without RMS there is no nasalance to report: null (the window is a heartbeat only)", () => {
    const { nasalRms: _n, oralRms: _o, ...noRms } = PACKET;
    expect(toReading(decoded(encodePacket(noRms)), INFO)).toBeNull();
  });
});

describe("SeqTracker — gaps and wrap-around", () => {
  it("counts missing packets from a jump in seq", () => {
    const t = new SeqTracker();
    expect(t.accept(10)).toEqual({ fresh: true, missing: 0 });
    expect(t.accept(11)).toEqual({ fresh: true, missing: 0 });
    expect(t.accept(15)).toEqual({ fresh: true, missing: 3 });
    expect(t.lost).toBe(3);
    expect(t.received).toBe(3);
  });

  it("wraps from 0xFFFFFFFF to 0 without a gap", () => {
    const t = new SeqTracker();
    t.accept(0xfffffffe);
    expect(t.accept(0xffffffff)).toEqual({ fresh: true, missing: 0 });
    expect(t.accept(0)).toEqual({ fresh: true, missing: 0 });
    expect(t.accept(1)).toEqual({ fresh: true, missing: 0 });
    expect(t.lost).toBe(0);
  });

  it("counts a gap that crosses the wrap", () => {
    const t = new SeqTracker();
    t.accept(0xfffffffd);
    expect(t.accept(2)).toEqual({ fresh: true, missing: 4 }); // FE, FF, 0, 1 missing
  });

  it("drops a duplicate or an older packet (it must not replace a newer reading)", () => {
    const t = new SeqTracker();
    t.accept(100);
    expect(t.accept(100)).toEqual({ fresh: false, missing: 0 });
    expect(t.accept(99)).toEqual({ fresh: false, missing: 0 });
    expect(t.accept(5)).toEqual({ fresh: false, missing: 0 });
    expect(t.stale).toBe(3);
    expect(t.accept(101)).toEqual({ fresh: true, missing: 0 });
    expect(t.lost).toBe(0);
  });

  it("after a wrap, a packet from just before the wrap counts as old, not as a 4-billion gap", () => {
    const t = new SeqTracker();
    t.accept(3);
    expect(t.accept(0xfffffff0)).toEqual({ fresh: false, missing: 0 });
    expect(t.lost).toBe(0);
  });

  it("reset() forgets the last seq (a new link may start from any number)", () => {
    const t = new SeqTracker();
    t.accept(500);
    t.reset();
    expect(t.accept(0)).toEqual({ fresh: true, missing: 0 });
    expect(t.lost).toBe(0);
  });
});

describe("info characteristic", () => {
  it("round-trips and is 16 bytes", () => {
    const b = encodeInfo(INFO);
    expect(b.byteLength).toBe(INFO_BYTES);
    expect(INFO_BYTES).toBe(16);
    expect(decodeInfo(view(b))).toEqual(INFO);
  });

  it("writes the documented layout", () => {
    const b = encodeInfo(INFO);
    expect([...b.slice(0, 8)]).toEqual([1, 1, 0x1a, 0x2b, 0x3c, 0, 4, 2]);
    expect(new DataView(b.buffer).getUint16(8, true)).toBe(16000);
    expect(b[10]).toBe(40);
    expect(b[11]).toBe(1); // raw
    expect(new DataView(b.buffer).getInt16(12, true)).toBe(-6850);
  });

  it("unknown noise floor and no airflow sensor", () => {
    const info = { ...INFO, noiseFloorDb: null, airflowUnit: null };
    const b = encodeInfo(info);
    expect(new DataView(b.buffer).getInt16(12, true)).toBe(DB_MINUS_INFINITY_CODE);
    expect(b[11]).toBe(0);
    expect(decodeInfo(view(b))).toEqual(info);
  });

  it("formats the device ID as PK- plus six uppercase hex digits", () => {
    const b = encodeInfo(INFO);
    b[2] = 0x0a;
    b[3] = 0xff;
    b[4] = 0x00;
    expect(decodeInfo(view(b))?.deviceId).toBe("PK-0AFF00");
  });

  it("refuses a short read, an unknown info version and an unknown airflow unit; ignores extra bytes", () => {
    const b = encodeInfo(INFO);
    expect(decodeInfo(view(b.slice(0, 15)))).toBeNull();
    const v2 = b.slice();
    v2[0] = 2;
    expect(decodeInfo(view(v2))).toBeNull();
    const unit = b.slice();
    unit[11] = 9;
    expect(decodeInfo(view(unit))).toBeNull();
    const longer = new Uint8Array(24);
    longer.set(b);
    expect(decodeInfo(view(longer))).toEqual(INFO);
  });

  it("refuses an encode with a malformed device ID or firmware version", () => {
    expect(() => encodeInfo({ ...INFO, deviceId: "PK-12" })).toThrow(RangeError);
    expect(() => encodeInfo({ ...INFO, fw: "1.2" })).toThrow(RangeError);
    expect(() => encodeInfo({ ...INFO, fw: "1.2.300" })).toThrow(RangeError);
  });
});

describe("commands", () => {
  it("encodes each command as documented", () => {
    expect([...encodeCommand({ op: "relearn-noise-floor" })]).toEqual([0x01, 0xb8, 0x0b]); // 3000 ms default
    expect([...encodeCommand({ op: "relearn-noise-floor", durationMs: 2000 })]).toEqual([0x01, 0xd0, 0x07]);
    expect([...encodeCommand({ op: "start-stream" })]).toEqual([0x02]);
    expect([...encodeCommand({ op: "stop-stream" })]).toEqual([0x03]);
    expect([...encodeCommand({ op: "set-rate", hz: 40 })]).toEqual([0x04, 40]);
  });

  it("every command fits a 20-byte write", () => {
    for (const c of [encodeCommand({ op: "relearn-noise-floor" }), encodeCommand({ op: "set-rate", hz: 20 })]) {
      expect(c.byteLength).toBeLessThanOrEqual(20);
    }
  });

  it("refuses values the device must not get", () => {
    expect(() => encodeCommand({ op: "set-rate", hz: 19 })).toThrow(RangeError);
    expect(() => encodeCommand({ op: "set-rate", hz: 51 })).toThrow(RangeError);
    expect(() => encodeCommand({ op: "set-rate", hz: 40.5 })).toThrow(RangeError);
    expect(() => encodeCommand({ op: "relearn-noise-floor", durationMs: 100 })).toThrow(RangeError);
    expect(() => encodeCommand({ op: "relearn-noise-floor", durationMs: 20000 })).toThrow(RangeError);
  });
});
