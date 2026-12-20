import type { BleClientInterface, ConnectionPriority, ScanMode, ScanResult } from "@capacitor-community/bluetooth-le";
import { BleLinkError, type BleClientLike } from "./client";
import { BLE_SERVICE_UUID } from "./packet";

/**
 * BleClientLike over @capacitor-community/bluetooth-le:
 * - Android / iOS app (Capacitor): native Bluetooth, scan filtered by the PakKeng service UUID, name matched here.
 * - Web (Chrome on Android / desktop): Web Bluetooth. The device chooser (filtered by service + exact name) must be
 *   opened from a tap, so only the first find() of a page can succeed without one; later reconnects reuse that device.
 *   iPhone browsers have no Web Bluetooth: there it reports "unavailable" (use the app).
 *
 * Only `import type` at the top: the plugin and @capacitor/core are loaded by loadCapacitorBleClient() on first use,
 * so the website's bundle does not grow unless BLE is actually started.
 */

export type BlePlatform = "android" | "ios" | "web";

/** The part of the plugin this adapter calls (a fake in tests). */
export type BlePlugin = Pick<
  BleClientInterface,
  "initialize" | "isEnabled" | "isLocationEnabled" | "requestLEScan" | "stopLEScan" | "requestDevice" | "connect" | "disconnect" | "read" | "write" | "startNotifications" | "requestConnectionPriority"
>;

// Plugin enum values written as numbers: the enums are runtime objects and this file must not import the plugin eagerly.
/** ScanMode.SCAN_MODE_LOW_LATENCY — pairing/reconnect happens with the app in front, so scan at full duty. */
const SCAN_MODE_LOW_LATENCY = 2 as ScanMode;
/** ConnectionPriority.CONNECTION_PRIORITY_HIGH — asks Android for an 11.25–15 ms connection interval. */
const CONNECTION_PRIORITY_HIGH = 1 as ConnectionPriority;

function noop(): void {}

function isUserCancel(e: unknown): boolean {
  const name = (e as { name?: unknown } | null)?.name;
  const msg = String((e as { message?: unknown } | null)?.message ?? e);
  return name === "NotFoundError" || /cancel/i.test(msg);
}

export interface CapacitorClientOptions {
  /** Android major version (from the WebView user agent); null/undefined = unknown. */
  androidVersion?: number | null;
}

/** "… Android 11; …" → 11. null when the user agent is not Android. */
export function androidMajorVersion(userAgent: string): number | null {
  const m = /Android (\d+)/.exec(userAgent);
  return m ? Number(m[1]) : null;
}

/** Android 6–11 return no scan results while Location is off; 12+ with neverForLocation do not need it. */
const LAST_ANDROID_NEEDING_LOCATION = 11;

export function createCapacitorBleClient(ble: BlePlugin, platform: BlePlatform, opts: CapacitorClientOptions = {}): BleClientLike {
  /** Web: advertised name → device id the user picked in this page session. */
  const webPicked = new Map<string, string>();

  function scanNative(name: string, timeoutMs: number): Promise<string | null> {
    return new Promise<string | null>((resolve, reject) => {
      let done = false;
      const finish = (handle: string | null, error?: unknown) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        void ble
          .stopLEScan()
          .catch(noop)
          .then(() => (error === undefined ? resolve(handle) : reject(error)));
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      ble
        .requestLEScan(
          // allowDuplicates: on Android the plugin passes on only the FIRST result per device unless this is set,
          // and that first result may arrive before the scan response that carries the name.
          { services: [BLE_SERVICE_UUID], allowDuplicates: true, scanMode: SCAN_MODE_LOW_LATENCY },
          (r: ScanResult) => {
            if ((r.localName ?? r.device.name) === name) finish(r.device.deviceId);
          },
        )
        .catch((e: unknown) => finish(null, e));
    });
  }

  async function chooseWeb(name: string): Promise<string> {
    const known = webPicked.get(name);
    if (known) return known;
    try {
      const d = await ble.requestDevice({ services: [BLE_SERVICE_UUID], name });
      webPicked.set(name, d.deviceId);
      return d.deviceId;
    } catch (e) {
      // Cancelled chooser, or no tap to open it (a background retry): only the user can fix it, so do not loop.
      throw new BleLinkError("not-found", true, isUserCancel(e) ? "device chooser cancelled" : String(e));
    }
  }

  return {
    async initialize() {
      try {
        // neverForLocation: Android 12+ scans without the location permission (the manifest declares the same flag).
        await ble.initialize({ androidNeverForLocation: true });
      } catch (e) {
        throw new BleLinkError("unavailable", true, String(e));
      }
    },

    async find(name, timeoutMs) {
      if (platform === "web") return chooseWeb(name);
      if (!(await ble.isEnabled())) throw new BleLinkError("bluetooth-off", false);
      const v = opts.androidVersion;
      if (platform === "android" && v != null && v <= LAST_ANDROID_NEEDING_LOCATION && !(await ble.isLocationEnabled())) {
        throw new BleLinkError("location-off", false);
      }
      return scanNative(name, timeoutMs);
    },

    async connect(handle, onDisconnect, timeoutMs) {
      await ble.connect(handle, () => onDisconnect(), { timeout: timeoutMs });
      // Best effort: 40 packets/s also flow at the default interval (several notifications per connection event).
      if (platform === "android") await ble.requestConnectionPriority(handle, CONNECTION_PRIORITY_HIGH).catch(noop);
    },

    read: (handle, characteristic) => ble.read(handle, BLE_SERVICE_UUID, characteristic),
    write: (handle, characteristic, value) => ble.write(handle, BLE_SERVICE_UUID, characteristic, value),
    startNotifications: (handle, characteristic, onValue) => ble.startNotifications(handle, BLE_SERVICE_UUID, characteristic, onValue),
    disconnect: (handle) => ble.disconnect(handle),
  };
}

/** Loads the plugin and Capacitor on first use and returns the client for this platform. */
export async function loadCapacitorBleClient(): Promise<BleClientLike> {
  const [{ BleClient }, { Capacitor }] = await Promise.all([import("@capacitor-community/bluetooth-le"), import("@capacitor/core")]);
  const p = Capacitor.getPlatform();
  const androidVersion = typeof navigator !== "undefined" ? androidMajorVersion(navigator.userAgent) : null;
  return createCapacitorBleClient(BleClient, p === "android" || p === "ios" ? p : "web", { androidVersion });
}
