import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BleDevice, RequestBleDeviceOptions, ScanResult } from "@capacitor-community/bluetooth-le";
import { androidMajorVersion, createCapacitorBleClient, type BlePlugin } from "./capacitorBleClient";
import { BleLinkError } from "./client";
import { BLE_DATA_CHAR_UUID, BLE_INFO_CHAR_UUID, BLE_SERVICE_UUID } from "./packet";

/** Records what the adapter asks the plugin, and lets the test play scan results. */
class FakePlugin implements BlePlugin {
  log: unknown[][] = [];
  enabled = true;
  initError: unknown = null;
  scanError: unknown = null;
  priorityError: unknown = null;
  chooserError: unknown = null;
  onScan: ((r: ScanResult) => void) | null = null;
  onDisconnect: ((id: string) => void) | null = null;

  async initialize(options?: unknown) {
    this.log.push(["initialize", options]);
    if (this.initError) throw this.initError;
  }
  async isEnabled() {
    return this.enabled;
  }
  locationOn = true;
  async isLocationEnabled() {
    return this.locationOn;
  }
  async requestLEScan(options: RequestBleDeviceOptions, callback: (r: ScanResult) => void) {
    this.log.push(["requestLEScan", options]);
    if (this.scanError) throw this.scanError;
    this.onScan = callback;
  }
  async stopLEScan() {
    this.log.push(["stopLEScan"]);
    this.onScan = null;
  }
  async requestDevice(options?: RequestBleDeviceOptions): Promise<BleDevice> {
    this.log.push(["requestDevice", options]);
    if (this.chooserError) throw this.chooserError;
    return { deviceId: "web-device-1", name: options?.name };
  }
  async connect(deviceId: string, onDisconnect?: (id: string) => void, options?: unknown) {
    this.log.push(["connect", deviceId, options]);
    this.onDisconnect = onDisconnect ?? null;
  }
  async disconnect(deviceId: string) {
    this.log.push(["disconnect", deviceId]);
  }
  async read(deviceId: string, service: string, characteristic: string) {
    this.log.push(["read", deviceId, service, characteristic]);
    return new DataView(new ArrayBuffer(16));
  }
  async write(deviceId: string, service: string, characteristic: string, value: DataView) {
    this.log.push(["write", deviceId, service, characteristic, value.byteLength]);
  }
  async startNotifications(deviceId: string, service: string, characteristic: string, callback: (v: DataView) => void) {
    this.log.push(["startNotifications", deviceId, service, characteristic]);
    callback(new DataView(new ArrayBuffer(20)));
  }
  async requestConnectionPriority(deviceId: string, priority: number) {
    this.log.push(["requestConnectionPriority", deviceId, priority]);
    if (this.priorityError) throw this.priorityError;
  }
  /** One advertisement as the plugin reports it. */
  advert(deviceId: string, localName?: string, deviceName?: string) {
    this.onScan?.({ device: { deviceId, name: deviceName }, localName });
  }
  called(name: string) {
    return this.log.filter((l) => l[0] === name);
  }
}

const flush = () => vi.advanceTimersByTimeAsync(0);
let plugin: FakePlugin;

beforeEach(() => {
  vi.useFakeTimers();
  plugin = new FakePlugin();
});
afterEach(() => vi.useRealTimers());

describe("capacitor client — initialize", () => {
  it("asks for Bluetooth with the Android 12+ neverForLocation flag", async () => {
    await createCapacitorBleClient(plugin, "android").initialize();
    expect(plugin.log).toEqual([["initialize", { androidNeverForLocation: true }]]);
  });

  it("no Bluetooth / permission refused / no Web Bluetooth (iPhone browser) → fatal 'unavailable'", async () => {
    plugin.initError = new Error("Web Bluetooth API not available in this browser.");
    const e = await createCapacitorBleClient(plugin, "web").initialize().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(BleLinkError);
    expect(e).toMatchObject({ problem: "unavailable", fatal: true });
  });
});

describe("capacitor client — find on Android / iOS (scan)", () => {
  it("scans for the PakKeng service only, with duplicates allowed, and matches the exact advertised name", async () => {
    const c = createCapacitorBleClient(plugin, "android");
    const found = c.find("PK-1A2B3C", 8000);
    await flush();
    expect(plugin.called("requestLEScan")[0][1]).toEqual({ services: [BLE_SERVICE_UUID], allowDuplicates: true, scanMode: 2 });
    plugin.advert("11:11:11:11:11:11", "PK-FFFFFF");
    plugin.advert("22:22:22:22:22:22", "PK-1A2B3"); // prefix only
    plugin.advert("33:33:33:33:33:33", undefined); // advert before its scan response: no name yet
    plugin.advert("33:33:33:33:33:33", "PK-1A2B3C");
    await expect(found).resolves.toBe("33:33:33:33:33:33");
    expect(plugin.called("stopLEScan")).toHaveLength(1);
  });

  it("falls back to the device's cached name when the result has no localName", async () => {
    const c = createCapacitorBleClient(plugin, "ios");
    const found = c.find("PK-1A2B3C", 8000);
    await flush();
    plugin.advert("ios-uuid-1", undefined, "PK-1A2B3C");
    await expect(found).resolves.toBe("ios-uuid-1");
  });

  it("gives up after the timeout with null, and stops the scan", async () => {
    const c = createCapacitorBleClient(plugin, "android");
    const found = c.find("PK-1A2B3C", 8000);
    await vi.advanceTimersByTimeAsync(7999);
    expect(plugin.called("stopLEScan")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    await expect(found).resolves.toBeNull();
    expect(plugin.called("stopLEScan")).toHaveLength(1);
  });

  it("Bluetooth switched off → 'bluetooth-off' (retryable) without starting a scan", async () => {
    plugin.enabled = false;
    const e = await createCapacitorBleClient(plugin, "android").find("PK-1A2B3C", 8000).catch((x: unknown) => x);
    expect(e).toMatchObject({ problem: "bluetooth-off", fatal: false });
    expect(plugin.called("requestLEScan")).toHaveLength(0);
  });

  it("Android 11 and older with Location switched off → 'location-off' (those phones scan nothing without it)", async () => {
    plugin.locationOn = false;
    const e = await createCapacitorBleClient(plugin, "android", { androidVersion: 11 }).find("PK-1A2B3C", 8000).catch((x: unknown) => x);
    expect(e).toMatchObject({ problem: "location-off", fatal: false });
    expect(plugin.called("requestLEScan")).toHaveLength(0);
  });

  it("Android 12+ (neverForLocation) or an unknown version scans even with Location off", async () => {
    plugin.locationOn = false;
    for (const androidVersion of [12, 15, null]) {
      const c = createCapacitorBleClient(plugin, "android", { androidVersion });
      const found = c.find("PK-1A2B3C", 8000);
      await flush();
      plugin.advert("AA", "PK-1A2B3C");
      await expect(found).resolves.toBe("AA");
    }
  });

  it("reads the Android version from the WebView user agent", () => {
    expect(androidMajorVersion("Mozilla/5.0 (Linux; Android 11; SM-A105F Build/RP1A.200720.012; wv) AppleWebKit/537.36")).toBe(11);
    expect(androidMajorVersion("Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe(14);
    expect(androidMajorVersion("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)")).toBeNull();
  });

  it("a scan the stack refuses rejects (after stopping it)", async () => {
    plugin.scanError = new Error("Scan failed: permission");
    const e = await createCapacitorBleClient(plugin, "android").find("PK-1A2B3C", 8000).catch((x: unknown) => x);
    expect(String(e)).toContain("permission");
    expect(plugin.called("stopLEScan")).toHaveLength(1);
  });
});

describe("capacitor client — find on the web (Chrome device chooser)", () => {
  it("opens the chooser filtered by service and exact name, then reuses the picked device", async () => {
    const c = createCapacitorBleClient(plugin, "web");
    await expect(c.find("PK-1A2B3C", 8000)).resolves.toBe("web-device-1");
    expect(plugin.called("requestDevice")[0][1]).toEqual({ services: [BLE_SERVICE_UUID], name: "PK-1A2B3C" });
    await expect(c.find("PK-1A2B3C", 8000)).resolves.toBe("web-device-1");
    expect(plugin.called("requestDevice")).toHaveLength(1);
    expect(plugin.called("requestLEScan")).toHaveLength(0);
  });

  it("a cancelled chooser (or no tap) is fatal 'not-found': only the user can retry", async () => {
    plugin.chooserError = Object.assign(new Error("User cancelled the requestDevice() chooser."), { name: "NotFoundError" });
    const e = await createCapacitorBleClient(plugin, "web").find("PK-1A2B3C", 8000).catch((x: unknown) => x);
    expect(e).toMatchObject({ problem: "not-found", fatal: true });
  });
});

describe("capacitor client — connection and GATT", () => {
  it("connects with the timeout, forwards the disconnect callback, and asks Android for a short interval", async () => {
    const c = createCapacitorBleClient(plugin, "android");
    const lost = vi.fn();
    await c.connect("AA", lost, 6000);
    expect(plugin.called("connect")[0]).toEqual(["connect", "AA", { timeout: 6000 }]);
    expect(plugin.called("requestConnectionPriority")[0]).toEqual(["requestConnectionPriority", "AA", 1]);
    plugin.onDisconnect?.("AA");
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("a refused priority request does not fail the connection", async () => {
    plugin.priorityError = new Error("not supported");
    await expect(createCapacitorBleClient(plugin, "android").connect("AA", () => {}, 6000)).resolves.toBeUndefined();
  });

  it("does not ask for connection priority on iOS or the web (not supported there)", async () => {
    await createCapacitorBleClient(plugin, "ios").connect("AA", () => {}, 6000);
    await createCapacitorBleClient(plugin, "web").connect("AA", () => {}, 6000);
    expect(plugin.called("requestConnectionPriority")).toHaveLength(0);
  });

  it("reads, writes and subscribes on the PakKeng service", async () => {
    const c = createCapacitorBleClient(plugin, "android");
    await c.read("AA", BLE_INFO_CHAR_UUID);
    await c.write("AA", BLE_INFO_CHAR_UUID, new DataView(new ArrayBuffer(3)));
    const got = vi.fn();
    await c.startNotifications("AA", BLE_DATA_CHAR_UUID, got);
    await c.disconnect("AA");
    expect(plugin.called("read")[0]).toEqual(["read", "AA", BLE_SERVICE_UUID, BLE_INFO_CHAR_UUID]);
    expect(plugin.called("write")[0]).toEqual(["write", "AA", BLE_SERVICE_UUID, BLE_INFO_CHAR_UUID, 3]);
    expect(plugin.called("startNotifications")[0]).toEqual(["startNotifications", "AA", BLE_SERVICE_UUID, BLE_DATA_CHAR_UUID]);
    expect(got).toHaveBeenCalledTimes(1);
    expect(plugin.called("disconnect")[0]).toEqual(["disconnect", "AA"]);
  });
});
