import { useId, useRef } from "react";
import { acknowledgeAlert, deviceCheckText, type AlertRecord } from "../data/alerts";
import { SOURCE_LABEL } from "../data/analytics";
import { fmtDayMonth, fmtTime } from "../data/format";
import { Icon, type IconName } from "./Icon";

const when = (a: AlertRecord) => {
  const d = new Date(a.at);
  return `${fmtDayMonth(d)} ${fmtTime(d)}`;
};

const MAX_OPEN = 3;

interface NotesProps {
  alerts: readonly AlertRecord[];
  title: string;
  text: (a: AlertRecord) => string;
}

/** On top of a child's page: what the therapist has not marked as seen (3 newest). */
function OpenNotes({ alerts, title, icon, text, fine }: NotesProps & { icon: IconName; fine: string }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  if (alerts.length === 0) return null;
  const more = alerts.length - MAX_OPEN;
  return (
    <section className="dash-notes" aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1} className="dash-notes__title">
        <Icon name={icon} size={20} /> {title}
      </h2>
      <ul>
        {alerts.slice(0, MAX_OPEN).map((a) => (
          <li key={a.id}>
            <p>{text(a)}</p>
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
                if (alerts.length > 1) heading.current?.focus();
                else document.querySelector<HTMLElement>(".dash-tab[aria-selected='true']")?.focus();
              }}
            >
              <Icon name="check" size={16} /> ดูแล้ว
            </button>
          </li>
        ))}
      </ul>
      <p className="dash-notes__fine">
        {more > 0 ? `อีก ${more} เรื่องอยู่ในแท็บประวัติ · ` : ""}
        {fine}
      </p>
    </section>
  );
}

/** In the history tab: every note kept on this device, seen or not (10 newest). */
function NotesHistory({ alerts, title, text }: NotesProps) {
  const id = useId();
  if (alerts.length === 0) return null;
  return (
    <section className="dash-card" aria-labelledby={id}>
      <h2 id={id} className="dash-card__title">
        {title}
      </h2>
      <p className="dash-card__sub">{alerts.length > 10 ? `10 เรื่องล่าสุดจาก ${alerts.length} เรื่อง` : `${alerts.length} เรื่อง`} · กด “ดูแล้ว” ไม่ลบเรื่องออก</p>
      <ul className="dash-notes__past">
        {alerts.slice(0, 10).map((a) => (
          <li key={a.id}>
            <p>{text(a)}</p>
            <small>
              {when(a)} · {SOURCE_LABEL[a.source]} · {a.acknowledgedAt ? "ดูแล้ว" : "ยังไม่ได้ดู"}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}

const message = (a: AlertRecord) => a.message;

export function OpenStepBacks({ alerts }: { alerts: readonly AlertRecord[] }) {
  return (
    <OpenNotes
      alerts={alerts}
      icon="info"
      title={`จากครูพาพูด: มีเรื่องให้ดู ${alerts.length} เรื่อง`}
      text={message}
      fine="นับจากค่าที่เครื่องวัดกับปุ่มของผู้ใหญ่ ใช้เลือกว่าควรฟังคำไหนก่อน ไม่ใช่การวินิจฉัย"
    />
  );
}

export function StepBackHistory({ alerts }: { alerts: readonly AlertRecord[] }) {
  return <NotesHistory alerts={alerts} title="เรื่องจากครูพาพูด" text={message} />;
}

/** The device was not ready before play, so the app offered the listening game: about the device, never the child. */
export function OpenDeviceChecks({ alerts }: { alerts: readonly AlertRecord[] }) {
  return (
    <OpenNotes
      alerts={alerts}
      icon="mic"
      title={`เรื่องเครื่องหรือสัญญาณ ${alerts.length} เรื่อง`}
      text={deviceCheckText}
      fine="เครื่องยังไม่พร้อมตอนเช็กก่อนเล่น แอปจึงพาไปเกมฟังแล้วแตะที่ไม่วัดเสียง เป็นเรื่องของเครื่อง ไม่ใช่ผลการพูดของเด็ก"
    />
  );
}

export function DeviceCheckHistory({ alerts }: { alerts: readonly AlertRecord[] }) {
  return <NotesHistory alerts={alerts} title="เรื่องเครื่องหรือสัญญาณตอนเช็กก่อนเล่น" text={deviceCheckText} />;
}
