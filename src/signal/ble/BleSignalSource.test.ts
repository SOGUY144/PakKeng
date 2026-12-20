import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignalSource } from "../types";
import { BleLinkError, BleSignalSource, type BleClientLike } from "./BleSignalSource";
import { BLE_COMMAND_CHAR_UUID, BLE_DATA_CHAR_UUID, BLE_INFO_CHAR_UUID, encodeInfo, encodePacket, type BleDeviceInfo, type BlePacket } from "./packet";

const PAIRED = { id: "PK-1A2B3C", name: "PK-1A2B3C" };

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

function packet(seq: number, extra: Partial<BlePacket> = {}): BlePacket {
  return { version: 1, seq, deviceMs: seq * 25, speech: true, clip: false, hangover: false, nasalRms: 0.01, oralRms: 0.03, nasalDb: -30, oralDb: -22, ...extra };
}

/**
 * Stands in for the Bluetooth stack: the test decides which devices are nearby, what they answer and when the link drops.
 * Like the real plugin, a requested disconnect also fires the onDisconnect callback.
 */
class FakeBle implements BleClientLike {
  calls: string[] = [];
  initError: unknown = null;
  /** advertised name → handle (Android: MAC address) of devices in range */
  nearby = new Map<string, string>([[PAIRED.name, "AA:BB:CC:1A:2B:3C"]]);
  info = new Map<string, Uint8Array>([["AA:BB:CC:1A:2B:3C", encodeInfo(INFO)]]);
  connectFailures = 0;
  findError: unknown = null;
  hangFind = false;
  hangConnect = false;
  connected = new Set<string>();
  private onDisconnect = new Map<string, () => void>();
  /** every notification callback ever registered, oldest first */
  subscribers: ((v: DataView) => void)[] = [];
  writes: { handle: string; characteristic: string; bytes: number[] }[] = [];
  scanTimeouts: number[] = [];

  async initialize(): Promise<void> {
    this.calls.push("initialize");
    if (this.initError) throw this.initError;
  }
  find(name: string, timeoutMs: number): Promise<string | null> {
    this.calls.push(`find ${name}`);
    this.scanTimeouts.push(timeoutMs);
    if (this.findError) return Promise.reject(this.findError);
    if (this.hangFind) return new Promise(() => {});
    return Promise.resolve(this.nearby.get(name) ?? null);
  }
  connect(handle: string, onDisconnect: () => void): Promise<void> {
    this.calls.push(`connect ${handle}`);
    if (this.hangConnect) return new Promise(() => {});
    if (this.connectFailures > 0) {
      this.connectFailures--;
      return Promise.reject(new Error("GATT error 133"));
    }
    this.connected.add(handle);
    this.onDisconnect.set(handle, onDisconnect);
    return Promise.resolve();
  }
  async read(handle: string, characteristic: string): Promise<DataView> {
    this.calls.push(`read ${handle} ${characteristic === BLE_INFO_CHAR_UUID ? "info" : characteristic}`);
    const b = this.info.get(handle);
    if (!b) throw new Error("no info");
    return new DataView(b.slice().buffer);
  }
  async write(handle: string, characteristic: string, value: DataView): Promise<void> {
    this.writes.push({ handle, characteristic, bytes: [...new Uint8Array(value.buffer, value.byteOffset, value.byteLength)] });
  }
  async startNotifications(handle: string, characteristic: string, onValue: (v: DataView) => void): Promise<void> {
    this.calls.push(`notify ${handle} ${characteristic === BLE_DATA_CHAR_UUID ? "data" : characteristic}`);
    this.subscribers.push(onValue);
  }
  async disconnect(handle: string): Promise<void> {
    this.calls.push(`disconnect ${handle}`);
    this.dropLink(handle);
  }

  // ---- test controls ----
  /** The device sends one packet on the newest subscription. */
  emit(p: BlePacket): void {
    this.emitBytes(encodePacket(p));
  }
  emitBytes(bytes: Uint8Array): void {
    this.subscribers[this.subscribers.length - 1]?.(new DataView(bytes.slice().buffer));
  }
  /** The link is lost from the device side (out of range, battery, reset). */
  dropLink(handle: string): void {
    this.connected.delete(handle);
    const cb = this.onDisconnect.get(handle);
    this.onDisconnect.delete(handle);
    cb?.();
  }
  count(prefix: string): number {
    return this.calls.filter((c) => c.startsWith(prefix)).length;
  }
}

/** Lets pending promises (the fake's async answers) settle without moving the clock. */
const flush = () => vi.advanceTimersByTimeAsync(0);
const HANDLE = "AA:BB:CC:1A:2B:3C";

let ble: FakeBle;
let src: BleSignalSource;

beforeEach(() => {
  vi.useFakeTimers();
  ble = new FakeBle();
  src = new BleSignalSource({ pairing: PAIRED, client: ble, now: () => Date.now() });
});

afterEach(() => {
  src.stop();
  vi.useRealTimers();
});

async function connectNow(): Promise<void> {
  src.start();
  await flush();
  expect(src.connection()).toBe("connected");
}

describe("BleSignalSource — connecting", () => {
  it("is a SignalSource of kind 'ble'", () => {
    const s: SignalSource = src;
    expect(s.kind).toBe("ble");
    expect(s.connection()).toBe("disconnected");
    expect(s.latest()).toBeNull();
  });

  it("initialises, finds the paired device by name, connects, checks its ID, subscribes — then is connected", async () => {
    src.start();
    expect(src.connection()).toBe("connecting");
    await flush();
    expect(ble.calls).toEqual(["initialize", `find ${PAIRED.name}`, `connect ${HANDLE}`, `read ${HANDLE} info`, `notify ${HANDLE} data`]);
    expect(src.connection()).toBe("connected");
    expect(src.problem()).toBeNull();
    expect(src.deviceInfo()).toEqual(INFO);
  });

  it("start() twice does not open a second link", async () => {
    src.start();
    src.start();
    await flush();
    expect(ble.count("connect")).toBe(1);
  });

  it("notifies subscribers on state changes, not on every packet", async () => {
    const seen: string[] = [];
    src.subscribe(() => seen.push(src.connection()));
    await connectNow();
    for (let i = 0; i < 10; i++) ble.emit(packet(i));
    expect(seen).toEqual(["connecting", "connected"]);
  });

  it("only ever connects to the device whose ID came from the QR", async () => {
    ble.nearby = new Map([
      ["PK-FFFFFF", "11:22:33:FF:FF:FF"],
      ["PK-000001", "11:22:33:00:00:01"],
    ]);
    src.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ble.count("connect")).toBe(0);
    expect(ble.calls.filter((c) => c.startsWith("find")).every((c) => c === `find ${PAIRED.name}`)).toBe(true);
    expect(src.problem()).toBe("not-found");
  });

  it("a device that answers with another ID is dropped and never retried (wrong-device)", async () => {
    ble.info.set(HANDLE, encodeInfo({ ...INFO, deviceId: "PK-999999" }));
    src.start();
    await flush();
    expect(src.connection()).toBe("disconnected");
    expect(src.problem()).toBe("wrong-device");
    expect(ble.connected.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ble.count("connect")).toBe(1);
  });

  it("firmware with an unreadable info block or another packet version is incompatible (no retry)", async () => {
    ble.info.set(HANDLE, encodeInfo({ ...INFO, packetVersion: 2 }));
    src.start();
    await flush();
    expect(src.problem()).toBe("incompatible");
    expect(ble.connected.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ble.count("connect")).toBe(1);

    const b = new FakeBle();
    b.info.set(HANDLE, new Uint8Array([9, 9, 9]));
    const s2 = new BleSignalSource({ pairing: PAIRED, client: b });
    s2.start();
    await flush();
    expect(s2.problem()).toBe("incompatible");
    s2.stop();
  });

  it("no Bluetooth LE / permission refused: reports 'unavailable' and does not keep asking", async () => {
    ble.initError = new Error("BLE unsupported");
    src.start();
    await flush();
    expect(src.connection()).toBe("disconnected");
    expect(src.problem()).toBe("unavailable");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ble.count("initialize")).toBe(1);
  });

  it("a client loader that fails (plugin missing) is also 'unavailable'", async () => {
    const s = new BleSignalSource({ pairing: PAIRED, client: () => Promise.reject(new Error("no plugin")) });
    s.start();
    await flush();
    expect(s.problem()).toBe("unavailable");
    s.stop();
  });

  it("a client loader is called once, then reused across reconnects", async () => {
    const loader = vi.fn(() => Promise.resolve(ble));
    const s = new BleSignalSource({ pairing: PAIRED, client: loader });
    s.start();
    await flush();
    ble.dropLink(HANDLE);
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.connection()).toBe("connected");
    expect(loader).toHaveBeenCalledTimes(1);
    expect(ble.count("initialize")).toBe(1);
    s.stop();
  });

  it("stop() + start() while the plugin is still loading loads it only once", async () => {
    let release: (c: BleClientLike) => void = () => {};
    const loader = vi.fn(() => new Promise<BleClientLike>((r) => (release = r)));
    const s = new BleSignalSource({ pairing: PAIRED, client: loader });
    s.start();
    s.stop();
    s.start();
    release(ble);
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(s.connection()).toBe("connected");
    expect(ble.count("connect")).toBe(1);
    s.stop();
  });

  it("a loader that failed once is tried again on the next start()", async () => {
    let fail = true;
    const loader = vi.fn(() => (fail ? Promise.reject(new Error("chunk load failed")) : Promise.resolve(ble)));
    const s = new BleSignalSource({ pairing: PAIRED, client: loader });
    s.start();
    await flush();
    expect(s.problem()).toBe("unavailable");
    fail = false;
    s.start();
    await flush();
    expect(s.connection()).toBe("connected");
    s.stop();
  });

  it("an error the client marks as fatal stops retrying with that problem", async () => {
    ble.findError = new BleLinkError("not-found", true, "chooser cancelled");
    src.start();
    await flush();
    expect(src.problem()).toBe("not-found");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ble.count("find")).toBe(1);
  });

  it("Bluetooth switched off: keeps retrying (the parent may switch it on)", async () => {
    ble.findError = new BleLinkError("bluetooth-off", false);
    src.start();
    await flush();
    expect(src.problem()).toBe("bluetooth-off");
    ble.findError = null;
    await vi.advanceTimersByTimeAsync(1000);
    expect(src.connection()).toBe("connected");
    expect(src.problem()).toBeNull();
  });
});

describe("BleSignalSource — readings", () => {
  it("latest() holds the canonical reading with receipt time", async () => {
    await connectNow();
    vi.setSystemTime(5000);
    ble.emit(packet(7, { airflow: 300 }));
    const s = src.latest();
    expect(s).toMatchObject({
      speechDetected: true,
      nasalDb: -30,
      oralDb: -22,
      clip: false,
      seq: 7,
      deviceMs: 175,
      deviceId: "PK-1A2B3C",
      fw: "0.4.2",
      airflow: 300,
      airflowUnit: "raw",
      t: 5000,
    });
    expect(s?.nasalPercent).toBeCloseTo(25, 1);
  });

  it("missing airflow stays undefined in the sample (never 0)", async () => {
    await connectNow();
    ble.emit(packet(1));
    expect(src.latest()?.airflow).toBeUndefined();
  });

  it("a heartbeat packet without RMS clears the reading but keeps the link", async () => {
    await connectNow();
    ble.emit(packet(1));
    expect(src.latest()).not.toBeNull();
    ble.emit(packet(2, { nasalRms: undefined, oralRms: undefined }));
    expect(src.latest()).toBeNull();
    expect(src.latestPacket()?.seq).toBe(2);
    expect(src.connection()).toBe("connected");
  });

  it("keeps the hangover flag at packet level", async () => {
    await connectNow();
    ble.emit(packet(1, { hangover: true }));
    expect(src.latestPacket()?.hangover).toBe(true);
  });

  it("garbled packets are counted and ignored; the last good reading stays", async () => {
    await connectNow();
    ble.emit(packet(1));
    ble.emitBytes(new Uint8Array([1, 2, 3]));
    const bad = encodePacket(packet(2));
    bad[0] = 9;
    ble.emitBytes(bad);
    expect(src.latest()?.seq).toBe(1);
    expect(src.stats().badPackets).toBe(2);
  });

  it("counts lost packets from seq gaps, across the uint32 wrap", async () => {
    await connectNow();
    for (const s of [0xfffffffd, 0xfffffffe, 0xffffffff, 0, 1, 5, 6]) ble.emit(packet(s));
    expect(src.stats()).toMatchObject({ received: 7, lost: 3, stale: 0 });
    expect(src.latest()?.seq).toBe(6);
  });

  it("a duplicate or late packet never replaces a newer reading", async () => {
    await connectNow();
    ble.emit(packet(10, { nasalRms: 0.01, oralRms: 0.01 }));
    ble.emit(packet(9, { nasalRms: 0.03, oralRms: 0.01 }));
    ble.emit(packet(10, { nasalRms: 0.03, oralRms: 0.01 }));
    expect(src.latest()?.seq).toBe(10);
    expect(src.latest()?.nasalPercent).toBe(50);
    expect(src.stats().stale).toBe(2);
  });
});

describe("BleSignalSource — drops and reconnects", () => {
  it("on a drop: the old reading is cleared at once, state is disconnected, then it reconnects by itself", async () => {
    await connectNow();
    ble.emit(packet(1));
    ble.dropLink(HANDLE);
    expect(src.connection()).toBe("disconnected");
    expect(src.problem()).toBe("lost");
    expect(src.latest()).toBeNull();
    expect(src.latestPacket()).toBeNull();
    expect(src.deviceInfo()).toBeNull();
    await vi.advanceTimersByTimeAsync(999);
    expect(ble.count("connect")).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(ble.count("connect")).toBe(2);
    expect(src.connection()).toBe("connected");
    expect(src.problem()).toBeNull();
    expect(src.latest()).toBeNull(); // nothing until the device sends again
  });

  it("never shows a sample from before the drop, even if the old link delivers late", async () => {
    await connectNow();
    const oldLink = ble.subscribers[0];
    ble.dropLink(HANDLE);
    await vi.advanceTimersByTimeAsync(1000);
    expect(src.connection()).toBe("connected");
    oldLink(new DataView(encodePacket(packet(99)).buffer));
    expect(src.latest()).toBeNull();
    ble.emit(packet(3));
    expect(src.latest()?.seq).toBe(3);
  });

  it("a late packet from the old link during the backoff wait is ignored too", async () => {
    await connectNow();
    const oldLink = ble.subscribers[0];
    ble.dropLink(HANDLE);
    await vi.advanceTimersByTimeAsync(500); // still waiting to retry
    oldLink(new DataView(encodePacket(packet(42)).buffer));
    expect(src.connection()).toBe("disconnected");
    expect(src.latest()).toBeNull();
    expect(src.latestPacket()).toBeNull();
  });

  it("a new link may restart seq from 0 without counting a bogus gap", async () => {
    await connectNow();
    ble.emit(packet(5000));
    ble.dropLink(HANDLE);
    await vi.advanceTimersByTimeAsync(1000);
    ble.emit(packet(0));
    ble.emit(packet(1));
    expect(src.stats().lost).toBe(0);
    expect(src.latest()?.seq).toBe(1);
  });

  it("backs off 1, 2, 4, 8, then every 10 s while the device is away", async () => {
    ble.nearby.clear();
    src.start();
    await flush();
    expect(ble.count("find")).toBe(1);
    const at: number[] = [];
    let prev = 1;
    for (let ms = 0; ms <= 45_000; ms += 500) {
      await vi.advanceTimersByTimeAsync(500);
      const n = ble.count("find");
      if (n > prev) at.push(ms + 500);
      prev = n;
    }
    expect(at).toEqual([1000, 3000, 7000, 15000, 25000, 35000, 45000]);
    expect(src.connection()).toBe("disconnected");
  });

  it("the backoff starts again from 1 s after a successful connection", async () => {
    ble.nearby.clear();
    src.start();
    await vi.advanceTimersByTimeAsync(7000); // three failed tries
    ble.nearby.set(PAIRED.name, HANDLE);
    await vi.advanceTimersByTimeAsync(8000);
    expect(src.connection()).toBe("connected");
    const before = ble.count("connect");
    ble.dropLink(HANDLE);
    await vi.advanceTimersByTimeAsync(1000);
    expect(ble.count("connect")).toBe(before + 1);
  });

  it("a failed connect (Android GATT 133) is retried", async () => {
    ble.connectFailures = 1;
    src.start();
    await flush();
    expect(src.problem()).toBe("link");
    expect(src.connection()).toBe("disconnected");
    await vi.advanceTimersByTimeAsync(1000);
    expect(src.connection()).toBe("connected");
  });

  it("a scan or connect that never answers is given up and retried", async () => {
    ble.hangFind = true;
    src.start();
    await vi.advanceTimersByTimeAsync(12_000 - 1);
    expect(src.connection()).toBe("connecting");
    await vi.advanceTimersByTimeAsync(1);
    expect(src.connection()).toBe("disconnected");
    expect(src.problem()).toBe("not-found");

    ble.hangFind = false;
    ble.hangConnect = true;
    await vi.advanceTimersByTimeAsync(1000 + 10_000);
    expect(src.problem()).toBe("link");
    expect(ble.calls).toContain(`disconnect ${HANDLE}`);
  });

  it("passes its scan timeout to the client", async () => {
    src.start();
    await flush();
    expect(ble.scanTimeouts).toEqual([8000]);
  });
});

describe("BleSignalSource — watchdog (connected but silent)", () => {
  it("drops and reconnects when no packet arrives for 1.5 s", async () => {
    await connectNow();
    ble.emit(packet(1));
    await vi.advanceTimersByTimeAsync(1499);
    expect(src.connection()).toBe("connected");
    await vi.advanceTimersByTimeAsync(1);
    expect(src.connection()).toBe("disconnected");
    expect(src.problem()).toBe("stalled");
    expect(src.latest()).toBeNull();
    expect(ble.calls).toContain(`disconnect ${HANDLE}`);
    // our own disconnect fires the plugin's onDisconnect: that must not count as a second drop
    expect(src.stats().drops).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(src.connection()).toBe("connected");
    expect(ble.count("connect")).toBe(2);
  });

  it("also fires when the device never sends anything after subscribing", async () => {
    await connectNow();
    await vi.advanceTimersByTimeAsync(1500);
    expect(src.problem()).toBe("stalled");
  });

  it("stays connected while packets keep coming at 40 Hz", async () => {
    await connectNow();
    for (let i = 0; i < 400; i++) {
      ble.emit(packet(i));
      await vi.advanceTimersByTimeAsync(25);
    }
    expect(src.connection()).toBe("connected");
    expect(src.stats()).toMatchObject({ received: 400, lost: 0, drops: 0 });
  });

  it("garbage does not count as life: only valid packets feed the watchdog", async () => {
    await connectNow();
    for (let i = 0; i < 70; i++) {
      ble.emitBytes(new Uint8Array([0xde, 0xad]));
      await vi.advanceTimersByTimeAsync(25);
    }
    expect(src.problem()).toBe("stalled");
  });

  it("heartbeats without RMS do keep the link alive", async () => {
    await connectNow();
    for (let i = 0; i < 100; i++) {
      ble.emit(packet(i, { nasalRms: undefined, oralRms: undefined }));
      await vi.advanceTimersByTimeAsync(25);
    }
    expect(src.connection()).toBe("connected");
  });
});

describe("BleSignalSource — stop()", () => {
  it("disconnects, clears everything and stops retrying", async () => {
    await connectNow();
    ble.emit(packet(1));
    src.stop();
    expect(src.connection()).toBe("disconnected");
    expect(src.latest()).toBeNull();
    expect(src.problem()).toBeNull();
    expect(ble.connected.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ble.count("connect")).toBe(1);
  });

  it("stop() while a connect is still pending: the late connection is closed, state stays disconnected", async () => {
    let finishConnect: () => void = () => {};
    ble.connect = (handle: string) => {
      ble.calls.push(`connect ${handle}`);
      return new Promise<void>((resolve) => {
        finishConnect = () => {
          ble.connected.add(handle);
          resolve();
        };
      });
    };
    src.start();
    await flush();
    src.stop();
    finishConnect();
    await flush();
    expect(src.connection()).toBe("disconnected");
    expect(ble.connected.size).toBe(0);
    expect(ble.count("read")).toBe(0);
  });

  it("stop() during the backoff wait cancels the retry", async () => {
    ble.nearby.clear();
    src.start();
    await flush();
    src.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ble.count("find")).toBe(1);
  });

  it("can start again after a fatal problem", async () => {
    ble.initError = new Error("permission denied");
    src.start();
    await flush();
    expect(src.problem()).toBe("unavailable");
    ble.initError = null;
    src.start();
    await flush();
    expect(src.connection()).toBe("connected");
  });
});

describe("BleSignalSource — commands", () => {
  it("writes the encoded command to the command characteristic when connected", async () => {
    await connectNow();
    expect(await src.command({ op: "relearn-noise-floor" })).toBe(true);
    expect(await src.command({ op: "set-rate", hz: 40 })).toBe(true);
    expect(ble.writes).toEqual([
      { handle: HANDLE, characteristic: BLE_COMMAND_CHAR_UUID, bytes: [0x01, 0xb8, 0x0b] },
      { handle: HANDLE, characteristic: BLE_COMMAND_CHAR_UUID, bytes: [0x04, 40] },
    ]);
  });

  it("returns false when not connected or when the write fails", async () => {
    expect(await src.command({ op: "start-stream" })).toBe(false);
    await connectNow();
    ble.write = () => Promise.reject(new Error("write failed"));
    expect(await src.command({ op: "start-stream" })).toBe(false);
  });

  it("re-reads the info (new noise floor) after a relearn when asked", async () => {
    await connectNow();
    ble.info.set(HANDLE, encodeInfo({ ...INFO, noiseFloorDb: -71.25 }));
    expect(await src.refreshInfo()).toBe(true);
    expect(src.deviceInfo()?.noiseFloorDb).toBe(-71.25);
  });
});
