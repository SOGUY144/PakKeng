import { useRef } from "react";
import { acknowledgeAlert, type AlertRecord } from "../data/alerts";
import { SOURCE_LABEL } from "../data/analytics";
import { fmtDayMonth, fmtTime } from "../data/format";
import { Icon } from "./Icon";

const when = (a: AlertRecord) => {
  const d = new Date(a.at);
  return `${fmtDayMonth(d)} ${fmtTime(d)}`;
};

const MAX_OPEN = 3;

/** On top of a child's page: notes from the lesson “ครูพาพูด” the therapist has not marked as seen (3 newest). */
export function OpenStepBacks({ alerts }: { alerts: readonly AlertRecord[] }) {
  const title = useRef<HTMLHeadingElement>(null);
  if (alerts.length === 0) return null;
  const more = alerts.length - MAX_OPEN;
  return (
    <section className="dash-notes" aria-labelledby="notes-title">
      <h2 id="notes-title" ref={title} tabIndex={-1} className="dash-notes__title">
        <Icon name="info" size={20} /> จากครูพาพูด: มีเรื่องให้ดู {alerts.length} เรื่อง
      </h2>
      <ul>
        {alerts.slice(0, MAX_OPEN).map((a) => (
          <li key={a.id}>
            <p>{a.message}</p>
            <small>
              {when(a)} · {SOURCE_LABEL[a.source]}
            </small>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              aria-label={`ดูแล้ว: เรื่องของ ${when(a)}`}
              onClick={() => {
                acknowledgeAlert(a.id);
                // the row goes away: keep the keyboard here while others are left, else hand it to the tab bar below
                if (alerts.length > 1) title.current?.focus();
                else document.querySelector<HTMLElement>(".dash-tab[aria-selected='true']")?.focus();
              }}
            >
              <Icon name="check" size={16} /> ดูแล้ว
            </button>
          </li>
        ))}
      </ul>
      <p className="dash-notes__fine">{more > 0 ? `อีก ${more} เรื่องอยู่ในแท็บประวัติ · ` : ""}นับจากค่าที่เครื่องวัดกับปุ่มของผู้ใหญ่ ใช้เลือกว่าควรฟังคำไหนก่อน ไม่ใช่การวินิจฉัย</p>
    </section>
  );
}

/** In the history tab: every note kept on this device, seen or not (10 newest). */
export function StepBackHistory({ alerts }: { alerts: readonly AlertRecord[] }) {
  if (alerts.length === 0) return null;
  return (
    <section className="dash-card" aria-labelledby="notes-history">
      <h2 id="notes-history" className="dash-card__title">
        เรื่องจากครูพาพูด
      </h2>
      <p className="dash-card__sub">{alerts.length > 10 ? `10 เรื่องล่าสุดจาก ${alerts.length} เรื่อง` : `${alerts.length} เรื่อง`} · กด “ดูแล้ว” ไม่ลบเรื่องออก</p>
      <ul className="dash-notes__past">
        {alerts.slice(0, 10).map((a) => (
          <li key={a.id}>
            <p>{a.message}</p>
            <small>
              {when(a)} · {SOURCE_LABEL[a.source]} · {a.acknowledgedAt ? "ดูแล้ว" : "ยังไม่ได้ดู"}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}
