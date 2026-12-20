import { describe, expect, it } from "vitest";
import { createCollection } from "./collection";
import { memoryStorage } from "./kv";

interface Row {
  id: string;
  n: number;
}
const isRow = (x: unknown): x is Row => !!x && typeof (x as Row).id === "string" && typeof (x as Row).n === "number";
const KEY = "t:rows:v1";
const NOW = new Date("2026-12-20T03:00:00.000Z");
const open = (storage: ReturnType<typeof memoryStorage> | null) => createCollection<Row>({ key: KEY, version: 1, storage, isItem: isRow, now: () => NOW });

describe("a stored table", () => {
  it("survives a reload and never stores the same id twice", () => {
    const s = memoryStorage();
    const a = open(s);
    expect(a.insert({ id: "r1", n: 1 })).toBe("added");
    expect(a.insert({ id: "r1", n: 99 })).toBe("duplicate");
    expect(a.all()).toEqual([{ id: "r1", n: 1 }]);
    expect(open(s).all()).toEqual([{ id: "r1", n: 1 }]);
  });

  it("an unreadable value is copied aside first, then the table starts empty and writable", () => {
    const s = memoryStorage({ [KEY]: "{broken" });
    const t = open(s);
    expect(t.status()).toMatchObject({ readOnly: false, problem: { kind: "corrupt", backupKey: `${KEY}:corrupt:${NOW.toISOString()}` } });
    expect(s.getItem(`${KEY}:corrupt:${NOW.toISOString()}`)).toBe("{broken");
    t.insert({ id: "r1", n: 1 });
    expect(JSON.parse(s.getItem(KEY)!).items).toHaveLength(1);
  });

  it("an unreadable value that cannot be copied aside is never overwritten (memory only, said so)", () => {
    const s = memoryStorage({ [KEY]: "{broken" }, { failWrites: true });
    const t = open(s);
    t.insert({ id: "r1", n: 1 });
    expect(t.all()).toHaveLength(1);
    expect(t.status()).toMatchObject({ readOnly: true, persisted: false, problem: { kind: "corrupt", backupKey: null } });
    expect(s.getItem(KEY)).toBe("{broken");
  });

  it("a value written by a newer version is left alone", () => {
    const newer = JSON.stringify({ version: 2, items: [{ id: "x", n: 1 }] });
    const s = memoryStorage({ [KEY]: newer });
    const t = open(s);
    expect(t.status().problem).toMatchObject({ kind: "newer-version", found: 2 });
    t.insert({ id: "r2", n: 2 });
    expect(s.getItem(KEY)).toBe(newer);
  });

  it("rows that fail validation are kept aside and written back as they were", () => {
    const s = memoryStorage({ [KEY]: JSON.stringify({ version: 1, items: [{ id: "ok", n: 1 }, { id: 7 }, "junk"] }) });
    const t = open(s);
    expect(t.all()).toEqual([{ id: "ok", n: 1 }]);
    expect(t.invalid()).toEqual([{ id: 7 }, "junk"]);
    expect(t.status().problem).toMatchObject({ kind: "invalid-entries", count: 2 });
    t.insert({ id: "r2", n: 2 });
    expect(JSON.parse(s.getItem(KEY)!).invalid).toEqual([{ id: 7 }, "junk"]);
  });

  it("a full storage keeps the data in memory, reports it, and recovers on the next successful write", () => {
    const s = memoryStorage({}, { quotaChars: 80 });
    const t = open(s);
    t.insert({ id: "r1", n: 1 });
    expect(t.status().persisted).toBe(true);
    t.insert({ id: "r2-with-a-very-long-id-that-does-not-fit-in-the-quota", n: 2 });
    expect(t.all()).toHaveLength(2);
    expect(t.status()).toMatchObject({ persisted: false, problem: { kind: "write-failed" } });
    t.removeWhere((r) => r.id !== "r1");
    expect(t.status()).toMatchObject({ persisted: true, problem: null });
  });

  it("no storage at all: works in memory and says nothing is kept", () => {
    const t = open(null);
    t.insert({ id: "r1", n: 1 });
    expect(t.all()).toHaveLength(1);
    expect(t.status()).toMatchObject({ persisted: false, readOnly: true, problem: { kind: "unavailable" } });
  });

  it("reload() picks up what another tab wrote, without writing", () => {
    const s = memoryStorage();
    const a = open(s);
    const b = open(s);
    a.insert({ id: "r1", n: 1 });
    expect(b.all()).toHaveLength(0);
    let heard = 0;
    b.subscribe(() => (heard += 1));
    b.reload();
    expect(b.all()).toHaveLength(1);
    expect(heard).toBe(1);
  });

  it("update and put change one row by id", () => {
    const t = open(memoryStorage());
    t.insert({ id: "r1", n: 1 });
    expect(t.update("r1", (r) => ({ ...r, n: 5 }))).toEqual({ id: "r1", n: 5 });
    expect(t.update("nope", (r) => r)).toBeUndefined();
    expect(t.put({ id: "r1", n: 6 })).toBe("updated");
    expect(t.put({ id: "r2", n: 1 })).toBe("added");
    expect(t.all()).toEqual([{ id: "r1", n: 6 }, { id: "r2", n: 1 }]);
  });
});
