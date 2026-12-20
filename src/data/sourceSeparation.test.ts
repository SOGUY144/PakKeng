import { describe, expect, it } from "vitest";
import { childSessions, practiceSecToday, reviewStatus, starsBySource, totalStars, viewSource, weeklyBuckets } from "./analytics";
import { trendSessions } from "./report";
import { createSeed } from "./seed";
import type { DemoDB, Session } from "./schema";
import { practiceDaysThisWeek } from "./todayPath";

/**
 * Requirement (a): seeded sample history, the labelled demo (simulated signal) and real-device practice are three
 * different things. A chart, a count or a star total shows one of them, never an average or a sum of two.
 * These tests were written first and failed on the code at 6426d6c (see the report).
 */

// Thursday 6 Nov 2026, 10:00 local time
const NOW = new Date(2026, 10, 6, 10, 0, 0);
const day = (d: number, h = 9) => new Date(2026, 10, d, h).toISOString();

let seq = 0;
function session(over: Partial<Session>): Session {
  seq += 1;
  return {
    id: `x${seq}`,
    childId: "C-014",
    source: "demo",
    startedAt: day(6),
    durationSec: 120,
    game: "runner",
    rounds: 1,
    words: [],
    level: 1,
    oralThreshold: 70,
    gateThreshold: 40,
    attempts: 10,
    passed: 5,
    meanNasalOral: 30,
    gate: null,
    balloon: null,
    frog: null,
    call: null,
    choice: null,
    stars: 1,
    endedEarly: false,
    ...over,
  };
}

const sampleMon = () => session({ source: "sample", startedAt: day(3), attempts: 30, passed: 10, meanNasalOral: 40, stars: 10 });
const sampleTue = () => session({ source: "sample", startedAt: day(4), attempts: 30, passed: 10, meanNasalOral: 40, stars: 10 });
const demoWed = () => session({ source: "demo", startedAt: day(5), attempts: 20, passed: 4, meanNasalOral: 35, stars: 5 });
const deviceThu = () => session({ source: "device", startedAt: day(6, 8), attempts: 10, passed: 9, meanNasalOral: 20, stars: 7 });

describe("weekly charts never blend sources", () => {
  it("a week with sample and device rounds charts only the device rounds", () => {
    const wk = weeklyBuckets([sampleMon(), sampleTue(), deviceThu()], NOW).at(-1)!;
    expect(wk.source).toBe("device");
    expect(wk.practiceDays).toBe(1);
    expect(wk.sessions).toBe(1);
    expect(wk.attempts).toBe(10);
    expect(wk.passed).toBe(9);
    expect(wk.nasalOral).toBe(20);
  });

  it("demo (simulated signal) and device rounds are never averaged together; either can be asked for", () => {
    const all = [demoWed(), deviceThu()];
    expect(weeklyBuckets(all, NOW).at(-1)!.nasalOral).toBe(20);
    const demo = weeklyBuckets(all, NOW, 8, "demo").at(-1)!;
    expect(demo).toMatchObject({ source: "demo", practiceDays: 1, attempts: 20, passed: 4, nasalOral: 35 });
    const sample = weeklyBuckets(all, NOW, 8, "sample").at(-1)!;
    expect(sample).toMatchObject({ source: "sample", practiceDays: 0, sessions: 0, nasalOral: null });
  });

  it("only sample history (a fresh demo browser) still charts the sample series, as before", () => {
    const wk = weeklyBuckets([sampleMon(), sampleTue()], NOW).at(-1)!;
    expect(wk).toMatchObject({ source: "sample", practiceDays: 2, attempts: 60, passed: 20, nasalOral: 40 });
  });

  it("which source a view shows: real device first, then the labelled demo, then sample; none when empty", () => {
    expect(viewSource([sampleMon(), demoWed(), deviceThu()])).toBe("device");
    expect(viewSource([sampleMon(), demoWed()])).toBe("demo");
    expect(viewSource([sampleMon()])).toBe("sample");
    expect(viewSource([])).toBeNull();
    expect(weeklyBuckets([], NOW).at(-1)!.source).toBeNull();
  });

  it("the dashboard view of a seeded child after one device round shows that round only, not the seeded weeks", () => {
    const d = createSeed(NOW);
    const withDevice: DemoDB = { ...d, sessions: [...d.sessions, deviceThu()] };
    const weeks = weeklyBuckets(childSessions(withDevice, "C-014"), NOW);
    expect(weeks.slice(0, -1).every((w) => w.sessions === 0 && w.nasalOral === null)).toBe(true);
    expect(weeks.at(-1)).toMatchObject({ source: "device", practiceDays: 1, nasalOral: 20 });
    // the review rules then honestly say "not enough data" instead of judging a mix of sample and real rounds
    expect(reviewStatus(weeks, withDevice.children[0].plan).overall).toBe("insufficient");
  });
});

describe("session lists", () => {
  it("can be asked for one source; without one they list every round (each row carries its own source label)", () => {
    const d = createSeed(NOW);
    const withPlay: DemoDB = { ...d, sessions: [...d.sessions, demoWed(), deviceThu()] };
    expect(childSessions(withPlay, "C-014", "device").map((s) => s.source)).toEqual(["device"]);
    expect(childSessions(withPlay, "C-014", "demo").map((s) => s.source)).toEqual(["demo"]);
    expect(childSessions(withPlay, "C-014", "sample").every((s) => s.source === "sample")).toBe(true);
    const all = childSessions(withPlay, "C-014");
    expect(new Set(all.map((s) => s.source))).toEqual(new Set(["sample", "demo", "device"]));
    expect(all.map((s) => s.startedAt)).toEqual([...all.map((s) => s.startedAt)].sort());
  });

  it("a round's trend in the PDF report uses rounds of the same source only", () => {
    const a = sampleMon();
    const b = demoWed();
    const c = deviceThu();
    const d2 = session({ source: "device", startedAt: day(6, 9) });
    expect(trendSessions([a, b, c, d2], d2, 8).map((s) => s.id)).toEqual([c.id, d2.id]);
    expect(trendSessions([a, b, c, d2], b, 8).map((s) => s.id)).toEqual([b.id]);
  });
});

describe("practice-day counts", () => {
  it("count the days of one source: sample days never add to days of real play", () => {
    expect(practiceDaysThisWeek([sampleMon(), sampleTue(), demoWed()], NOW)).toBe(1);
    expect(practiceDaysThisWeek([sampleMon(), sampleTue(), demoWed(), deviceThu()], NOW)).toBe(1);
    expect(practiceDaysThisWeek([sampleMon(), sampleTue(), demoWed()], NOW, undefined, "sample")).toBe(2);
  });

  it("a fresh demo browser (sample only) still shows the sample days, as before", () => {
    expect(practiceDaysThisWeek([sampleMon(), sampleTue()], NOW)).toBe(2);
  });

  it("today's practice time is of one source too", () => {
    const d = createSeed(NOW);
    const withPlay: DemoDB = { ...d, sessions: [...d.sessions, session({ source: "demo", startedAt: day(6, 8), durationSec: 300 }), deviceThu()] };
    expect(practiceSecToday(withPlay, "C-014", NOW)).toBe(120);
    expect(practiceSecToday(withPlay, "C-014", NOW, "demo")).toBe(300);
  });
});

describe("stars", () => {
  it("are kept per source: sample stars, demo stars and device stars are never summed into one total", () => {
    const d = createSeed(NOW);
    const child = d.children.find((c) => c.id === "C-014")!;
    const withPlay: DemoDB = { ...d, sessions: [...d.sessions, demoWed(), deviceThu()] };
    expect(starsBySource(withPlay, child)).toEqual({ sample: child.sampleStars, demo: 5, device: 7 });
    expect(totalStars(withPlay, child, "device")).toBe(7);
    expect(totalStars(withPlay, child, "demo")).toBe(5);
    // without a source: the view source (device here), not 48 + 5 + 7
    expect(totalStars(withPlay, child)).toBe(7);
    expect(totalStars(d, child)).toBe(child.sampleStars);
  });
});
