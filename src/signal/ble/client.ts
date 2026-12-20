/**
 * The seam between BleSignalSource and a Bluetooth stack. The real stack is capacitorBleClient.ts;
 * tests drive the source with a fake, so the reconnect/watchdog logic is checked without hardware.
 */

/**
 * Why the link is down (for the caregiver screen). "Fatal" problems stop the retries until start() is called again.
 * - unavailable   (fatal) no Bluetooth LE here, the plugin is missing, or the permission was refused
 * - bluetooth-off          the phone's Bluetooth is switched off
 * - location-off           Android 11 or older with Location switched off (those phones scan nothing without it)
 * - not-found              the paired device was not seen in the scan (off, flat battery, out of range)
 * - link                   connect / read / subscribe failed (e.g. Android GATT 133) or timed out
 * - lost                   the device disconnected
 * - stalled                connected, but no valid packet for the watchdog time
 * - wrong-device  (fatal) the device's own ID is not the paired ID
 * - incompatible  (fatal) the info block is unreadable or the firmware sends another packet version
 */
export type BleProblem = "unavailable" | "bluetooth-off" | "location-off" | "not-found" | "link" | "lost" | "stalled" | "wrong-device" | "incompatible";

/** A client may throw this to say exactly what went wrong and whether retrying can help. */
export class BleLinkError extends Error {
  readonly problem: BleProblem;
  readonly fatal: boolean;
  constructor(problem: BleProblem, fatal: boolean, message?: string) {
    super(message ?? problem);
    this.name = "BleLinkError";
    this.problem = problem;
    this.fatal = fatal;
  }
}

/**
 * The few Bluetooth operations the source needs, always on the PakKeng service.
 * `handle` is the platform's device handle (Android: MAC address; iOS/web: an opaque identifier).
 */
export interface BleClientLike {
  /** Bluetooth + permissions. Rejects when BLE cannot be used here. */
  initialize(): Promise<void>;
  /** Looks for a device advertising the PakKeng service whose name equals `advertisedName`; null if not seen in time. */
  find(advertisedName: string, timeoutMs: number): Promise<string | null>;
  connect(handle: string, onDisconnect: () => void, timeoutMs: number): Promise<void>;
  read(handle: string, characteristic: string): Promise<DataView>;
  write(handle: string, characteristic: string, value: DataView): Promise<void>;
  startNotifications(handle: string, characteristic: string, onValue: (value: DataView) => void): Promise<void>;
  disconnect(handle: string): Promise<void>;
}
