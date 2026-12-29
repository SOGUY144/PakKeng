import type { ReactNode } from "react";
import hum from "../assets/air/hum.svg";
import lipsClosed from "../assets/air/lips-closed.svg";
import lipsOpen from "../assets/air/lips-open.svg";
import papa from "../assets/air/papa.svg";
import quiet from "../assets/air/quiet.svg";
import smile from "../assets/air/smile.svg";
import { Icon } from "./Icon";

/**
 * Still 2D pictures of what to do with the mouth. มมม and ปาปา look inside the head like an X-ray: orange air leaves through
 * the nose, blue air through the mouth. They are examples to copy; nothing in them comes from the device.
 */
const PICTURES = { quiet, hum, papa, smile };

/** The big round picture beside the bunny. The ring around it is the time left (share 1 → 0; null = no ring). */
export function AirCircle({ picture, share = null, tone = "calm", count = null, badge = null, hint = null, label, children }: { picture: keyof typeof PICTURES | null; share?: number | null; tone?: "calm" | "listen"; count?: number | null; badge?: "speaker" | "mic" | null; hint?: string | null; label: string; children?: ReactNode }) {
  return (
    <div className={`air-circle air-circle--${tone}`} role="img" aria-label={label}>
      <span className="air-circle__tail" />
      <span className="air-circle__disc">{picture ? <img src={PICTURES[picture]} alt="" draggable={false} /> : children}</span>
      {share !== null ? (
        <svg className="air-circle__ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle className="air-circle__track" cx="50" cy="50" r="47" />
          <circle className="air-circle__left" cx="50" cy="50" r="47" pathLength="100" strokeDasharray={`${Math.max(0, Math.min(1, share)) * 100} 100`} />
        </svg>
      ) : null}
      {count !== null ? <span className="air-circle__count">{count}</span> : null}
      {badge ? (
        <span className={`air-circle__count air-circle__badge air-circle__badge--${badge}`}>
          <Icon name={badge} size={48} />
        </span>
      ) : null}
      {hint ? <span className="air-circle__hint">{hint}</span> : null}
    </div>
  );
}

/** ปา starts with the lips together, then they open. */
export function LipsPair() {
  return (
    <div className="lips-pair" role="img" aria-label="ปิดปากก่อน แล้วอ้าปาก">
      <span>
        <img src={lipsClosed} alt="" draggable={false} />
        ปิดปาก
      </span>
      <Icon name="next" size={22} />
      <span>
        <img src={lipsOpen} alt="" draggable={false} />
        อ้าปาก
      </span>
    </div>
  );
}
