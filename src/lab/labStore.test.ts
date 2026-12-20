import { describe, expect, it } from "vitest";
import { createLabStore } from "./labStore";
import { addTake, createSession, DEFAULT_CONFIG } from "./protocol";
import { LAB_STORAGE_KEY, serializeSession, type KeyValueStore } from "./storage";

function kv(initial: Record<string, string> = {}, failWrites = false): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      if (failWrites) throw new Error("full");
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

const fresh = () => createSession("T01", DEFAULT_CONFIG, new Date("2026-12-20T10:00:00Z"), "s1");

describe("lab store — memory first, mirrored to its own localStorage key", () => {
  it("picks up a session saved earlier on this device", () => {
    const store = createLabStore(kv({ [LAB_STORAGE_KEY]: serializeSession(fresh()) }));
    expect(store.get().session?.id).toBe("s1");
  });

  it("saves every change and tells listeners", () => {
    const backing = kv();
    const store = createLabStore(backing);
    let calls = 0;
    store.subscribe(() => calls++);
    store.set(fresh());
    store.update((s) => addTake(s, { id: "t", fitting: 1, step: 1, startedAt: "x", durationMs: 1, source: "demo", deviceId: null, fw: null, missedPackets: null, rows: [] }));
    expect(calls).toBe(2);
    expect(store.get().saved).toBe(true);
    expect(backing.data[LAB_STORAGE_KEY]).toContain('"id":"t"');
  });

  it("keeps working in memory when the browser storage is full, and says so", () => {
    const store = createLabStore(kv({}, true));
    store.set(fresh());
    expect(store.get().session?.id).toBe("s1");
    expect(store.get().saved).toBe(false);
  });

  it("clear empties memory and the lab key, leaving child data alone", () => {
    const backing = kv({ "nasal-trainer-demo:v1": "child" });
    const store = createLabStore(backing);
    store.set(fresh());
    store.clear();
    expect(store.get().session).toBeNull();
    expect(backing.data).toEqual({ "nasal-trainer-demo:v1": "child" });
  });

  it("update does nothing before a session exists", () => {
    const store = createLabStore(kv());
    store.update(() => fresh());
    expect(store.get().session).toBeNull();
  });
});
