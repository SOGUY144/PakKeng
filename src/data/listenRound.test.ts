import { afterEach, describe, expect, it } from "vitest";
import { reviewStatus, weeklyBuckets } from "./analytics";
import { sessionsCsv } from "./csv";
import { buildListenRound, isMeasured, saveListenRound } from "./listenRound";
import { loadCore } from "./migrations/core";
import { CORE_KEY } from "./migrations/core";
import { gameRows, reportKpis, trendSessions } from "./report";
import { attemptsOnDay, starsFor, totalAttempts, type RewardDB } from "./rewards";
import type { Child, Session } from "./schema";
import { createSeed } from "./seed";
import { getDB, resetAllDemoData } from "./store";
import { practiceDaysThisWeek, todayPath } from "./todayPath";

const NOW = new Date(2026, 11, 17, 10, 0, 0); // a Thursday
const seed = createSeed(NOW);
const child: Child = { ...seed.children[0], sampleStars: 0 };

const listen = (at: Date, over: Partial<Parameters<typeof buildListenRound>[0]> = {}) => buildListenRound({ child, source: "device", startedAt: at.toISOString(), practiceMs: 95_400, endedEarly: false, ...over });
/** A round that measured: 10 tries at `nasal` %. */
const spoken = (at: Date, nasal = 40): Session => ({ ...listen(at), id: `m-${at.getTime()}`, game: "runner", measured: undefined, attempts: 10, passed: 2, usableAttempts: 10, meanNasalOral: nasal, deviceId: "pk-1", stars: 3 });
const db = (sessions: Session[]): RewardDB => ({ version: 2, seededAt: NOW.toISOString(), activeChildId: child.id, children: [child], sessions, calibrations: {}, lesson: [] });
const day = (d: number, h = 9) => new Date(2026, 11, d, h);

describe("decision 9: the listening game is a practice day, never a try", () => {
  it("counts as a practice day this week, also when it is the only thing done that day", () => {
    expect(practiceDaysThisWeek([spoken(day(15)), listen(day(17))], NOW, child.id)).toBe(2);
    expect(practiceDaysThisWeek([spoken(day(17)), listen(day(17, 11))], NOW, child.id)).toBe(1);
  });

  it("is not a step on today's path, and not a try for rewards or stars", () => {
    const sessions = [listen(NOW), listen(day(17, 8))];
    expect(todayPath({ dailyMinutes: 15, sessions, calibratedToday: false, now: NOW, childId: child.id })).toMatchObject({ played: 0, extra: 0, starsToday: 0 });
    expect(totalAttempts(db(sessions), child.id, "device")).toBe(0);
    expect(attemptsOnDay(db(sessions), child.id, "device", "2026-12-17")).toBe(0);
    expect(starsFor(db(sessions), child, "device")).toBe(0);
  });
});

describe("its record can never pass for a measurement", () => {
  it("says so itself: no tries, no means, no device, no words", () => {
    expect(listen(NOW)).toMatchObject({
      game: "listen",
      measured: false,
      attempts: 0,
      passed: 0,
      usableAttempts: 0,
      meanNasalOral: null,
      gate: null,
      stars: 0,
      words: [],
      deviceId: null,
      fw: null,
      durationSec: 95,
      source: "device",
    });
    expect(isMeasured(listen(NOW))).toBe(false);
    expect(isMeasured(spoken(NOW))).toBe(true);
  });

  it("keeps the source it was played on, so demo play never shows as device play", () => {
    expect(listen(NOW, { source: "demo" }).source).toBe("demo");
    expect(practiceDaysThisWeek([listen(NOW, { source: "demo" })], NOW, child.id, "device")).toBe(0);
  });

  it("leaves the week's averages and pass rate exactly as they were", () => {
    const week = (s: Session[]) => weeklyBuckets(s, NOW).at(-1)!;
    const before = week([spoken(day(15)), spoken(day(16), 20)]);
    const after = week([spoken(day(15)), spoken(day(16), 20), listen(day(17))]);
    expect(after).toMatchObject({ attempts: before.attempts, passed: before.passed, nasalOral: before.nasalOral, practiceDays: 3, measuredDays: 2 });
  });

  it("a listening day never helps a thin week become 'enough data' for the plan review", () => {
    const thin = [0, 1, 2, 3].flatMap((w) => [spoken(new Date(2026, 11, 16 - 7 * w, 9), 60)]);
    const padded = [...thin, ...[0, 1, 2, 3].map((w) => listen(new Date(2026, 11, 15 - 7 * w, 9)))];
    expect(reviewStatus(weeklyBuckets(padded, NOW), child.plan).rules[0].state).toBe("insufficient");
  });

  it("the CSV has a column for it, and the report says it was not measured", () => {
    const csv = sessionsCsv([listen(NOW), spoken(day(16))]).slice(1).split("\r\n");
    const col = csv[0].split(",").indexOf("measured");
    expect(col).toBeGreaterThan(0);
    expect(csv[1].split(",")[col]).toBe("true");
    expect(csv[2].split(",")[col]).toBe("false");
    expect(gameRows(listen(NOW))[0]).toMatchObject({ label: "การวัดเสียง", value: "ไม่วัดค่า" });
    expect(reportKpis(listen(NOW))).toEqual({ tries: 0, usable: 0, passRate: null, oralNasal: null, nasalNasal: null });
  });

  it("stays out of another round's trend in the report", () => {
    const s = spoken(day(17));
    expect(trendSessions([spoken(day(15)), listen(day(16)), s], s).map((x) => x.game)).toEqual(["runner", "runner"]);
  });
});

describe("saving", () => {
  afterEach(() => resetAllDemoData());

  it("saves once per start time and survives a reload", () => {
    const args = { child, source: "demo" as const, startedAt: NOW.toISOString(), practiceMs: 30_000, endedEarly: true };
    saveListenRound(args);
    saveListenRound(args);
    const mine = getDB().sessions.filter((s) => s.game === "listen");
    expect(mine).toHaveLength(1);
    const text = JSON.stringify(getDB());
    const kv = { getItem: (k: string) => (k === CORE_KEY ? text : null), setItem: () => {}, removeItem: () => {} };
    expect(loadCore(kv, NOW).db.sessions.filter((s) => s.game === "listen")).toEqual(mine);
  });
});

describe("a listening round in the CSV export", () => {
  it("has empty cells for thresholds and tries: nothing was judged and nothing was measured", () => {
    const child = getDB().children[0];
    const s = buildListenRound({ child, source: "demo", startedAt: "2026-12-20T01:00:00.000Z", practiceMs: 60_000, endedEarly: false });
    const [head, row] = sessionsCsv([s]).replace("\uFEFF", "").trim().split("\r\n").map((l) => l.split(","));
    const cell = (h: string) => row[head.indexOf(h)];
    for (const h of ["oral_threshold", "gate_threshold", "attempts", "passed", "usable_attempts", "mean_nasal_oral"]) expect([h, cell(h)]).toEqual([h, ""]);
    expect(cell("measured")).toBe("false");
    expect(cell("duration_sec")).toBe("60");
  });
});
