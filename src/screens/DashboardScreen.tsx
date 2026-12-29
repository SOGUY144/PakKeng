import { HapticsSetting } from "../components/HapticsSetting";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { BarChart, type ChartBar } from "../components/BarChart";
import { AdultNotice } from "../components/Chrome";
import { GAME_NAME } from "../data/copy";
import { Icon } from "../components/Icon";
import { DeviceCheckHistory, OpenDeviceChecks, OpenStepBacks, StepBackHistory } from "../components/StepBackNotes";
import { deviceChecksOf, openDeviceChecks, openStepBacks, stepBacksOf, subscribeAlerts } from "../data/alerts";
import { alertsTable } from "../data/local/tables";
import { showToast } from "../lib/toast";
import { childSessions, lastSevenDays, REVIEW_RULES, reviewStatus, SOURCE_LABEL, weeklyBuckets, type ReviewStatus, type RuleState, type WeekBucket } from "../data/analytics";
import { CALL_WORDS, callGroupNasal, RESONANCE_LABEL } from "../data/callWords";
import { lastReady, READY_SOURCE_LABEL } from "../data/deviceReady";
import { isMeasured } from "../data/listenRound";
import { fmtDayMonth, fmtDuration, fmtPct, fmtRange, fmtTime } from "../data/format";
import { lessonTotal, stepValue } from "../data/planForm";
import { PLAN_LIMITS, planToDraft, validatePlan, wordError, type PlanDraft, type PlanErrors } from "../data/plan";
import { GAME_LABEL, LEVEL_LABEL, type Child, type GameId, type Level } from "../data/schema";
import { clearDemoPlays, clearSampleData, findChild, resetAllDemoData, savePlan, setActiveChild, useDB } from "../data/store";
import { navigate, reportHref } from "../lib/router";
import { gameAttemptsOnDay, dayKey, rewardsOf } from "../data/rewards";
import { RenderImg } from "../components/RenderImg";
import { LESSON_LIMITS, lessonPlanOf } from "../data/lessonPlan";
import { LessonWordsField } from "../components/LessonFields";
import { getItem } from "../lesson/words/wordBank";
import { lessonDay, lessonTries, lessonTriesToday } from "../data/lessonToday";
import { roundsFor, todayPath } from "../data/todayPath";
import { useLessonLog } from "./useLessonLog";

const STATE_BADGE: Record<RuleState | "review", { cls: string; text: string }> = {
  review: { cls: "badge--warn", text: "ควรทบทวน" },
  flag: { cls: "badge--warn", text: "ควรทบทวน" },
  insufficient: { cls: "", text: "ข้อมูลยังไม่พอ" },
  clear: { cls: "badge--ok", text: "ไม่มีแจ้งเตือน" },
};

function weekBars(weeks: WeekBucket[], pick: (w: WeekBucket) => number | null, kind: string): ChartBar[] {
  return weeks.map((w, i) => {
    const v = pick(w);
    const last = i === weeks.length - 1;
    return {
      key: String(w.index),
      label: `ส.${w.index}`,
      value: v,
      tone: last ? "current" : "past",
      tip: `ส.${w.index} (${fmtRange(w.start, w.end)}): ${v === null ? "ไม่มีข้อมูล" : `ออกจมูก ${fmtPct(v)}`} · ${kind} · ฝึก ${w.practiceDays} วัน`,
    };
  });
}

function WeekTable({ weeks, pick, caption }: { weeks: WeekBucket[]; pick: (w: WeekBucket) => number | null; caption: string }) {
  return (
    <details className="chart-table">
      <summary>ดูเป็นตาราง</summary>
      <table className="mini-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">สัปดาห์</th>
            <th scope="col">ช่วงวันที่</th>
            <th scope="col">วันที่ฝึก</th>
            <th scope="col">ออกจมูกเฉลี่ย</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.index}>
              <td>ส.{w.index}</td>
              <td>{fmtRange(w.start, w.end)}</td>
              <td>{w.practiceDays}</td>
              <td>{fmtPct(pick(w))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function ConfirmButton({ label, confirmLabel, onConfirm }: { label: string; confirmLabel: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (t.current) clearTimeout(t.current);
  }, []);
  return (
    <button
      type="button"
      className={`btn ${armed ? "btn--danger-ghost" : "btn--secondary"}`}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
          return;
        }
        setArmed(true);
        if (t.current) clearTimeout(t.current);
        t.current = setTimeout(() => setArmed(false), 6000);
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

function WordEditor({
  id,
  label,
  hint,
  placeholder,
  words,
  onChange,
  error,
}: {
  id: string;
  label: string;
  hint: string;
  placeholder: string;
  words: string[];
  onChange: (w: string[]) => void;
  error?: string;
}) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const add = () => {
    const e = words.length >= PLAN_LIMITS.words.max ? `ได้สูงสุด ${PLAN_LIMITS.words.max} คำ` : wordError(text, words);
    if (e) {
      setErr(e);
      return;
    }
    onChange([...words, text.trim()]);
    setText("");
    setErr(null);
  };
  const shown = err ?? error;
  return (
    <fieldset className="field">
      <legend className="field__label">{label}</legend>
      <span id={`${id}-hint`} className="field__hint">
        {hint}
      </span>
      <ul className="chips chips--edit" aria-label={label}>
        {words.map((w) => (
          <li key={w} className="chip chip--edit">
            {w}
            <button type="button" className="chip__remove" aria-label={`ลบคำ ${w}`} onClick={() => onChange(words.filter((x) => x !== w))}>
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}
        {words.length === 0 ? <li className="chip chip--empty">ยังไม่มีคำ</li> : null}
      </ul>
      <div className="words__add">
        <label htmlFor={`${id}-input`} className="sr-only">
          เพิ่มคำใน{label}
        </label>
        <input
          id={`${id}-input`}
          className="input"
          value={text}
          maxLength={PLAN_LIMITS.words.maxLength + 4}
          placeholder={placeholder}
          aria-invalid={shown ? true : undefined}
          aria-describedby={`${id}-hint${shown ? ` ${id}-err` : ""}`}
          onChange={(e) => {
            setText(e.target.value);
            setErr(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn btn--secondary" onClick={add}>
          <Icon name="plus" size={16} /> เพิ่มคำ
        </button>
      </div>
      {shown ? (
        <span id={`${id}-err`} className="field__error" role="alert">
          {shown}
        </span>
      ) : null}
    </fieldset>
  );
}

/** A number with − and + beside it; it can still be typed. */
function NumberField({
  id,
  label,
  hint,
  unit,
  tone,
  value,
  min,
  max,
  error,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  unit: string;
  tone?: "oral" | "nasal";
  value: string;
  min: number;
  max: number;
  error?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="stepper">
      <div className="stepper__text">
        <label htmlFor={id} className="field__label">
          {label}
        </label>
        <span id={`${id}-hint`} className="field__hint">
          {hint}
        </span>
      </div>
      <div className="stepper__ctl">
        <button type="button" className="stepper__btn" aria-label={`ลด${label}`} aria-disabled={value.trim() === String(min)} onClick={() => onChange(stepValue(value, -1, min, max))}>
          <Icon name="minus" size={20} />
        </button>
        <input
          id={id}
          className={`stepper__input${tone ? ` stepper__input--${tone}` : ""}`}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-unit ${id}-hint${error ? ` ${id}-err` : ""}`}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className="stepper__btn" aria-label={`เพิ่ม${label}`} aria-disabled={value.trim() === String(max)} onClick={() => onChange(stepValue(value, 1, min, max))}>
          <Icon name="plus" size={20} />
        </button>
        <span id={`${id}-unit`} className="stepper__unit">
          {unit}
        </span>
      </div>
      {error ? (
        <span id={`${id}-err`} className="field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** Picture of each game on the plan page: the ones that stand on the child's Home island. */
const gamePic = (g: GameId | "gate", species: string) => (["runner", "balloon", "tower", "plane"].includes(g) ? `home-${g}-${species}` : `home-${g}`);

function GameTile({ pic, label, checked, onChange }: { pic: string; label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="game-tile">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="game-tile__pic" aria-hidden="true">
        <RenderImg name={pic} fallback={null} />
      </span>
      <span className="game-tile__name">{label}</span>
    </label>
  );
}

function PlanForm({ child, species }: { child: Child; species: string }) {
  const initial = useMemo(() => planToDraft(child.plan), [child.plan]);
  const [draft, setDraft] = useState<PlanDraft>(initial);
  const [errors, setErrors] = useState<PlanErrors>({});
  const [justSaved, setJustSaved] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const L = PLAN_LIMITS;
  const set = <K extends keyof PlanDraft>(k: K, v: PlanDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    // The message for this field no longer describes what is typed — clear it until the next save.
    setErrors((e) => {
      if (!(k in e)) return e;
      const next = { ...e };
      delete next[k];
      return next;
    });
    setJustSaved(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const res = validatePlan(draft);
    if (!res.ok) {
      setErrors(res.errors);
      // the save bar says it could not save; go to the first field that needs a change
      const form = e.currentTarget as HTMLFormElement;
      requestAnimationFrame(() => {
        const box = form.querySelector(".field__error")?.closest(".stepper, .field");
        (box?.querySelector<HTMLElement>("input") ?? box?.querySelector<HTMLElement>("select:enabled, button"))?.focus({ preventScroll: true });
        box?.scrollIntoView({ block: "center" });
      });
      return;
    }
    setErrors({});
    const saved = savePlan(child.id, res.plan);
    setDraft(planToDraft(saved));
    setJustSaved(true);
    showToast(`บันทึกแผนของ ${child.id} แล้ว · ภารกิจฝั่งเด็กเปลี่ยนตามทันที`);
  };

  const gameIds: GameId[] = ["runner", "balloon", "frog", "kick", "tower", "train", "plane", "bakery"];
  const updated = new Date(child.plan.updatedAt);
  const total = lessonTotal(draft);
  const first = draft.lessonItems[0] ? (getItem(draft.lessonItems[0])?.text ?? draft.lessonItems[0]) : null;
  const gamesOpen = gameIds.filter((g) => draft.games[g]).length + (draft.gateEnabled ? 1 : 0);

  return (
    <form className="plan" onSubmit={submit} noValidate aria-labelledby="plan-title">
      <h2 id="plan-title" className="sr-only">
        แผนการฝึกของ {child.id}
      </h2>
      <div className="plan__pair">
        <section className="dash-card" aria-labelledby="plan-lesson">
          <h3 id="plan-lesson" className="dash-card__title">
            ครูพาพูด
          </h3>
          <p className="plan__sum" aria-live="polite">
            {total ? `วันละ ${total.sets} ชุด ชุดละ ${total.setSize} ครั้ง รวม ${total.total} ครั้ง` : "ใส่จำนวนครั้งและชุดให้ครบก่อน"}
            {total && first ? ` เริ่มที่คำว่า ${first}` : ""}
          </p>
          <LessonWordsField items={draft.lessonItems} error={errors.lessonItems} onChange={(v) => set("lessonItems", v)} />
          <div className="steppers">
            <NumberField
              id="lesson-size"
              label="ครั้งต่อชุด"
              unit="ครั้ง"
              hint={`${LESSON_LIMITS.setSize.min}–${LESSON_LIMITS.setSize.max} ครั้ง นับทุกครั้งที่สัญญาณใช้ได้`}
              value={draft.lessonSetSize}
              min={LESSON_LIMITS.setSize.min}
              max={LESSON_LIMITS.setSize.max}
              error={errors.lessonSetSize}
              onChange={(v) => set("lessonSetSize", v)}
            />
            <NumberField
              id="lesson-sets"
              label="ชุดต่อวัน"
              unit="ชุด"
              hint={`${LESSON_LIMITS.setsPerDay.min}–${LESSON_LIMITS.setsPerDay.max} ชุด หน้าเด็กแสดงแถวละหนึ่งชุด`}
              value={draft.lessonSets}
              min={LESSON_LIMITS.setsPerDay.min}
              max={LESSON_LIMITS.setsPerDay.max}
              error={errors.lessonSets}
              onChange={(v) => set("lessonSets", v)}
            />
          </div>
        </section>

        <section className="dash-card" aria-labelledby="plan-limits">
          <h3 id="plan-limits" className="dash-card__title">
            เกณฑ์และเวลา
          </h3>
          <p className="dash-card__sub">70% และ 40% เป็นค่าตั้งต้นของเดโม ไม่ใช่เกณฑ์มาตรฐานสำหรับเด็กทุกคน</p>
          <div className="steppers">
            <NumberField
              id="oral-thr"
              label="ออกปากอย่างน้อย"
              unit="%"
              tone="oral"
              hint={`คำด้านปาก ${L.oralThreshold.min}–${L.oralThreshold.max}% ใช้กับบอลลูน และบันทึกผลให้ผู้ดูแลในเกมวิ่ง ด่านเรียกเพื่อนไม่ใช้เกณฑ์`}
              value={draft.oralThreshold}
              min={L.oralThreshold.min}
              max={L.oralThreshold.max}
              error={errors.oralThreshold}
              onChange={(v) => set("oralThreshold", v)}
            />
            <NumberField
              id="gate-thr"
              label="ออกจมูกอย่างน้อย"
              unit="%"
              tone="nasal"
              hint={`คำนาสิก ${L.gateThreshold.min}–${L.gateThreshold.max}% ใช้เฉพาะด่านประตู`}
              value={draft.gateThreshold}
              min={L.gateThreshold.min}
              max={L.gateThreshold.max}
              error={errors.gateThreshold}
              onChange={(v) => set("gateThreshold", v)}
            />
            <NumberField
              id="minutes"
              label="เวลาเป้าหมายต่อวัน"
              unit="นาที"
              hint={`${L.dailyMinutes.min}–${L.dailyMinutes.max} นาที`}
              value={draft.dailyMinutes}
              min={L.dailyMinutes.min}
              max={L.dailyMinutes.max}
              error={errors.dailyMinutes}
              onChange={(v) => set("dailyMinutes", v)}
            />
            <NumberField
              id="hold"
              label="เวลาสะสมในโซนบอลลูน"
              unit="วินาที"
              hint={`${L.balloonHoldSec.min}–${L.balloonHoldSec.max} วินาทีต่อลูก`}
              value={draft.balloonHoldSec}
              min={L.balloonHoldSec.min}
              max={L.balloonHoldSec.max}
              error={errors.balloonHoldSec}
              onChange={(v) => set("balloonHoldSec", v)}
            />
          </div>
          <div className="plan__level">
            <span id="level-label" className="field__label">
              รูปแบบโจทย์
            </span>
            <span id="level-hint" className="field__hint">
              เปลี่ยนรูปแบบโจทย์และคำแนะนำ ยังไม่เปลี่ยนตรรกะการให้คะแนน
            </span>
            <div className="seg seg--fill" role="group" aria-labelledby="level-label" aria-describedby="level-hint">
              {([1, 2, 3] as Level[]).map((l) => (
                <button key={l} type="button" className="seg__btn" aria-pressed={draft.level === l} onClick={() => set("level", l)}>
                  {LEVEL_LABEL[l]}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      <section className="dash-card">
        <fieldset className="field" aria-describedby="games-hint">
          <legend className="dash-card__title">เกมที่เปิดให้เล่น</legend>
          <p id="games-hint" className="dash-card__sub">
            แตะเพื่อเปิดหรือปิด ตอนนี้เปิด {gamesOpen} จาก {gameIds.length + 1} ด่านประตูเล่นเดี่ยวหรือต่อจากเกมวิ่ง
          </p>
          <div className="game-tiles">
            {gameIds.map((g) => (
              <GameTile key={g} pic={gamePic(g, species)} label={GAME_LABEL[g]} checked={draft.games[g]} onChange={(on) => set("games", { ...draft.games, [g]: on })} />
            ))}
            <GameTile pic={gamePic("gate", species)} label="ด่านประตูเสียงนาสิก" checked={draft.gateEnabled} onChange={(on) => set("gateEnabled", on)} />
          </div>
          {errors.games ? (
            <span className="field__error" role="alert">
              {errors.games}
            </span>
          ) : null}
        </fieldset>
      </section>

      <section className="dash-card" aria-labelledby="plan-words">
        <h3 id="plan-words" className="dash-card__title">
          คำในเกม
        </h3>
        <div className="plan__words">
          <WordEditor
            id="words"
            placeholder="พิมพ์คำ เช่น ปา"
            label="คำด้านปาก"
            hint={`ใช้ในเกมวิ่งตามลำดับ และบอลลูน (1–${L.words.max} คำ)`}
            words={draft.words}
            onChange={(w) => set("words", w)}
            error={errors.words}
          />
          <WordEditor
            id="nasal-words"
            placeholder="พิมพ์คำ เช่น นา"
            label="คำนาสิก (ด่านประตู)"
            hint="คำที่ควรมีเสียงออกจมูก เช่น มา นา"
            words={draft.nasalWords}
            onChange={(w) => set("nasalWords", w)}
            error={errors.nasalWords}
          />
        </div>
        <fieldset className="field" aria-describedby="call-hint">
          <legend className="field__label">คำเรียกเพื่อน (กบข้ามบึงและด่านเรียกเพื่อน)</legend>
          <span id="call-hint" className="field__hint">
            เด็กเรียกชื่อสัตว์ทีละตัว เพื่อนหันมาเมื่อได้ยินเสียงเท่านั้น สรุปค่าออกจมูกแยกคำปากและคำมีเสียงนาสิก ไม่ใช้ตัดสิน
          </span>
          <div className="call-picks">
            {CALL_WORDS.map((w) => (
              <label key={w.id} className="check">
                <input
                  type="checkbox"
                  checked={draft.callWords.includes(w.id)}
                  onChange={(e) => set("callWords", e.target.checked ? [...draft.callWords, w.id] : draft.callWords.filter((id) => id !== w.id))}
                />
                <span lang="th">{w.word}</span>
                <small className={`call-table__type--${w.resonance}`}>{RESONANCE_LABEL[w.resonance]}</small>
              </label>
            ))}
          </div>
          {errors.callWords ? (
            <span className="field__error" role="alert">
              {errors.callWords}
            </span>
          ) : null}
        </fieldset>
      </section>

      {/* follows the bottom of the screen only while something is unsaved */}
      <div className={`plan__actions${dirty ? " is-dirty" : ""}`}>
        <div className="plan__status">
          <strong role="status" className={justSaved ? "is-saved" : Object.keys(errors).length > 0 ? "is-error" : undefined}>
            {justSaved ? `บันทึกแล้ว หน้าเด็กของ ${child.id} ใช้ค่าใหม่แล้ว` : Object.keys(errors).length > 0 ? "ยังบันทึกไม่ได้ แก้ช่องที่มีข้อความสีแดงก่อน" : dirty ? "มีการแก้ไขที่ยังไม่บันทึก" : "ยังไม่มีอะไรเปลี่ยน"}
          </strong>
          <small>
            บันทึกล่าสุด {fmtDayMonth(updated)} {fmtTime(updated)}
          </small>
        </div>
        <button
          type="button"
          className="btn btn--secondary"
          disabled={!dirty}
          onClick={() => {
            setDraft(initial);
            setErrors({});
          }}
        >
          ยกเลิกการแก้ไข
        </button>
        <button type="submit" className="btn btn--primary">
          <Icon name="check" size={20} /> บันทึกและส่งให้เด็ก
        </button>
      </div>
    </form>
  );
}

type Tab = "overview" | "history" | "plan" | "data";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "ภาพรวม" },
  { id: "history", label: "ประวัติ" },
  { id: "plan", label: "แผนฝึก" },
  { id: "data", label: "เครื่อง" },
];

type ChartKind = "oral" | "nasal";

const ROUND_COLS: { label: string; num?: boolean }[] = [
  { label: "วันและเวลา" },
  { label: "เกมและคำ" },
  { label: "ฝึกนาน" },
  { label: "ลองพูด (ครั้ง)", num: true },
  { label: "ออกปากถึงเกณฑ์", num: true },
  { label: "ออกจมูก คำด้านปาก", num: true },
  { label: "ออกจมูก คำนาสิก", num: true },
  { label: "ที่มา" },
  { label: "รายงาน" },
];

const allAlerts = () => alertsTable().all();

/** The character the child picked in the game: a small round portrait (falls back to the bunny). */
function KidFace({ childId, db, size }: { childId: string; db: ReturnType<typeof useDB>; size: "sm" | "lg" }) {
  const species = rewardsOf(db, childId).species;
  return (
    <span className={`kid-face kid-face--${size}`} aria-hidden="true">
      <RenderImg name={`avatar-${species}`} fallback={<RenderImg name="avatar-bunny" fallback={null} />} />
    </span>
  );
}

/** Status dot + short label for a child: one place for what used to be a dropdown, a sidebar and a banner. */
function statusOf(r: ReviewStatus, openNotes: number, openChecks: number): { cls: string; text: string } {
  if (r.overall !== "review" && openNotes > 0) return { cls: "is-review", text: "มีเรื่องให้ดู" };
  if (r.overall !== "review" && openChecks > 0) return { cls: "is-review", text: "ดูเรื่องเครื่อง" };
  return r.overall === "review" ? { cls: "is-review", text: "ควรทบทวน" } : r.overall === "insufficient" ? { cls: "is-insufficient", text: "ข้อมูลยังไม่พอ" } : { cls: "is-clear", text: "ไม่มีแจ้งเตือน" };
}

export function DashboardScreen() {
  const db = useDB();
  const [selectedId, setSelectedId] = useState(db.activeChildId);
  const [tab, setTab] = useState<Tab>("overview");
  const [chart, setChart] = useState<ChartKind>("oral");
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ overview: null, history: null, plan: null, data: null });
  const child = findChild(db, selectedId);
  const now = new Date();

  const log = useLessonLog();
  const alerts = useSyncExternalStore(subscribeAlerts, allAlerts, allAlerts);

  const all = db.children.map((c) => {
    const weeks = weeklyBuckets(childSessions(db, c.id), now, 8, undefined, lessonTries(log, c.id));
    return { child: c, weeks, review: reviewStatus(weeks, c.plan) };
  });
  const sel = all.find((x) => x.child.id === child.id) ?? all[0];
  const notes = stepBacksOf(alerts, child.id);
  const openNotes = openStepBacks(alerts, child.id);
  const checks = deviceChecksOf(alerts, child.id);
  const openChecks = openDeviceChecks(alerts, child.id);
  const status = statusOf(sel.review, openNotes.length, openChecks.length);
  const flagRule = sel.review.overall === "review" ? sel.review.rules.find((r) => r.state === "flag") : undefined;
  const wk = sel.weeks[sel.weeks.length - 1];
  const prev = sel.weeks[sel.weeks.length - 2];
  const plan = child.plan;
  const oralTarget = 100 - plan.oralThreshold;
  const history = childSessions(db, child.id).slice().reverse().slice(0, 10);
  const ready = lastReady(db, child.id);
  const delta = wk.nasalOral !== null && prev.nasalOral !== null ? wk.nasalOral - prev.nasalOral : null;
  const passRate = wk.attempts > 0 ? (wk.passed / wk.attempts) * 100 : null;
  // today's usable tries in games, kept apart by source (with the lesson's, below, they grow the child's island)
  const today = dayKey(now.getTime());
  const deviceToday = gameAttemptsOnDay(db, child.id, "device", today);
  const demoToday = gameAttemptsOnDay(db, child.id, "demo", today);
  // the child's Home shows no minutes (decision 17): today's recorded game time is here instead, one source at a time
  const gameTimeToday = (source: "device" | "demo") =>
    fmtDuration(todayPath({ dailyMinutes: plan.dailyMinutes, sessions: childSessions(db, child.id, source), calibratedToday: false, now }).practiceSec);
  const lessonDevice = lessonTriesToday(log, { childId: child.id, source: "device", now });
  const lessonDemo = lessonTriesToday(log, { childId: child.id, source: "demo", now });
  const week = lastSevenDays(childSessions(db, child.id), now, wk.source, lessonTries(log, child.id));

  const openKidView = () => {
    setActiveChild(child.id);
    navigate("home");
  };

  /** From far down a long panel, the next one opens at its top (the bar stays on screen on phones and tablets). */
  const openTab = (id: Tab) => {
    const bar = tabRefs.current[id]?.parentElement;
    const stuck = bar ? bar.getBoundingClientRect().top <= 0 : false;
    setTab(id);
    if (stuck) requestAnimationFrame(() => document.getElementById(`panel-${id}`)?.scrollIntoView({ block: "start" }));
  };

  /** Tabs: arrow keys / Home / End move and select (roving tabindex), as a tablist should. */
  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const to = e.key === "ArrowRight" ? (i + 1) % TABS.length : e.key === "ArrowLeft" ? (i - 1 + TABS.length) % TABS.length : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    openTab(TABS[to].id);
    tabRefs.current[TABS[to].id]?.focus();
  };

  const chartOral = chart === "oral";

  return (
    <div className="dash">
      <div className="dash-brand">
        <span className="dash-brand__name">{GAME_NAME}</span>
        <span className="dash-brand__role">สำหรับนักแก้ไขการพูด</span>
      </div>
      <button type="button" className="dash-kidview" onClick={openKidView}>
        <KidFace childId={child.id} db={db} size="sm" />
        <span>
          เปิดหน้าเด็ก <small>เดโม {child.id}</small>
        </span>
      </button>

      <aside className="dash-side" aria-labelledby="kids-title">
        <span className="dash-side__rings" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <span key={n} />
          ))}
        </span>
        <h2 id="kids-title" className="dash-side__title">
          เด็กที่ดูแล
        </h2>
        <ul className="kids">
          {all.map((x) => {
            const s = statusOf(x.review, openStepBacks(alerts, x.child.id).length, openDeviceChecks(alerts, x.child.id).length);
            const last = x.weeks[x.weeks.length - 1];
            return (
              <li key={x.child.id}>
                <button
                  type="button"
                  className={`kid${x.child.id === child.id ? " is-selected" : ""}`}
                  aria-pressed={x.child.id === child.id}
                  onClick={() => setSelectedId(x.child.id)}
                  // on a phone the children are a sideways row: bring a half-hidden card (and its focus ring) fully into view
                  onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
                >
                  <KidFace childId={x.child.id} db={db} size="sm" />
                  <span className="kid__code">{x.child.id}</span>
                  <span className={`kid__status ${s.cls}`}>{s.text}</span>
                  <span className="kid__meta">ฝึก {last.practiceDays} จาก 7 วัน</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="dash-privacy">
          <Icon name="lock" size={18} />
          <span>ใช้รหัสเด็กแทนชื่อจริง ไม่เก็บเสียงดิบ ข้อมูลเดโมอยู่ในเบราว์เซอร์นี้เท่านั้น การสลับเด็กมีไว้เดโม ไม่ใช่การเข้าสู่ระบบหรือการควบคุมสิทธิ์</span>
        </p>
      </aside>

      <div className="dash-tabs" role="tablist" aria-label={`ข้อมูลของ ${child.id}`}>
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className="dash-tab"
            onClick={() => openTab(t.id)}
            onKeyDown={onTabKey}
          >
            {t.label}
          </button>
        ))}
      </div>

      <main className="dash-main">
        <header className="dash-child">
          <div className="dash-child__who">
            <KidFace childId={child.id} db={db} size="lg" />
            <div className="dash-child__name">
              <h1 className="dash-title">
                <span className="sr-only">ผลการฝึกที่บ้านของ </span>
                {child.id}
              </h1>
              <p className={`dash-status ${status.cls}`}>{status.text}</p>
            </div>
          </div>
          {tab === "plan" ? null : (
            <button
              type="button"
              className="btn btn--primary dash-child__edit"
              onClick={() => {
                openTab("plan");
                tabRefs.current.plan?.focus();
              }}
            >
              <Icon name="pen" size={20} /> แก้แผน
            </button>
          )}
          {/* right under the child's code on every tab, before any chart (decision 13) */}
          <AdultNotice className="dash-notice" />
        </header>

        {flagRule ? (
          <section className="dash-alert" aria-labelledby="alert-title">
            <span className="dash-alert__icon">
              <Icon name="bell" size={24} />
            </span>
            <div className="dash-alert__body">
              <h2 id="alert-title" className="dash-alert__title">
                ควรทบทวนแผน: {flagRule.title}
              </h2>
              <p>{flagRule.detail}</p>
              <p className="dash-alert__fine">มาจากกฎตัวอย่างของเดโม (ดู {flagRule.used.length} สัปดาห์ล่าสุด) ใช้เลือกว่าควรดูข้อมูลใครก่อน ไม่ใช่การวินิจฉัย</p>
            </div>
          </section>
        ) : null}

        <OpenStepBacks alerts={openNotes} />
        <OpenDeviceChecks alerts={openChecks} />

        {/* panels stay mounted (hidden) so an unsaved plan is not lost when switching tabs */}
        <section role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" className="dash-panel" hidden={tab !== "overview"}>
          <section className="dash-card" aria-labelledby="week-title">
            <h2 id="week-title" className="dash-card__title">
              7 วันล่าสุด
            </h2>
            <p className="dash-card__sub">{wk.source ? `ตัวเลขและกราฟมาจาก${SOURCE_LABEL[wk.source]}อย่างเดียว ไม่รวมกับแหล่งอื่น` : "ยังไม่มีรอบที่บันทึก"}</p>
            <div className="week">
              <div className="stat">
                <h3 className="stat__title">ฝึกกี่วัน</h3>
                <p className="stat__value">
                  {wk.practiceDays} <small>จาก 7 วัน</small>
                </p>
                <ol className="days" aria-label={`ฝึก ${wk.practiceDays} จาก 7 วัน`}>
                  {week.map((d) => (
                    <li key={d.key} className={`day${d.practiced ? " is-done" : ""}${d.today ? " is-today" : ""}`}>
                      <span className="day__mark" aria-hidden="true">
                        {d.practiced ? <Icon name="check" size={18} /> : null}
                      </span>
                      <span className="day__label">{d.today ? "วันนี้" : d.label}</span>
                      <span className="sr-only">{d.practiced ? "ฝึกแล้ว" : "ไม่ได้ฝึก"}</span>
                    </li>
                  ))}
                </ol>
                <p className="stat__sub">
                  สัปดาห์ก่อน {prev.practiceDays} วัน
                  <br />
                  ลองพูดคำด้านปาก <b>{wk.attempts} ครั้ง</b> (1 ช่วงเสียงนับ 1 ครั้ง)
                </p>
              </div>
              <div className="stat stat--oral">
                <h3 className="stat__title">ออกปากถึงเกณฑ์ (เดโม)</h3>
                {passRate === null ? (
                  <p className="stat__empty">ยังไม่มีรอบที่ใช้เกณฑ์ในสัปดาห์นี้</p>
                ) : (
                  <p className="stat__value">
                    {fmtPct(passRate)} <small>ของครั้งที่ลอง</small>
                  </p>
                )}
                <div className="level" aria-hidden="true">
                  <span className="level__fill" style={{ width: `${Math.min(100, passRate ?? 0)}%` }} />
                </div>
                <p className="stat__sub">
                  คำด้านปาก นับตามเกณฑ์ของแต่ละรอบ
                  <br />
                  เกณฑ์ตอนนี้ ออกปากอย่างน้อย {plan.oralThreshold}%
                </p>
              </div>
              <div className="stat stat--nasal">
                <h3 className="stat__title">เสียงออกจมูกเฉลี่ย</h3>
                {wk.nasalOral === null ? (
                  <p className="stat__empty">ยังไม่มีค่าในสัปดาห์นี้</p>
                ) : (
                  <p className="stat__value">
                    {fmtPct(wk.nasalOral)} <small>คำด้านปาก</small>
                  </p>
                )}
                {/* 0–60% like the chart; the tick is the plan's ceiling for oral words */}
                <div className="level" aria-hidden="true">
                  <span className="level__fill" style={{ width: `${Math.min(100, ((wk.nasalOral ?? 0) / 60) * 100)}%` }} />
                  <span className="level__tick" style={{ left: `${Math.min(100, (oralTarget / 60) * 100)}%` }} />
                </div>
                <p className="stat__sub">
                  <b>ขีดคือแผน ไม่เกิน {oralTarget}%</b>
                  <br />
                  {delta === null ? "ยังเทียบสัปดาห์ก่อนไม่ได้" : `${delta <= 0 ? "ลดลง" : "เพิ่มขึ้น"} ${Math.abs(delta).toFixed(1)} จุดจากสัปดาห์ก่อน`}
                  <br />
                  คำนาสิก {fmtPct(wk.nasalNasal)}
                </p>
              </div>
            </div>
          </section>

          <div className="dash-over">
            <section className="dash-card dash-chart" aria-labelledby="chart-title">
              <div className="dash-card__row">
                <h2 id="chart-title" className="dash-card__title">
                  เสียงออกจมูกแต่ละสัปดาห์
                </h2>
                <div className="seg" role="group" aria-label="เลือกกลุ่มคำของกราฟ">
                  <button type="button" className="seg__btn" aria-pressed={chartOral} onClick={() => setChart("oral")}>
                    คำด้านปาก
                  </button>
                  <button type="button" className="seg__btn" aria-pressed={!chartOral} onClick={() => setChart("nasal")}>
                    คำนาสิก
                  </button>
                </div>
              </div>
              <p className="dash-card__sub chart-legend">
                <span>คำเช่น {(chartOral ? plan.words : plan.nasalWords).join(" ") || "—"}</span>
                <span>{chartOral ? `เส้นประคือแผน ไม่เกิน ${oralTarget}%` : `ควรมีเสียงออกจมูก เส้นประคือแผน ตั้งแต่ ${plan.gateThreshold}%`}</span>
                <span>ส.{wk.index} คือ 7 วันล่าสุด</span>
              </p>
              <BarChart
                key={chart}
                bars={weekBars(sel.weeks, chartOral ? (w) => w.nasalOral : (w) => w.nasalNasal, chartOral ? "คำด้านปาก" : "คำนาสิก")}
                max={60}
                unit="%"
                color="nasal"
                refLine={{ value: chartOral ? oralTarget : plan.gateThreshold }}
                ariaLabel={`กราฟค่าออกจมูกเฉลี่ยรายสัปดาห์ขณะพูด${chartOral ? "คำด้านปาก" : "คำนาสิก"}ของ ${child.id}`}
                valueLabels="inside"
                height={240}
              />
              <WeekTable
                weeks={sel.weeks}
                pick={chartOral ? (w) => w.nasalOral : (w) => w.nasalNasal}
                caption={chartOral ? "ค่าออกจมูกรายสัปดาห์ คำด้านปาก" : "ค่าออกจมูกรายสัปดาห์ คำนาสิก"}
              />
            </section>

            <section className="dash-card dash-today" aria-labelledby="today-title">
              <h2 id="today-title" className="dash-card__title">
                วันนี้
              </h2>
              <table className="dash-today__table" aria-labelledby="today-title">
                <thead>
                  <tr>
                    <td />
                    <th scope="col">อุปกรณ์จริง</th>
                    <th scope="col">โหมดสาธิต</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">
                      ครูพาพูด <small>เป้า {lessonDay(0, lessonPlanOf(plan)).goal} ครั้ง</small>
                    </th>
                    <td>{lessonDevice} ครั้ง</td>
                    <td>{lessonDemo} ครั้ง</td>
                  </tr>
                  <tr>
                    <th scope="row">ลองพูดในเกม</th>
                    <td>{deviceToday} ครั้ง</td>
                    <td>{demoToday} ครั้ง</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      เวลาเล่นเกม{" "}
                      <small>
                        แผน {plan.dailyMinutes} นาที ({roundsFor(plan.dailyMinutes)} รอบ)
                      </small>
                    </th>
                    <td>{gameTimeToday("device")}</td>
                    <td>{gameTimeToday("demo")}</td>
                  </tr>
                </tbody>
              </table>
              <p className="dash-card__fine">
                นับช่วงเสียงที่ใช้ได้ ไม่ใช่จำนวนคำที่พูดถูก เพราะเครื่องไม่รู้จำคำ ของรางวัลในเกาะโตตามครั้งที่พูดทั้งในเกมและในครูพาพูด แยกตามแหล่ง ครูพาพูดยังไม่บันทึกเวลา
              </p>
            </section>
          </div>

          <section className="dash-card dash-rules" aria-labelledby="rules-title">
            <h2 id="rules-title" className="dash-card__title">
              กฎแจ้งเตือน (เดโม)
            </h2>
            <ul className="rules">
              {sel.review.rules.map((r) => (
                <li key={r.id} className={`rule rule--${r.state}`}>
                  <div className="rule__top">
                    <strong>{r.title}</strong>
                    <span className={`badge ${STATE_BADGE[r.state].cls}`}>{STATE_BADGE[r.state].text}</span>
                  </div>
                  <p className="rule__detail">{r.detail}</p>
                  <details className="rule__more">
                    <summary>ดูข้อมูลและกฎที่ใช้</summary>
                    <p className="rule__data">ข้อมูลที่ใช้: {r.used.map((u) => `ส.${u.week} ${fmtPct(u.value)}`).join(" · ")}</p>
                    <p className="rule__def">กฎ: {r.rule}</p>
                  </details>
                </li>
              ))}
            </ul>
            <p className="dash-card__fine">นับเฉพาะสัปดาห์ที่ฝึกอย่างน้อย {REVIEW_RULES.minDaysPerWeek} วัน เป็นกฎตัวอย่างที่ควรปรับร่วมกับนักแก้ไขการพูด</p>
          </section>
        </section>

        <section role="tabpanel" id="panel-history" aria-labelledby="tab-history" className="dash-panel" hidden={tab !== "history"}>
          <div className="dash-card">
            <div className="dash-card__row">
              <h2 className="dash-card__title">รอบที่ฝึกล่าสุด</h2>
              <span className="dash-card__meta">
                {ready.length > 0 ? `เครื่องพร้อมล่าสุด ${ready.map((m) => `${fmtDayMonth(new Date(m.at))} ${fmtTime(new Date(m.at))} (${READY_SOURCE_LABEL[m.source]})`).join(" · ")}` : "ยังไม่มีบันทึกว่าเครื่องพร้อม"}
              </span>
            </div>
            {history.length === 0 ? (
              <p className="rounds__empty">ยังไม่มีประวัติการฝึก</p>
            ) : (
              // a table on a wide page, one card per round on a narrow one; the roles keep it a table for screen readers either way
              <table className="rounds" role="table" aria-label={`รอบที่ฝึกล่าสุดของ ${child.id}`}>
                <thead role="rowgroup">
                  <tr role="row">
                    {ROUND_COLS.map((c) => (
                      <th key={c.label} role="columnheader" scope="col" className={c.num ? "num" : undefined}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {history.map((s) => {
                    const d = new Date(s.startedAt);
                    return (
                      <tr key={s.id} role="row">
                        <th role="rowheader" scope="row" className="rounds__when">
                          {fmtDayMonth(d)} <small>{fmtTime(d)}</small>
                        </th>
                        <td role="cell" className="rounds__game">
                          {GAME_LABEL[s.game]}
                          {s.gate ? " + ประตู" : ""}
                          <small lang="th">{s.words.join(" ")}</small>
                          {s.call ? (
                            <small>
                              ด่านเรียกเพื่อน เพื่อนได้ยิน {s.call.heard}/{s.call.target}
                            </small>
                          ) : null}
                          {!s.call && s.choice ? <small>เด็กเลือก: {s.choice.label}</small> : null}
                        </td>
                        <td role="cell" data-label={ROUND_COLS[2].label}>
                          {fmtDuration(s.durationSec)}
                          {s.rounds > 1 ? <small>{s.rounds} รอบ</small> : null}
                        </td>
                        <td role="cell" className="num" data-label={ROUND_COLS[3].label}>
                          <b>{isMeasured(s) ? s.attempts : "—"}</b>
                          {s.call ? <small>สัญญาณใช้ได้ {s.passed}</small> : null}
                        </td>
                        <td role="cell" className="num is-oral" data-label={ROUND_COLS[4].label}>
                          <b>{isMeasured(s) && !s.call && s.attempts > 0 ? `${Math.round((s.passed / s.attempts) * 100)}%` : "—"}</b>
                          <small>{!isMeasured(s) ? "ไม่วัดเสียง" : s.call ? "ด่านนี้ไม่ใช้เกณฑ์" : `เกณฑ์ ${s.oralThreshold}%`}</small>
                        </td>
                        <td role="cell" className="num is-nasal" data-label={ROUND_COLS[5].label}>
                          <b>{fmtPct(s.meanNasalOral)}</b>
                        </td>
                        <td role="cell" className="num is-nasal" data-label={ROUND_COLS[6].label}>
                          <b>{s.call ? fmtPct(callGroupNasal(s.call, "nasal").mean) : s.gate ? fmtPct(s.gate.meanNasal) : "—"}</b>
                        </td>
                        <td role="cell" data-label={ROUND_COLS[7].label}>
                          {s.source === "sample" ? "ตัวอย่าง" : s.source === "device" ? "อุปกรณ์จริง" : "โหมดสาธิต"}
                          {s.endedEarly ? <small>จบก่อนครบ</small> : null}
                        </td>
                        <td role="cell" className="rounds__report">
                          {/* opens the round's A4 report in a new tab, which brings up the print / save-as-PDF dialog */}
                          <a
                            className="btn btn--secondary"
                            href={reportHref(s.id, true)}
                            target="_blank"
                            rel="noopener"
                            aria-label={`รายงาน PDF ของรอบ ${fmtDayMonth(d)} ${fmtTime(d)} (เปิดแท็บใหม่)`}
                          >
                            <Icon name="save" size={18} /> PDF
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <StepBackHistory alerts={notes} />
          <DeviceCheckHistory alerts={checks} />
        </section>

        <section role="tabpanel" id="panel-plan" aria-labelledby="tab-plan" className="dash-panel" hidden={tab !== "plan"}>
          <PlanForm key={child.id} child={child} species={rewardsOf(db, child.id).species} />
        </section>

        <section role="tabpanel" id="panel-data" aria-labelledby="tab-data" className="dash-panel" hidden={tab !== "data"}>
          <div className="dash-card data-tools">
            <h2 className="dash-card__title">แรงสั่น</h2>
            <p className="dash-card__sub">ใช้กับเด็กทุกคนในเครื่องนี้ จำค่าไว้ในเบราว์เซอร์นี้ เป็นตัวเสริมสำหรับเด็กเท่านั้น ภาพและข้อความในเกมยังบอกครบเมื่อปิด</p>
            <HapticsSetting />
          </div>
          <div className="dash-card data-tools">
            <h2 className="dash-card__title">ข้อมูลเดโมในเบราว์เซอร์นี้</h2>
            <p className="dash-card__sub">ข้อมูลตัวอย่างสร้างครั้งเดียว รีเฟรชหน้าแล้วไม่เติมซ้ำ ไม่มีการส่งข้อมูลออกจากเครื่อง</p>
            <ul className="data-rows">
              <li>
                <div>
                  <strong>ข้อมูลตัวอย่าง</strong>
                  <small>รอบฝึกที่เตรียมไว้ให้ดูตอนสาธิต</small>
                </div>
                <ConfirmButton
                  label="ลบข้อมูลตัวอย่าง"
                  confirmLabel="กดอีกครั้งเพื่อยืนยันการลบ"
                  onConfirm={() => {
                    clearSampleData();
                    showToast("ลบข้อมูลตัวอย่างแล้ว");
                  }}
                />
              </li>
              <li>
                <div>
                  <strong>รอบที่เล่นในเดโม</strong>
                  <small>รอบที่เล่นด้วยสัญญาณจำลอง</small>
                </div>
                <ConfirmButton
                  label="ลบรอบที่เล่นในเดโม"
                  confirmLabel="กดอีกครั้งเพื่อยืนยันการลบ"
                  onConfirm={() => {
                    clearDemoPlays();
                    showToast("ลบรอบที่เล่นในเดโมแล้ว");
                  }}
                />
              </li>
              <li>
                <div>
                  <strong>เริ่มใหม่ทั้งหมด</strong>
                  <small>กลับไปเป็นข้อมูลตัวอย่างเริ่มต้น</small>
                </div>
                <ConfirmButton
                  label="รีเซ็ตข้อมูลเดโม"
                  confirmLabel="กดอีกครั้งเพื่อยืนยันการรีเซ็ต"
                  onConfirm={() => {
                    resetAllDemoData();
                    showToast("รีเซ็ตข้อมูลเดโมแล้ว");
                  }}
                />
              </li>
            </ul>
            <p className="dash-card__fine">ทุกปุ่มต้องกดยืนยันอีกครั้งก่อนลบ</p>
          </div>
        </section>
      </main>
    </div>
  );
}
