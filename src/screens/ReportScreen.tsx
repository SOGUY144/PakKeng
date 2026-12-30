import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BarChart, type ChartBar } from "../components/BarChart";
import { Icon } from "../components/Icon";
import { childSessions, reviewStatus, type RuleState, type WeekBucket } from "../data/analytics";
import { RESONANCE_LABEL } from "../data/callWords";
import { GAME_NAME, POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import { fmtDayMonth, fmtDuration, fmtPct, fmtRange, fmtTime } from "../data/format";
import { isMeasured } from "../data/listenRound";
import { fmtThaiDate, gameRows, reportKpis, reportTitle, reportWeeks, speechRows, trendSessions } from "../data/report";
import { GAME_LABEL, LEVEL_LABEL, type Session } from "../data/schema";
import { findChild, useDB } from "../data/store";
import { navigate, reportTarget } from "../lib/router";
import "../styles/report.css";

const SOURCE_LABEL: Record<Session["source"], string> = { sample: "ข้อมูลตัวอย่าง", demo: "โหมดสาธิต (สัญญาณจำลอง)", device: "อุปกรณ์จริง (ESP32)" };
const SOURCE_SHORT: Record<Session["source"], string> = { sample: "ตัวอย่าง", demo: "โหมดสาธิต", device: "อุปกรณ์จริง" };
const RULE_BADGE: Record<RuleState, string> = { flag: "ควรทบทวน", clear: "ไม่มีแจ้งเตือน", insufficient: "ข้อมูลยังไม่พอ" };
const PAGES = 2;

const HOW_TO_READ = (
  <ul className="rp-read">
    <li>“ครั้ง” คือช่วงเสียงที่เครื่องจับได้ ไม่ใช่จำนวนคำที่พูดถูก เพราะเครื่องไม่รู้จำคำ</li>
    <li>คำด้านปากไม่ได้แปลว่ายิ่งต่ำยิ่งดี และคำนาสิกควรมีเสียงออกจมูก</li>
    <li>ค่าเหล่านี้ใช้ประกอบกับการฟังของนักแก้ไขการพูด</li>
  </ul>
);
/** The A4 sheet on screen, in CSS px (210 × 297 mm at 96 dpi). */
const SHEET_W = 794;

function weekBars(weeks: WeekBucket[], pick: (w: WeekBucket) => number | null): ChartBar[] {
  return weeks.map((w, i) => {
    const v = pick(w);
    return {
      key: String(w.index),
      label: `ส.${w.index}`,
      value: v,
      tone: i === weeks.length - 1 ? "current" : "past",
      tip: `ส.${w.index} (${fmtRange(w.start, w.end)}): ${v === null ? "ไม่มีข้อมูล" : `ออกจมูก ${fmtPct(v)}`}`,
    };
  });
}

/** How much the sheets shrink to fit a narrow screen (1 = paper size). Printing ignores it. */
function useFit() {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setFit(Math.min(1, (el.clientWidth - 32) / SHEET_W));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, fit] as const;
}

/** One A4 sheet: the same head and foot on both pages. */
function Sheet({ s, page, children }: { s: Session; page: number; children: ReactNode }) {
  return (
    <div className="rp-fit">
      <section className="rp-sheet" aria-label={`หน้า ${page} จาก ${PAGES}`}>
        <header className="rp-head">
          <p>
            <b>{GAME_NAME}</b> บันทึกการฝึกที่บ้าน
          </p>
          <p>
            {page > 1 ? <span>{`${s.childId} รอบวันที่ ${fmtThaiDate(new Date(s.startedAt))}`}</span> : null}
            หน้า {page} จาก {PAGES}
          </p>
        </header>
        <div className="rp-body">{children}</div>
        <footer className="rp-foot">
          <strong>{RESEARCH_NOTE}</strong> {POSITIONING} {VALIDATION_NOTE}
        </footer>
      </section>
    </div>
  );
}

function Section({ title, aside, grow, children }: { title: string; aside?: string; grow?: boolean; children: ReactNode }) {
  return (
    <section className={`rp-sec${grow ? " rp-sec--grow" : ""}`}>
      <h2>
        {title}
        {aside ? <small>{aside}</small> : null}
      </h2>
      {children}
    </section>
  );
}

/** One main number with its bar; the upright mark is the plan. */
function Measure({ title, value, unit, share, mark, line, tone }: { title: string; value: string; unit: string; share: number | null; mark?: number; line: string; tone: "oral" | "nasal" }) {
  return (
    <div className={`rp-meas rp-meas--${tone}`}>
      <h2>{title}</h2>
      <p className="rp-meas__value">
        <b className={share === null ? "is-none" : undefined}>{value}</b> {unit}
      </p>
      <div className="rp-meas__bar" aria-hidden="true">
        {share !== null ? <i style={{ width: `${Math.min(100, share)}%` }} /> : null}
        {mark !== undefined ? <u style={{ left: `${mark}%` }} /> : null}
      </div>
      <p>{line}</p>
    </div>
  );
}

/**
 * รายงานรอบฝึกรายครั้ง (A4 สองหน้า): หน้า 1 คือรอบนี้และที่จดของนักแก้ไขการพูด หน้า 2 เทียบกับรอบก่อน ๆ
 * เปิดจากปุ่ม PDF ในประวัติของแดชบอร์ด (แท็บใหม่) แล้วเปิดหน้าต่างพิมพ์ / บันทึกเป็น PDF ของเบราว์เซอร์ให้เอง
 * จอแคบ: กระดาษย่อพอดีจอ กดขยายอ่านได้ · ข้อมูลทั้งหมดมาจากรอบที่บันทึกในเบราว์เซอร์นี้ ไม่มีการส่งออกไปที่ไหน
 */
export function ReportScreen() {
  const db = useDB();
  const target = useMemo(() => reportTarget(), []);
  const s = target.id ? db.sessions.find((x) => x.id === target.id) ?? null : null;
  const printed = useRef(false);
  const [viewer, fit] = useFit();
  const [large, setLarge] = useState(false);

  useEffect(() => {
    if (!s) return;
    document.title = reportTitle(s);
    if (!target.print || printed.current) return;
    // wait for the Thai fonts and the charts' first layout, then open the browser's print / save-as-PDF dialog once
    // (a cancelled run — e.g. React re-running effects — leaves it to the next run)
    const off = new AbortController();
    void document.fonts.ready
      .then(() => new Promise((r) => setTimeout(r, 700)))
      .then(() => {
        if (off.signal.aborted || printed.current) return;
        printed.current = true;
        window.print();
      });
    return () => off.abort();
  }, [s, target.print]);

  if (!s) {
    return (
      <div className="rp-viewer" ref={viewer}>
        <div className="rp-missing">
          <h1>ไม่พบรอบฝึกนี้ในเบราว์เซอร์นี้</h1>
          <p>รายงานสร้างจากข้อมูลที่เก็บในเบราว์เซอร์เครื่องนี้เท่านั้น อาจถูกลบหรือรีเซ็ตไปแล้ว</p>
          <button type="button" className="rp-save" onClick={() => navigate("dashboard")}>
            กลับหน้าครู
          </button>
        </div>
      </div>
    );
  }

  const child = findChild(db, s.childId);
  const d = new Date(s.startedAt);
  const k = reportKpis(s);
  const measured = isMeasured(s);
  const all = childSessions(db, s.childId);
  // this round on top, then the ones before it
  const trend = trendSessions(all, s, 7).reverse();
  const weeks = reportWeeks(all, s);
  const review = reviewStatus(weeks, child.plan);
  const oralCeiling = 100 - s.oralThreshold;
  // the friends who turned round already have their own number and word table
  const rows = [...speechRows(s), ...gameRows(s).filter((r) => !(s.call && r.label === "เพื่อนที่ได้ยิน"))];
  // a round with much to list explains its numbers on page 2, so page 1 keeps room for the clinician's notes
  const crowded = measured && rows.length + (s.call?.words.length ?? 0) > 7;
  const none = "ไม่มีค่า";

  return (
    <div className={`rp-viewer${large ? " is-large" : ""}`} ref={viewer} style={{ "--fit": large ? 1 : fit } as CSSProperties}>
      <div className="rp-toolbar">
        <button type="button" className="rp-back" onClick={() => navigate("dashboard")}>
          <Icon name="back" size={20} /> กลับหน้าครู
        </button>
        <div className="rp-toolbar__text">
          <p>รายงานรอบฝึก {PAGES} หน้า</p>
          <p>ในหน้าต่างพิมพ์ ให้เลือกปลายทางเป็น “บันทึกเป็น PDF”</p>
        </div>
        {fit < 1 ? (
          <button type="button" className="rp-back rp-zoom" aria-pressed={large} onClick={() => setLarge((v) => !v)}>
            {large ? "ย่อพอดีจอ" : "ขยายอ่าน"}
          </button>
        ) : null}
        <button type="button" className="rp-save" onClick={() => window.print()}>
          <Icon name="save" size={20} /> บันทึกเป็น PDF
        </button>
      </div>

      {/* ---------- page 1: this round, and the clinician's own notes ---------- */}
      <Sheet s={s} page={1}>
        <div className="rp-who">
          <h1>{s.childId}</h1>
          <p>
            {fmtThaiDate(d)} เวลา {fmtTime(d)}
          </p>
        </div>
        <dl className="rp-facts">
          <div>
            <dt>เกม</dt>
            <dd>
              {GAME_LABEL[s.game]}
              {s.gate ? " และเปิดประตู" : ""}
            </dd>
          </div>
          <div>
            <dt>เวลาฝึก</dt>
            <dd>
              {fmtDuration(s.durationSec)}
              {s.rounds > 1 ? ` (${s.rounds} รอบย่อย)` : ""}
            </dd>
          </div>
          {measured ? (
            <div>
              <dt>
                คำที่ฝึก ด่าน {s.level} {LEVEL_LABEL[s.level]}
              </dt>
              <dd>{s.words.join(" ") || "ไม่ได้บันทึกคำ"}</dd>
            </div>
          ) : null}
          <div>
            <dt>แหล่งสัญญาณ</dt>
            <dd>{SOURCE_LABEL[s.source]}</dd>
          </div>
        </dl>

        {/* a listening round measured nothing: no thresholds and no empty values that look like a bad result */}
        {measured ? (
          <div className="rp-three">
            <Measure
              title="เสียงออกจมูก คำด้านปาก"
              value={k.oralNasal === null ? none : fmtPct(k.oralNasal)}
              unit={k.oralNasal === null ? "" : "เฉลี่ย"}
              share={k.oralNasal}
              mark={oralCeiling}
              line={`ขีดคือแผน ไม่เกิน ${oralCeiling}%`}
              tone="nasal"
            />
            <Measure
              title="เสียงออกจมูก คำนาสิก"
              value={k.nasalNasal === null ? none : fmtPct(k.nasalNasal)}
              unit={k.nasalNasal === null ? "" : "เฉลี่ย"}
              share={k.nasalNasal}
              mark={s.gateThreshold}
              line={k.nasalNasal === null ? "รอบนี้ไม่มีค่าของคำนาสิก" : `ขีดคือแผน ควรถึง ${s.gateThreshold}%`}
              tone="nasal"
            />
            {s.call ? (
              <div className="rp-meas">
                <h2>เพื่อนหันมาหา</h2>
                <p className="rp-meas__value">
                  <b>{s.call.heard}</b> จาก {s.call.target} ตัว
                </p>
                <p>เกมนี้ไม่ใช้เกณฑ์ เพื่อนหันมาเมื่อเครื่องจับเสียงของเด็กได้ ไม่ใช่เพราะรู้จำคำ</p>
              </div>
            ) : (
              <Measure
                title="ออกปากถึงเกณฑ์"
                value={k.passRate === null ? none : fmtPct(k.passRate)}
                unit={k.passRate === null ? "" : `${s.passed} จาก ${s.attempts} ครั้ง`}
                share={k.passRate}
                line={`เกณฑ์คือออกปากอย่างน้อย ${s.oralThreshold}%`}
                tone="oral"
              />
            )}
          </div>
        ) : null}

        {s.call ? (
          <Section title="ทีละคำ">
            <table className="rp-table">
              <thead>
                <tr>
                  <th scope="col">คำ</th>
                  <th scope="col">ชนิดคำ</th>
                  <th scope="col" className="num">
                    ฟังตัวอย่าง
                    <br />
                    (ครั้ง)
                  </th>
                  <th scope="col" className="num">
                    ลองพูด
                    <br />
                    (ครั้ง)
                  </th>
                  <th scope="col" className="num">
                    สัญญาณใช้ได้
                    <br />
                    (ครั้ง)
                  </th>
                  <th scope="col" className="num">
                    ออกจมูก
                    <br />
                    เฉลี่ย
                  </th>
                  <th scope="col" className="num">
                    เพื่อน
                  </th>
                </tr>
              </thead>
              <tbody>
                {s.call.words.map((w) => (
                  <tr key={w.id}>
                    <th scope="row">{w.word}</th>
                    <td>{RESONANCE_LABEL[w.resonance]}</td>
                    <td className="num">{w.listens}</td>
                    <td className="num">{w.attempts}</td>
                    <td className="num">{w.usable}</td>
                    <td className="num">{w.meanNasal === null ? none : <span className="rp-nasal">{fmtPct(w.meanNasal)}</span>}</td>
                    <td className="num">{w.heard ? "หันมาแล้ว" : w.skipped ? "ข้าม" : "ยังไม่หันมา"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        ) : null}

        <Section title="รอบนี้ทำอะไรบ้าง">
          <table className="rp-table rp-table--rows">
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{r.value}</td>
                  <td>{r.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        {crowded ? null : (
          <Section title="อ่านตัวเลขอย่างไร">
            {measured ? HOW_TO_READ : <p className="rp-read">รอบนี้เป็นเกมฟังแล้วแตะ แอปไม่ได้วัดเสียงของเด็ก จึงนับเป็นวันที่ฝึกเท่านั้น ไม่มีค่าให้แปลผล</p>}
          </Section>
        )}

        <Section title="บันทึกของนักแก้ไขการพูด" grow>
          {/* as many writing lines as the page has room for */}
          <div className="rp-lines" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} />
            ))}
          </div>
          <div className="rp-sign">
            <span>ลงชื่อ</span>
            <span>วันที่</span>
          </div>
        </Section>
      </Sheet>

      {/* ---------- page 2: this round next to the ones before it ---------- */}
      <Sheet s={s} page={2}>
        <h1 className="rp-title">เทียบกับรอบก่อน ๆ</h1>

        <Section title={trend.length > 1 ? `${trend.length} รอบล่าสุด` : "รอบล่าสุด"}>
          <table className="rp-table">
            <thead>
              <tr>
                <th scope="col">วันที่</th>
                <th scope="col">เกม</th>
                <th scope="col" className="num">
                  ลองพูด
                  <br />
                  (ครั้ง)
                </th>
                <th scope="col" className="num">
                  ออกจมูก
                  <br />
                  คำด้านปาก
                </th>
                <th scope="col" className="num">
                  ออกจมูก
                  <br />
                  คำนาสิก
                </th>
                <th scope="col" className="num">
                  ออกปาก
                  <br />
                  ถึงเกณฑ์
                </th>
                <th scope="col" className="num">
                  ที่มา
                </th>
              </tr>
            </thead>
            <tbody>
              {trend.map((x) => {
                const xk = reportKpis(x);
                const xd = new Date(x.startedAt);
                const me = x.id === s.id;
                const pct = (v: number | null, tone: string) => (v === null ? "ไม่มี" : <span className={tone}>{fmtPct(v)}</span>);
                return (
                  <tr key={x.id} className={me ? "is-this" : undefined}>
                    <td>
                      {fmtDayMonth(xd)} {fmtTime(xd)}
                      {me ? " รอบนี้" : ""}
                    </td>
                    <td>{GAME_LABEL[x.game]}</td>
                    <td className="num">{isMeasured(x) ? xk.tries : "ไม่วัด"}</td>
                    <td className="num">{pct(xk.oralNasal, "rp-nasal")}</td>
                    <td className="num">{pct(xk.nasalNasal, "rp-nasal")}</td>
                    <td className="num">{pct(xk.passRate, "rp-oral")}</td>
                    <td className="num">{SOURCE_SHORT[x.source]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>

        <Section title="เสียงออกจมูกแต่ละสัปดาห์ (%)" aside="ส.8 คือ 7 วันจนถึงวันของรอบนี้">
          <div className="rp-charts">
            {(
              [
                ["คำด้านปาก", `ไม่เกิน ${oralCeiling}%`, oralCeiling, (w: WeekBucket) => w.nasalOral],
                ["คำนาสิก", `ควรถึง ${s.gateThreshold}%`, s.gateThreshold, (w: WeekBucket) => w.nasalNasal],
              ] as const
            ).map(([name, plan, line, pick]) => (
              <figure key={name}>
                <figcaption>
                  <b>{name}</b> เส้นประคือแผน {plan}
                </figcaption>
                <BarChart
                  bars={weekBars(weeks, pick)}
                  max={60}
                  unit="%"
                  color="nasal"
                  refLine={{ value: line }}
                  ariaLabel={`ค่าออกจมูกรายสัปดาห์ ${name} ของ ${s.childId}`}
                  valueLabels="inside"
                  formatValue={(v) => String(Math.round(v))}
                  height={166}
                />
              </figure>
            ))}
          </div>
        </Section>

        <Section title="กฎแจ้งเตือน (เดโม)" aside="กฎตัวอย่าง ควรปรับร่วมกับนักแก้ไขการพูด ใช้แผนปัจจุบัน">
          <table className="rp-table rp-table--rules">
            <tbody>
              {review.rules.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{r.title}</th>
                  <td>{r.detail}</td>
                  <td className="num">
                    <span className={`rp-badge rp-badge--${r.state}`}>{RULE_BADGE[r.state]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title={crowded ? "อ่านตัวเลขอย่างไร และข้อมูลมาจากไหน" : "ข้อมูลในรายงานนี้มาจากไหน"}>
          {crowded ? HOW_TO_READ : null}
          <p className="rp-read">
            ใช้รหัสเด็กแทนชื่อจริง ไม่เก็บเสียงดิบ ข้อมูลอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น ตาราง กราฟ และกฎแจ้งเตือนใช้เฉพาะรอบที่มาจากแหล่งเดียวกับรอบนี้ คือ{SOURCE_LABEL[s.source]}
          </p>
        </Section>
      </Sheet>
    </div>
  );
}
