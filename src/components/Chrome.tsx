import { POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import { Icon } from "./Icon";

export function Disclaimer({ compact = false }: { compact?: boolean }) {
  return (
    <footer className={`disclaimer${compact ? " disclaimer--compact" : ""}`}>
      <p>
        <strong>{POSITIONING}</strong>
      </p>
      <p>{VALIDATION_NOTE}</p>
      {compact ? null : (
        <p>
          {/* หน้าอธิบายแบบไฟล์เดียวใน public/ สำหรับผู้ใหญ่ (มีภาพเคลื่อนไหว) */}
          <a className="disclaimer__link" href="how-it-works.html">
            หลักการทำงานของเครื่องและที่มาของเกม
          </a>
        </p>
      )}
    </footer>
  );
}

/** The adult notice (decision 13): the fixed sentence first, then the two required statements. Never inside a child's scene. */
export function AdultNotice({ className }: { className: string }) {
  return (
    <p className={className}>
      <strong>{RESEARCH_NOTE}</strong> · {POSITIONING} · {VALIDATION_NOTE} ·{" "}
      <a className="disclaimer__link" href="how-it-works.html">
        หลักการทำงานของเครื่อง
      </a>
    </p>
  );
}

/** Summary row of every "for the adult" drawer: one short title, what is inside, and a chevron. */
export function CareSummary({ title = "สำหรับผู้ดูแล", sub }: { title?: string; sub: string }) {
  return (
    <summary className="care__summary">
      <span className="care__icon" aria-hidden="true">
        <Icon name="user" size={18} />
      </span>
      <span className="care__text">
        <strong>{title}</strong>
        <small>{sub}</small>
      </span>
      <span className="care__chev" aria-hidden="true">
        <Icon name="next" size={18} />
      </span>
    </summary>
  );
}
