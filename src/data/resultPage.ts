import { COLLECTIBLES, nextCollectible, type Collectible } from "./analytics";
import { fmtDayMonth, fmtPct } from "./format";
import type { Session } from "./schema";
import type { ChartBar } from "../components/BarChart";

/** What this round's stars led to: the thing just reached, or how far the next one is. */
export function starNews(total: number, gained: number): { got: Collectible | null; next: Collectible | null; have: number; left: number } {
  const next = nextCollectible(total);
  return {
    got: COLLECTIBLES.find((c) => c.stars > total - gained && c.stars <= total) ?? null,
    next,
    have: total,
    left: next ? next.stars - total : 0,
  };
}

/** The last five rounds of this child and game up to this one. Real-device rounds are never put beside demo or example ones. */
export function recentRounds(all: Session[], s: Session): Session[] {
  const real = s.source === "device";
  return all
    .filter((x) => x.childId === s.childId && x.game === s.game && (x.source === "device") === real && x.startedAt <= s.startedAt)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .slice(-5);
}

const SOURCE = { device: "อุปกรณ์จริง", demo: "โหมดสาธิต", sample: "ข้อมูลตัวอย่าง" } as const;

/** Mean nasal % while saying oral words, one bar a round. It shows the numbers and draws no conclusion from them. */
export function nasalBars(rounds: Session[], s: Session): ChartBar[] {
  return rounds.map((x) => {
    const now = x.id === s.id;
    const label = now ? "รอบนี้" : fmtDayMonth(new Date(x.startedAt));
    return {
      key: x.id,
      label,
      value: x.meanNasalOral,
      tone: now ? "current" : x.source === "sample" ? "sample" : "past",
      tip: `${label}: ${x.meanNasalOral === null ? "ไม่มีข้อมูล" : fmtPct(x.meanNasalOral)} (${SOURCE[x.source]})`,
    };
  });
}

/** Top of the chart: a multiple of 20 with some room over the highest bar and the plan's line. */
export function chartTop(values: (number | null)[], limit: number): number {
  const high = Math.max(limit, ...values.map((v) => v ?? 0));
  return Math.min(100, Math.ceil((high + 4) / 20) * 20);
}
