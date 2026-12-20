import { describe, expect, it } from "vitest";
import {
  forgetPairedDevice,
  formatPairingPayload,
  loadPairedDevice,
  normalizeDeviceId,
  PAIRED_DEVICE_KEY,
  parsePairingPayload,
  savePairedDevice,
  type KeyValueStore,
} from "./pairing";

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  failWrites = false;
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.failWrites) throw new Error("QuotaExceededError");
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

const ok = (text: string) => {
  const r = parsePairingPayload(text);
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.pairing;
};
const err = (text: string) => {
  const r = parsePairingPayload(text);
  return r.ok ? "ok" : r.error;
};

describe("QR payload: pakkeng://pair?v=1&id=PK-1A2B3C[&n=<advertised name>]", () => {
  it("reads the minimal payload; the advertised name defaults to the ID", () => {
    expect(ok("pakkeng://pair?v=1&id=PK-1A2B3C")).toEqual({ id: "PK-1A2B3C", name: "PK-1A2B3C" });
  });

  it("reads an explicit advertised name", () => {
    expect(ok("pakkeng://pair?v=1&id=PK-1A2B3C&n=PakKeng-3C")).toEqual({ id: "PK-1A2B3C", name: "PakKeng-3C" });
  });

  it("is forgiving about case and surrounding whitespace (QR readers add newlines)", () => {
    expect(ok("  PAKKENG://PAIR?v=1&id=pk-1a2b3c\n")).toEqual({ id: "PK-1A2B3C", name: "PK-1A2B3C" });
  });

  it("accepts a trailing slash and ignores unknown parameters (newer stickers stay readable)", () => {
    expect(ok("pakkeng://pair/?v=1&id=PK-1A2B3C&batch=7")).toEqual({ id: "PK-1A2B3C", name: "PK-1A2B3C" });
  });

  it("refuses anything that is not a PakKeng pairing code", () => {
    expect(err("")).toBe("empty");
    expect(err("   ")).toBe("empty");
    expect(err("https://pak-keng.vercel.app/?id=PK-1A2B3C")).toBe("not-pakkeng");
    expect(err("WIFI:S:home;P:secret;;")).toBe("not-pakkeng");
    expect(err("pakkeng://settings?v=1&id=PK-1A2B3C")).toBe("not-pakkeng");
    expect(err("pakkeng://pair/extra?v=1&id=PK-1A2B3C")).toBe("not-pakkeng");
    expect(err("pakkeng:pair?v=1&id=PK-1A2B3C")).toBe("not-pakkeng");
  });

  it("refuses a missing or newer version (the app would not understand the rest)", () => {
    expect(err("pakkeng://pair?id=PK-1A2B3C")).toBe("version");
    expect(err("pakkeng://pair?v=2&id=PK-1A2B3C")).toBe("version");
    expect(err("pakkeng://pair?v=1.0&id=PK-1A2B3C")).toBe("version");
  });

  it("refuses a missing, malformed or repeated ID", () => {
    expect(err("pakkeng://pair?v=1")).toBe("bad-id");
    expect(err("pakkeng://pair?v=1&id=")).toBe("bad-id");
    expect(err("pakkeng://pair?v=1&id=PK-1A2B3")).toBe("bad-id");
    expect(err("pakkeng://pair?v=1&id=PK-1A2B3CD")).toBe("bad-id");
    expect(err("pakkeng://pair?v=1&id=PK-1A2B3G")).toBe("bad-id");
    expect(err("pakkeng://pair?v=1&id=1A2B3C")).toBe("bad-id");
    expect(err("pakkeng://pair?v=1&id=PK-1A2B3C&id=PK-FFFFFF")).toBe("bad-id");
  });

  it("refuses an advertised name that BLE cannot carry (empty, spaces, non-ASCII, > 29 bytes)", () => {
    expect(err("pakkeng://pair?v=1&id=PK-1A2B3C&n=")).toBe("bad-name");
    expect(err("pakkeng://pair?v=1&id=PK-1A2B3C&n=Pak%20Keng")).toBe("bad-name");
    expect(err("pakkeng://pair?v=1&id=PK-1A2B3C&n=%E0%B8%9B%E0%B8%B2%E0%B8%81")).toBe("bad-name");
    expect(err(`pakkeng://pair?v=1&id=PK-1A2B3C&n=${"x".repeat(30)}`)).toBe("bad-name");
    expect(ok(`pakkeng://pair?v=1&id=PK-1A2B3C&n=${"x".repeat(29)}`).name).toHaveLength(29);
  });

  it("refuses absurdly long input before parsing it", () => {
    expect(err(`pakkeng://pair?v=1&id=PK-1A2B3C&pad=${"a".repeat(300)}`)).toBe("too-long");
  });

  it("a QR that holds only the ID (or a typed ID) also pairs", () => {
    expect(ok("PK-1A2B3C")).toEqual({ id: "PK-1A2B3C", name: "PK-1A2B3C" });
    expect(ok("pk-1a2b3c")).toEqual({ id: "PK-1A2B3C", name: "PK-1A2B3C" });
  });

  it("formats a payload that parses back to the same pairing", () => {
    expect(formatPairingPayload({ id: "PK-1A2B3C", name: "PK-1A2B3C" })).toBe("pakkeng://pair?v=1&id=PK-1A2B3C");
    const withName = { id: "PK-0000FF", name: "PakKeng-FF" };
    expect(formatPairingPayload(withName)).toBe("pakkeng://pair?v=1&id=PK-0000FF&n=PakKeng-FF");
    expect(ok(formatPairingPayload(withName))).toEqual(withName);
  });

  it("formatting refuses a bad ID or name rather than printing a sticker that cannot pair", () => {
    expect(() => formatPairingPayload({ id: "PK-12", name: "PK-12" })).toThrow(RangeError);
    expect(() => formatPairingPayload({ id: "PK-1A2B3C", name: "has space" })).toThrow(RangeError);
  });
});

describe("normalizeDeviceId — typed by a parent from the sticker", () => {
  it("accepts the common ways people type it", () => {
    for (const t of ["PK-1A2B3C", "pk-1a2b3c", " PK 1A2B3C ", "PK1A2B3C", "1a2b3c", "pk–1a2b3c"]) {
      expect(normalizeDeviceId(t), t).toBe("PK-1A2B3C");
    }
  });

  it("refuses anything else", () => {
    for (const t of ["", "PK-1A2B3", "PK-1A2B3CC", "PK-1A2B3Z", "XX-1A2B3C", "PK--1A2B3C", "1A2B3C4"]) {
      expect(normalizeDeviceId(t), t).toBeNull();
    }
  });
});

describe("paired device storage", () => {
  it("uses its own localStorage key", () => {
    expect(PAIRED_DEVICE_KEY).toBe("nasal-trainer-demo:ble-paired-device");
  });

  it("saves, loads and forgets the paired device (device ID only, no personal data)", () => {
    const s = new MemoryStore();
    expect(loadPairedDevice(s)).toBeNull();
    expect(savePairedDevice({ id: "PK-1A2B3C", name: "PK-1A2B3C" }, s)).toBe(true);
    expect(JSON.parse(s.data.get(PAIRED_DEVICE_KEY) ?? "")).toEqual({ v: 1, id: "PK-1A2B3C", name: "PK-1A2B3C" });
    expect(loadPairedDevice(s)).toEqual({ id: "PK-1A2B3C", name: "PK-1A2B3C" });
    forgetPairedDevice(s);
    expect(loadPairedDevice(s)).toBeNull();
  });

  it("re-pairing replaces the old device", () => {
    const s = new MemoryStore();
    savePairedDevice({ id: "PK-1A2B3C", name: "PK-1A2B3C" }, s);
    savePairedDevice({ id: "PK-DDEEFF", name: "PK-DDEEFF" }, s);
    expect(loadPairedDevice(s)?.id).toBe("PK-DDEEFF");
  });

  it("refuses to save an invalid pairing", () => {
    const s = new MemoryStore();
    expect(savePairedDevice({ id: "nope", name: "nope" }, s)).toBe(false);
    expect(s.data.size).toBe(0);
  });

  it("reports a failed write (storage full or blocked) instead of throwing", () => {
    const s = new MemoryStore();
    s.failWrites = true;
    expect(savePairedDevice({ id: "PK-1A2B3C", name: "PK-1A2B3C" }, s)).toBe(false);
  });

  it("treats corrupt or tampered storage as not paired", () => {
    const s = new MemoryStore();
    for (const raw of ["{", "null", "[]", '{"v":2,"id":"PK-1A2B3C","name":"PK-1A2B3C"}', '{"v":1,"id":"PK-XYZ","name":"PK-XYZ"}', '{"v":1,"id":"PK-1A2B3C","name":""}']) {
      s.data.set(PAIRED_DEVICE_KEY, raw);
      expect(loadPairedDevice(s), raw).toBeNull();
    }
  });

  it("works with no storage at all (private mode / tests): nothing is remembered, nothing throws", () => {
    expect(loadPairedDevice(null)).toBeNull();
    expect(savePairedDevice({ id: "PK-1A2B3C", name: "PK-1A2B3C" }, null)).toBe(false);
    expect(() => forgetPairedDevice(null)).not.toThrow();
  });
});
