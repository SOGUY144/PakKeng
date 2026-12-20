import type { ConnectionState, SignalSource } from "../types";
import { loadCapacitorBleClient } from "./capacitorBleClient";
import { BleLinkError, type BleClientLike, type BleProblem } from "./client";
import {
  BLE_COMMAND_CHAR_UUID,
  BLE_DATA_CHAR_UUID,
  BLE_INFO_CHAR_UUID,
  decodeInfo,
  decodePacket,
  encodeCommand,
  PACKET_VERSION,
  SeqTracker,
  toReading,
  type BleCommand,
  type BleDeviceInfo,
  type BlePacket,
  type BleReading,
} from "./packet";
import type { Pairing } from "./pairing";

export { BleLinkError, type BleClientLike, type BleProblem } from "./client";

export interface BleTiming {
  /** Waits between reconnect tries: 1, 2, 4, 8, then every 10 s. */
  retryMs: readonly number[];
  /** Connected but no valid packet for this long = stalled link (40 Hz → 60 packets missed). */
  watchdogMs: number;
  scanMs: number;
  connectMs: number;
  /** Extra time allowed on top of the client's own timeouts, and the limit for one read/subscribe. */
  stepMs: number;
}

export const BLE_TIMING: BleTiming = { retryMs: [1000, 2000, 4000, 8000, 10000], watchdogMs: 1500, scanMs: 8000, connectMs: 6000, stepMs: 4000 };

export interface BleSourceOptions {
  /** From the QR code (see pairing.ts). The source connects to this device only. */
  pairing: Pairing;
  /** A client, or a loader called once on first start. Default: the Capacitor plugin, loaded lazily. */
  client?: BleClientLike | (() => Promise<BleClientLike>);
  /** Receipt clock for SignalSample.t (default performance.now). */
  now?: () => number;
  timing?: Partial<BleTiming>;
}

/** A sample as the games read it: canonical reading + receipt time. */
export type BleSample = BleReading & { t: number };

export interface BleLinkStats {
  /** Successful connections. */
  connects: number;
  /** Links lost after connecting (device disconnect or watchdog). */
  drops: number;
  received: number;
  /** Packets missing from seq gaps (within one connection). */
  lost: number;
  /** Duplicate or out-of-order packets dropped. */
  stale: number;
  /** Notifications that were not a valid v1 packet. */
  badPackets: number;
}

function noop(): void {}

/** Rejects with a non-fatal BleLinkError if `p` has not settled within `ms`. */
function within<T>(p: Promise<T>, ms: number, problem: BleProblem): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BleLinkError(problem, false, `timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => {
    if (timer !== null) clearTimeout(timer);
  });
}

/**
 * ESP32 over Bluetooth Low Energy (protocol: docs/BLE_PROTOCOL.md, bytes: packet.ts).
 * Same contract as WebSocketSignalSource: latest() / connection() / subscribe() / start() / stop().
 *
 * - connects only to the paired device (scan by service + name, then the ID read from the device must match)
 * - reconnects by itself with backoff; while waiting the state is "disconnected" and problem() says why
 * - watchdog: connected but no valid packet for 1.5 s → treated as a drop
 * - never keeps a sample from before a drop: every non-connected state clears it, and callbacks from an old link are ignored
 * - counts lost packets from seq gaps (stats())
 */
export class BleSignalSource implements SignalSource {
  readonly kind = "ble" as const;
  readonly pairing: Pairing;
  private readonly source: BleClientLike | (() => Promise<BleClientLike>);
  private client: BleClientLike | null = null;
  private clientLoad: Promise<BleClientLike> | null = null;
  private initialized = false;
  private readonly now: () => number;
  private readonly timing: BleTiming;

  private sample: BleSample | null = null;
  private packet: BlePacket | null = null;
  private info: BleDeviceInfo | null = null;
  private conn: ConnectionState = "disconnected";
  private prob: BleProblem | null = null;
  private listeners = new Set<() => void>();

  /** start() was called and stop() (or a fatal problem) was not: keep the link up. */
  private wanted = false;
  /** Link generation: bumped on every new attempt, drop and stop. Callbacks carrying an older value are ignored. */
  private gen = 0;
  private handle: string | null = null;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private tracker = new SeqTracker();
  private counts = { connects: 0, drops: 0, badPackets: 0 };

  constructor(opts: BleSourceOptions) {
    this.pairing = opts.pairing;
    this.source = opts.client ?? loadCapacitorBleClient;
    this.now = opts.now ?? (() => performance.now());
    this.timing = { ...BLE_TIMING, ...opts.timing };
  }

  latest(): BleSample | null {
    return this.sample;
  }

  /** The last valid packet as sent (includes wire-only flags such as hangover). Cleared with the sample. */
  latestPacket(): BlePacket | null {
    return this.packet;
  }

  connection(): ConnectionState {
    return this.conn;
  }

  problem(): BleProblem | null {
    return this.prob;
  }

  /** Info read from the device on this connection (null while not connected). */
  deviceInfo(): BleDeviceInfo | null {
    return this.info;
  }

  stats(): BleLinkStats {
    const { received, lost, stale } = this.tracker;
    return { ...this.counts, received, lost, stale };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Starts (and keeps) the link. On the web (Chrome) the first call must come from a tap: the browser
   * only shows its device chooser inside a user gesture.
   */
  start(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.retries = 0;
    this.prob = null;
    void this.attempt();
  }

  stop(): void {
    this.wanted = false;
    this.gen++;
    this.clearTimers();
    this.closeLink();
    this.prob = null;
    this.setConn("disconnected");
  }

  /** Sends one command (docs/BLE_PROTOCOL.md § commands). false when not connected or the write failed. */
  async command(cmd: BleCommand): Promise<boolean> {
    const bytes = encodeCommand(cmd);
    const client = this.client;
    const handle = this.handle;
    if (this.conn !== "connected" || !client || !handle) return false;
    try {
      await within(client.write(handle, BLE_COMMAND_CHAR_UUID, new DataView(bytes.buffer)), this.timing.stepMs, "link");
      return true;
    } catch {
      return false;
    }
  }

  /** Reads the info block again (e.g. the new noise floor after "relearn-noise-floor"). */
  async refreshInfo(): Promise<boolean> {
    const client = this.client;
    const handle = this.handle;
    const gen = this.gen;
    if (this.conn !== "connected" || !client || !handle) return false;
    try {
      const info = decodeInfo(await within(client.read(handle, BLE_INFO_CHAR_UUID), this.timing.stepMs, "link"));
      if (gen !== this.gen || !info || info.deviceId !== this.pairing.id) return false;
      this.info = info;
      return true;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------------------------------------

  /** One shared load, even if stop()/start() overlap it; a failed load is tried again on the next attempt. */
  private getClient(): Promise<BleClientLike> {
    if (!this.clientLoad) {
      const source = this.source;
      this.clientLoad =
        typeof source === "function"
          ? source().then(
              (c) => (this.client = c),
              (e: unknown) => {
                this.clientLoad = null;
                throw new BleLinkError("unavailable", true, String(e));
              },
            )
          : Promise.resolve((this.client = source));
    }
    return this.clientLoad;
  }

  private async attempt(): Promise<void> {
    const gen = ++this.gen;
    const t = this.timing;
    this.setConn("connecting");
    try {
      const client = await this.getClient();
      if (gen !== this.gen) return;
      if (!this.initialized) {
        try {
          await client.initialize();
        } catch (e) {
          throw e instanceof BleLinkError ? e : new BleLinkError("unavailable", true, String(e));
        }
        if (gen !== this.gen) return;
        this.initialized = true;
      }

      const handle = await within(client.find(this.pairing.name, t.scanMs), t.scanMs + t.stepMs, "not-found");
      if (gen !== this.gen) return;
      if (handle === null) throw new BleLinkError("not-found", false);
      this.handle = handle;

      await within(client.connect(handle, () => this.onLinkLost(gen), t.connectMs), t.connectMs + t.stepMs, "link");
      if (gen !== this.gen) return this.abandon(client, handle);

      const info = decodeInfo(await within(client.read(handle, BLE_INFO_CHAR_UUID), t.stepMs, "link"));
      if (gen !== this.gen) return this.abandon(client, handle);
      if (!info || info.packetVersion !== PACKET_VERSION) throw new BleLinkError("incompatible", true);
      if (info.deviceId !== this.pairing.id) throw new BleLinkError("wrong-device", true, `device says ${info.deviceId}`);
      this.info = info;
      this.tracker.reset();

      await within(
        client.startNotifications(handle, BLE_DATA_CHAR_UUID, (v) => this.onData(gen, v)),
        t.stepMs,
        "link",
      );
      if (gen !== this.gen) return this.abandon(client, handle);

      this.retries = 0;
      this.prob = null;
      this.counts.connects++;
      this.armWatchdog(gen);
      this.setConn("connected");
    } catch (e) {
      if (gen !== this.gen) return; // stopped or superseded meanwhile: nothing to report
      const err = e instanceof BleLinkError ? e : new BleLinkError("link", false, String(e));
      this.failLink(err.problem, err.fatal);
    }
  }

  /** A step finished after stop()/a drop: close that connection unless the current link is using the same handle. */
  private abandon(client: BleClientLike, handle: string): void {
    if (this.handle !== handle) this.safeDisconnect(client, handle);
  }

  private onData(gen: number, value: DataView): void {
    if (gen !== this.gen) return;
    const r = decodePacket(value);
    if (!r.ok) {
      this.counts.badPackets++;
      return;
    }
    this.armWatchdog(gen); // any valid packet (heartbeats too) proves the link is alive
    if (!this.tracker.accept(r.packet.seq).fresh) return;
    this.packet = r.packet;
    const reading = this.info ? toReading(r.packet, this.info) : null;
    this.sample = reading ? { ...reading, t: this.now() } : null;
  }

  private onLinkLost(gen: number): void {
    if (gen !== this.gen) return;
    if (this.conn === "connected") this.counts.drops++;
    this.failLink("lost", false);
  }

  private armWatchdog(gen: number): void {
    if (this.watchdog !== null) clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => {
      this.watchdog = null;
      if (gen !== this.gen) return;
      this.counts.drops++;
      this.failLink("stalled", false);
    }, this.timing.watchdogMs);
  }

  private failLink(problem: BleProblem, fatal: boolean): void {
    this.gen++; // ignore everything the old link still delivers (late packets, its own disconnect callback)
    this.clearTimers();
    this.closeLink();
    this.prob = problem;
    if (fatal) this.wanted = false;
    this.setConn("disconnected");
    if (!fatal) this.scheduleRetry();
  }

  private scheduleRetry(): void {
    if (!this.wanted || this.retryTimer !== null) return;
    const wait = this.timing.retryMs[Math.min(this.retries, this.timing.retryMs.length - 1)];
    this.retries++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.wanted) void this.attempt();
    }, wait);
  }

  private closeLink(): void {
    const handle = this.handle;
    this.handle = null;
    if (handle !== null && this.client) this.safeDisconnect(this.client, handle);
  }

  private safeDisconnect(client: BleClientLike, handle: string): void {
    try {
      client.disconnect(handle).catch(noop);
    } catch {
      // a client that throws synchronously on disconnect: nothing more to do
    }
  }

  private clearTimers(): void {
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    if (this.watchdog !== null) clearTimeout(this.watchdog);
    this.retryTimer = null;
    this.watchdog = null;
  }

  private setConn(c: ConnectionState): void {
    // Nothing from the device survives a non-connected state: the next link starts empty.
    if (c !== "connected") {
      this.sample = null;
      this.packet = null;
      this.info = null;
    }
    this.conn = c;
    for (const l of this.listeners) l();
  }
}
