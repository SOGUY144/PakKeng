import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { frameQuality } from "./quality";
import { SignalProcessor } from "./SignalProcessor";
import { parseReading, WebSocketSignalSource } from "./WebSocketSignalSource";

/** A stand-in for the browser WebSocket: the test opens, closes and sends messages by hand. */
class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  closed = false;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.onclose?.();
  }
  open() {
    this.onopen?.();
  }
  send(data: string) {
    this.onmessage?.({ data });
  }
  /** The link is lost (device reset, Wi-Fi dropped): the browser fires close. */
  drop() {
    this.close();
  }
}

const last = () => FakeSocket.all[FakeSocket.all.length - 1];
const MSG = '{"nasalPercent":31.5,"speechDetected":true,"nasalDb":-30.2,"oralDb":-22.0,"clip":false}';

/** A live device: one message every 25 ms for `ms` (an open link that stays silent is now treated as lost). */
function stream(ms: number) {
  for (let t = 0; t < ms; t += 25) {
    last().send(MSG);
    vi.advanceTimersByTime(25);
  }
}

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("parseReading — the exact text the firmware sends", () => {
  it("reads a full message", () => {
    expect(parseReading(MSG)).toEqual({ nasalPercent: 31.5, speechDetected: true, nasalDb: -30.2, oralDb: -22, clip: false });
  });

  it("reads a dead channel as -Infinity", () => {
    const r = parseReading('{"nasalPercent":100.0,"speechDetected":false,"nasalDb":-41.3,"oralDb":null,"clip":false}');
    expect(r?.oralDb).toBe(-Infinity);
    expect(r?.nasalDb).toBe(-41.3);
    expect(r && frameQuality(r).channels).toBe("oral-missing");
  });

  it("the firmware's lowest number (-150 dBFS) also counts as a missing mic", () => {
    const r = parseReading('{"nasalPercent":0.0,"speechDetected":false,"nasalDb":-150.0,"oralDb":-60.2,"clip":false}');
    expect(r && frameQuality(r).channels).toBe("nasal-missing");
  });
});

describe("WebSocketSignalSource", () => {
  it("connects and keeps the latest reading", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    expect(src.connection()).toBe("connecting");
    last().open();
    expect(src.connection()).toBe("connected");
    last().send(MSG);
    expect(src.latest()?.nasalPercent).toBe(31.5);
  });

  it("after a drop: clears the old reading, reports disconnected, and reconnects by itself", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    last().send(MSG);
    last().drop();
    expect(src.connection()).toBe("disconnected");
    expect(src.latest()).toBeNull();
    expect(FakeSocket.all).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
    // still "disconnected" while it retries: the adult keeps seeing the fix tip, no flicker to "connecting"
    expect(src.connection()).toBe("disconnected");
    last().open();
    expect(src.connection()).toBe("connected");
    expect(src.latest()).toBeNull(); // a new message is needed after reconnecting
  });

  it("waits longer after each failed try (1, 2, 4, then every 5 s)", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().drop(); // device is off: the first try fails
    const waits = [1000, 2000, 4000, 5000, 5000];
    for (const wait of waits) {
      const before = FakeSocket.all.length;
      vi.advanceTimersByTime(wait - 1);
      expect(FakeSocket.all).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all).toHaveLength(before + 1);
      last().drop();
    }
  });

  it("starts the waits over after a good connection", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().drop();
    vi.advanceTimersByTime(1000);
    last().drop();
    vi.advanceTimersByTime(2000);
    last().open();
    last().drop();
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(4);
  });

  it("stop() ends the retries", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    last().drop();
    src.stop();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(src.connection()).toBe("disconnected");
  });

  it("gives up on a try that has not opened after 4 s (wrong or sleeping address) and tries again", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    vi.advanceTimersByTime(3999);
    expect(src.connection()).toBe("connecting");
    vi.advanceTimersByTime(1);
    expect(last().closed).toBe(true);
    expect(src.connection()).toBe("disconnected");
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
    last().open();
    stream(10_000); // an open link is never cut by the open timer
    expect(last().closed).toBe(false);
    expect(src.connection()).toBe("connected");
  });

  it("an error then close retries once", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    last().onerror?.();
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
    last().open();
    stream(10_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("start() while waiting to retry does not open a second link", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().drop();
    src.start();
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("an address the browser refuses (e.g. ws:// on an https page) does not retry", () => {
    vi.stubGlobal(
      "WebSocket",
      class {
        constructor() {
          throw new Error("SecurityError");
        }
      },
    );
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    expect(src.connection()).toBe("disconnected");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores a late message or close from a socket it has already replaced", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    const first = last();
    first.open();
    first.drop();
    vi.advanceTimersByTime(1000);
    const second = last();
    second.open();
    first.send(MSG); // the old socket must not feed the game
    expect(src.latest()).toBeNull();
    first.onclose?.(); // nor change the link state
    expect(src.connection()).toBe("connected");
  });
});

const V2 = (seq: number, extra = "") =>
  `{"nasalPercent":30,"speechDetected":true,"nasalDb":-30,"oralDb":-22,"nasalRms":0.01,"oralRms":0.03,"seq":${seq},"deviceId":"PK-1A2B3C","fw":"0.3.0","deviceMs":${seq * 25}${extra}}`;

describe("WebSocketSignalSource — every packet is kept for the game (protocol v2)", () => {
  it("hands out every message once, in order, however many arrive between two frames", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    const cursor = src.samplesSince(Infinity).next;
    for (let i = 0; i < 5; i++) last().send(V2(i));
    const b = src.samplesSince(cursor);
    expect(b.samples.map((s) => s.seq)).toEqual([0, 1, 2, 3, 4]);
    expect(src.samplesSince(b.next).samples).toEqual([]);
    expect(src.latest()?.seq).toBe(4);
  });

  it("nothing from before a drop can be read after it", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    const cursor = src.samplesSince(Infinity).next;
    last().send(V2(0));
    last().drop();
    vi.advanceTimersByTime(1000);
    last().open();
    last().send(V2(1));
    expect(src.samplesSince(cursor).samples.map((s) => s.seq)).toEqual([1]);
  });

  it("computes nasalPercent from the RMS pair (25%), not the device's 30", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    last().send(V2(0));
    expect(src.latest()?.nasalPercent).toBeCloseTo(25, 10);
  });

  it("remembers who the device is (for stamping records); unknown until a packet says", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    expect(src.identity()).toEqual({ deviceId: null, fw: null });
    last().open();
    last().send(MSG); // v1 firmware: no identity
    expect(src.identity()).toEqual({ deviceId: null, fw: null });
    last().send(V2(0));
    expect(src.identity()).toEqual({ deviceId: "PK-1A2B3C", fw: "0.3.0" });
    last().drop(); // still the last device seen on this link
    expect(src.identity()).toEqual({ deviceId: "PK-1A2B3C", fw: "0.3.0" });
  });

  it("an airflow unit announced once applies to the later packets of the same connection", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    last().send(V2(0, ',"airflow":4,"airflowUnit":"ml/s"'));
    last().send(V2(1, ',"airflow":6'));
    expect(src.latest()).toMatchObject({ airflow: 6, airflowUnit: "ml/s" });
    last().drop();
    vi.advanceTimersByTime(1000);
    last().open();
    last().send(V2(2, ',"airflow":6'));
    expect(src.latest()?.airflowUnit).toBeUndefined(); // a new connection must announce again
  });

  it("counts packets lost on the way from gaps in seq", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    for (const seq of [10, 11, 14, 15, 17]) last().send(V2(seq));
    expect(src.linkStats()).toEqual({ received: 5, lost: 3 });
  });
});

describe("WebSocketSignalSource — a link that stays open but sends nothing is a lost link", () => {
  it("no packet for 1.5 s → disconnected, socket closed, and it reconnects with the usual waits", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    last().send(MSG);
    vi.advanceTimersByTime(1499);
    expect(src.connection()).toBe("connected");
    vi.advanceTimersByTime(1);
    expect(src.connection()).toBe("disconnected");
    expect(src.latest()).toBeNull();
    expect(last().closed).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("a steady 40 Hz stream never trips it", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    for (let i = 0; i < 400; i++) {
      last().send(MSG);
      vi.advanceTimersByTime(25);
    }
    expect(src.connection()).toBe("connected");
    expect(FakeSocket.all).toHaveLength(1);
  });

  it("the wait is a setting", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81", { noDataMs: 3000 });
    src.start();
    last().open();
    vi.advanceTimersByTime(2999);
    expect(src.connection()).toBe("connected");
    vi.advanceTimersByTime(1);
    expect(src.connection()).toBe("disconnected");
  });

  it("does not wait for the hung socket to finish closing, and ignores its late close", () => {
    class HungSocket extends FakeSocket {
      close() {
        this.closed = true; // the browser has not fired close yet (TCP still hanging)
      }
    }
    vi.stubGlobal("WebSocket", HungSocket);
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    const hung = last();
    hung.open();
    vi.advanceTimersByTime(1500);
    expect(src.connection()).toBe("disconnected");
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
    last().open();
    hung.onclose?.(); // finally closes
    expect(src.connection()).toBe("connected");
  });

  it("a device that opens but never sends is retried with growing waits (1, 2, 4 s), not every second forever", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    for (const wait of [1000, 2000, 4000]) {
      last().open();
      vi.advanceTimersByTime(1500); // silent: given up
      const before = FakeSocket.all.length;
      vi.advanceTimersByTime(wait - 1);
      expect(FakeSocket.all).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all).toHaveLength(before + 1);
    }
  });

  it("a link that worked and then went quiet retries after 1 s (the waits start over)", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().drop();
    vi.advanceTimersByTime(1000);
    last().drop();
    vi.advanceTimersByTime(2000);
    last().open();
    last().send(MSG);
    vi.advanceTimersByTime(1500);
    expect(src.connection()).toBe("disconnected");
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(4);
  });

  it("the game's frame goes invalid within 300 ms of the last packet — long before the link is called lost", () => {
    let clock = 0;
    const src = new WebSocketSignalSource("ws://192.168.4.1:81", { now: () => clock });
    const proc = new SignalProcessor();
    src.start();
    last().open();
    last().send(MSG);
    const step = (ms: number) => {
      vi.advanceTimersByTime(ms);
      clock += ms;
      return proc.step(src.latest(), src.connection(), clock);
    };
    expect(step(100).valid).toBe(true);
    const f = step(250); // 350 ms after the last packet
    expect(f.valid).toBe(false);
    expect(f.status).toBe("stale");
    expect(f.speaking).toBe(false);
    expect(step(1200).status).toBe("disconnected"); // 1550 ms
  });

  it("stop() also stops the watch", () => {
    const src = new WebSocketSignalSource("ws://192.168.4.1:81");
    src.start();
    last().open();
    src.stop();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
