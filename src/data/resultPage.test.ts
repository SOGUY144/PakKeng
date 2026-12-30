import { describe, expect, it } from "vitest";
import { chartTop, nasalBars, recentRounds, starNews } from "./resultPage";
import type { Session } from "./schema";

const round = (id: string, over: Partial<Session> = {}): Session =>
  ({ id, childId: "C-014", source: "demo", startedAt: `2026-12-${id}T09:00:00.000Z`, game: "kick", meanNasalOral: 25, stars: 5, ...over }) as Session;

describe("starNews — what the stars of this round led to", () => {
  it("counts towards the next thing", () => {
    expect(starNews(53, 5)).toMatchObject({ got: null, next: { id: "scarf" }, have: 53, left: 7 });
  });
  it("names the thing this round reached", () => {
    expect(starNews(60, 5).got?.id).toBe("scarf");
    expect(starNews(64, 5).got?.id).toBe("scarf");
    expect(starNews(65, 5).got).toBeNull();
  });
  it("a round without stars never unlocks anything", () => {
    expect(starNews(60, 0).got).toBeNull();
  });
  it("has no next thing once all are there", () => {
    expect(starNews(130, 5)).toMatchObject({ next: null, left: 0 });
  });
});

describe("recentRounds — the last five of this game up to this round", () => {
  const s = round("20");
  it("leaves out later rounds, other games and other children", () => {
    const all = [round("21"), s, round("18", { game: "frog" }), round("17", { childId: "C-001" }), round("16")];
    expect(recentRounds(all, s).map((x) => x.id)).toEqual(["16", "20"]);
  });
  it("keeps at most five", () => {
    const all = ["10", "11", "12", "13", "14", "15"].map((id) => round(id));
    expect(recentRounds([...all, s], s)).toHaveLength(5);
  });
  it("never mixes a real device with the demo or the examples", () => {
    const device = round("19", { source: "device" });
    const sample = round("18", { source: "sample" });
    expect(recentRounds([sample, device, s], s).map((x) => x.id)).toEqual(["18", "20"]);
    expect(recentRounds([sample, round("17"), device], device).map((x) => x.id)).toEqual(["19"]);
  });
});

describe("nasalBars", () => {
  const s = round("20", { meanNasalOral: 24.6 });
  it("marks this round, the examples, and a round without a value", () => {
    const bars = nasalBars([round("17", { source: "sample" }), round("18", { meanNasalOral: null }), s], s);
    expect(bars.map((b) => b.tone)).toEqual(["sample", "past", "current"]);
    expect(bars[2].label).toBe("รอบนี้");
    expect(bars[1].value).toBeNull();
    expect(bars[1].tip).toContain("ไม่มีข้อมูล");
    expect(bars[0].tip).toContain("ข้อมูลตัวอย่าง");
  });
  it("never says better or worse", () => {
    expect(nasalBars([s], s).map((b) => b.tip).join()).not.toMatch(/ดีขึ้น|แย่|ผิด|ผ่าน/);
  });
});

describe("chartTop", () => {
  it("leaves room over the highest bar and the plan's line, and stays within 100", () => {
    expect(chartTop([28, 33], 30)).toBe(40);
    expect(chartTop([null], 30)).toBe(40);
    expect(chartTop([58], 30)).toBe(80);
    expect(chartTop([98], 30)).toBe(100);
  });
});
