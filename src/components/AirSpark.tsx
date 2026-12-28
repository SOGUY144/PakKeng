import { useEffect, useRef } from "react";
import { useReducedMotion } from "../lib/hooks";
import { SPARK_MS, sparkPath, type AirPoint } from "../signal/demoPanel";
import { mockSource } from "../signal/mock";

const W = 300;
const H = 60;

/** The simulated nasal airflow of the last 3 seconds. `off` = why there is no line. Drawn outside React, 10 times a second. */
export function AirSpark({ off }: { off: string | null }) {
  const line = useRef<SVGPathElement>(null);
  const reduced = useReducedMotion();
  const blank = off !== null;

  useEffect(() => {
    if (blank) return undefined;
    const read = { points: [] as AirPoint[], cursor: Infinity };
    const draw = () => {
      const now = performance.now();
      const batch = mockSource.samplesSince(read.cursor);
      read.cursor = batch.next;
      for (const s of batch.samples) read.points.push({ t: s.t, v: s.airflow ?? null });
      read.points = read.points.filter((p) => p.t >= now - SPARK_MS);
      line.current?.setAttribute("d", sparkPath(read.points, now, W, H));
    };
    const id = setInterval(draw, reduced ? 1000 : 100);
    return () => clearInterval(id);
  }, [blank, reduced]);

  return (
    <div className="air-spark">
      {blank ? (
        <span>{off}</span>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="กราฟลมออกจมูกที่จำลอง 3 วินาทีล่าสุด">
          <path ref={line} />
        </svg>
      )}
    </div>
  );
}
