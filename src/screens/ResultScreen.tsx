import { useEffect, useRef, useState, type ReactNode } from "react";
import { CakeArt, CollectibleIcon, GameThumb, PlaneArt } from "../components/Art";
import { BarChart } from "../components/BarChart";
import { PadRings } from "../components/BuddyScene";
import { FriendPicture, WordTable, WordTableNote } from "../components/CallParts";
import { Sheet } from "../components/CheckParts";
import { Icon } from "../components/Icon";
import { lastSceneOf } from "../components/lastScene";
import { Fact } from "../components/LessonParts";
import { RenderImg } from "../components/RenderImg";
import type { FriendId } from "../data/callWords";
import { POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import { doorById } from "../data/doors";
import { fmtDuration, fmtPct, isSameDay } from "../data/format";
import { bakeryHeadline, isDoorAlone, planeHeadline, roundDid, routeHeadline, towerHeadline, trainHeadline, type ResultKind } from "../data/resultCards";
import { chartTop, nasalBars, recentRounds, starNews } from "../data/resultPage";
import { outfitOf, rewardsOf, starsFor } from "../data/rewards";
import { getLastResultId } from "../data/rounds";
import { LEVEL_LABEL, type Session } from "../data/schema";
import { findChild, storagePersisted } from "../data/store";
import { cargoById } from "../data/trainCargo";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import "../styles/kidhead.css";
import "../styles/lesson.css";
import "../styles/check.css";
import "../styles/gamescene.css";
import "../styles/result.css";
import { goToIsland } from "./islandTab";
import { useRewardDB } from "./useRewardDB";

/** The games' names as the child sees them on Home. */
const TITLE: Record<ResultKind, string> = {
  kick: "ยิงจุดโทษ",
  frog: "เรียกเพื่อน",
  gate: "เปิดประตู",
  runner: "เลือกทางวิ่ง",
  balloon: "พาบอลลูนไปส่ง",
  tower: "ปีนหอคอย",
  train: "ส่งของด้วยรถไฟ",
  plane: "บินพาเมฆยิ้ม",
  bakery: "ทำขนมให้เพื่อน",
  other: "สรุปรอบนี้",
};

/** The event the child just achieved, in the words of its game (the headline of the kid's result). */
function achieved(s: Session): { title: string; sub: string } {
  const c = s.choice ?? null;
  if (s.call) {
    return s.call.heard > 0
      ? { title: `เพื่อนได้ยินหนู ${s.call.heard} ตัว!`, sub: `ไปหาเพื่อนในบึง ${s.call.target} ตัว` }
      : { title: "จบรอบแล้ว", sub: "รอบหน้ามาเรียกเพื่อนกันใหม่นะ" };
  }
  if (s.gate?.opened && c?.kind === "door") {
    const behind = doorById(c.id)?.behind.name;
    return { title: `เปิด${c.label}ได้แล้ว!`, sub: behind ? `ข้างหลังประตูคือ${behind}` : "เห็นสิ่งที่อยู่ข้างหลังประตูแล้ว" };
  }
  if (s.gate?.opened) return { title: "เปิดประตูได้แล้ว!", sub: "ด้วยเสียงก้องจมูกตามที่ครูตั้งไว้" };
  if (s.game === "balloon" && s.balloon) {
    // nothing delivered (ended early or all skipped): no cheer for zero, no blame either
    if (s.balloon.completed === 0) return { title: "จบรอบแล้ว", sub: "รอบหน้ามาส่งบอลลูนกันใหม่นะ" };
    const where = c?.kind === "trip" ? `ถึง${c.label}` : "ถึงหมุด";
    return { title: `ส่งบอลลูน${where} ${s.balloon.completed} ลูก!`, sub: s.balloon.completed >= s.balloon.target ? "ส่งครบทุกลูกแล้ว" : "พักแล้วค่อยส่งต่อรอบหน้าได้" };
  }
  // counts only legs run by voice: a run whose legs were skipped is never called a complete run
  if (s.game === "runner" && c?.kind === "route") return routeHeadline(s);
  if (s.game === "kick" && s.kick) {
    return s.kick.goals > 0
      ? { title: `ยิงเข้า ${s.kick.goals} ลูก!`, sub: c?.kind === "team" ? `เตะกับ${c.label}` : "ได้ถ้วยแล้ว" }
      : { title: "จบรอบแล้ว", sub: "รอบหน้ามายิงประตูกันใหม่นะ" };
  }
  // only floors jumped on a usable word count; reaching the top on the skip lift is said as it happened
  if (s.game === "tower" && s.tower) return towerHeadline(s);
  if (s.game === "train" && s.train) {
    const cargo = cargoById(s.train.cargo);
    return trainHeadline(s, cargo.name, cargo.receiverName);
  }
  if (s.game === "plane" && s.plane) return planeHeadline(s);
  if (s.game === "bakery" && s.bakery) return bakeryHeadline(s);
  if (isDoorAlone(s)) return { title: "ลองเปิดประตูแล้ว", sub: "ไว้รอบหน้ามาลองใหม่นะ" };
  return { title: "จบรอบแล้ว", sub: `ลองพูด ${s.attempts} ครั้ง` };
}

type ThumbGame = Exclude<Session["game"], "listen">;

/** What the child got to see at the end of this round, as a still picture. */
function Prize({ s, kind, species }: { s: Session; kind: ResultKind; species: string }) {
  const thumb = <GameThumb game={s.game as ThumbGame} />;
  const c = s.choice;
  if (kind === "kick") return <RenderImg name="trophy" fallback={thumb} />;
  if (kind === "plane") return <PlaneArt size={150} />;
  if (kind === "bakery") return <CakeArt toppings={["strawberry", "cream", "cherry", "candy", "sprinkles"]} size={150} />;
  if (kind === "tower" && s.tower) return <RenderImg name={`tower-${s.tower.path}-${species}`} fallback={thumb} />;
  if (kind === "train" && s.train) return <RenderImg name={`train-${s.train.cargo}-${species}`} fallback={thumb} />;
  if (kind === "gate") return <RenderImg name={`door-${c?.kind === "door" ? c.id : "star"}-open`} fallback={thumb} />;
  if (kind === "runner" && c?.kind === "route") return <RenderImg name={`route-${c.id}-${species}`} fallback={thumb} />;
  if (kind === "balloon" && c?.kind === "trip") return <RenderImg name={`trip-${c.id}-${species}`} fallback={thumb} />;
  return thumb;
}

function Page({ title, stage, sheet, onAdult, onBack, children }: { title: string; stage: ReactNode; sheet: boolean; onAdult?: () => void; onBack: () => void; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <main className={`scene-b gs rs${sheet ? " has-sheet" : ""}${reduced ? " is-reduced" : ""}`}>
      {stage}
      <header className="gs__bar">
        <button type="button" className="scene-b__back" onClick={onBack} aria-label={sheet ? "ปิดหน้าผู้ใหญ่ กลับไปหน้าสรุป" : "กลับหน้าแรก"}>
          <Icon name="back" size={24} />
        </button>
        <h1>{title}</h1>
        {onAdult ? (
          <button type="button" className="scene-b__adult" onClick={onAdult} aria-expanded={sheet} aria-label={sheet ? "ปิดหน้าผู้ใหญ่" : "สำหรับผู้ใหญ่ ตัวเลขของรอบนี้"}>
            <span>
              <Icon name="user" size={22} />
            </span>
            <b>ผู้ใหญ่</b>
          </button>
        ) : null}
      </header>
      {children}
    </main>
  );
}

export function ResultScreen() {
  const db = useRewardDB();
  const id = getLastResultId();
  const session = db.sessions.find((x) => x.id === id);

  // a listening round has nothing to sum up (it measures nothing) and never links here
  if (!session || session.game === "listen") {
    return (
      <Page
        title="สรุปรอบ"
        stage={
          <div className="stage stage--world gs__stage rs__sky" aria-hidden="true">
            <div className="gs__safe">
              <span className="rs__still">
                <RenderImg name="home-island-wide" fallback={null} />
              </span>
            </div>
          </div>
        }
        sheet={false}
        onBack={() => navigate("home")}
      >
        <section className="pad gs__pad gs__pad--done rs__empty">
          <PadRings />
          <div className="gs__body">
            <span className="gs__prize" aria-hidden="true">
              <RenderImg name="hero-bunny" fallback={null} />
            </span>
            <h2>ยังไม่มีรอบที่เพิ่งเล่น</h2>
            <p className="gs__say">เล่นเกมให้จบหนึ่งรอบ แล้วสรุปจะแสดงที่นี่</p>
            <div className="gs__buttons gs__buttons--done">
              <button type="button" className="pad__go" onClick={() => navigate("home")}>
                <Icon name="home" size={22} /> กลับหน้าแรก
              </button>
            </div>
            <p className="gs__note">ผู้ใหญ่: {RESEARCH_NOTE}</p>
          </div>
        </section>
      </Page>
    );
  }
  return <Result key={session.id} s={session} />;
}

function Result({ s }: { s: Session }) {
  const db = useRewardDB();
  const mode = stageMode(useGfx());
  const reduced = useReducedMotion();
  const [sheet, setSheet] = useState(false);
  const goRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!sheet) goRef.current?.focus({ preventScroll: true });
  }, [sheet]);

  const child = findChild(db, s.childId);
  const signal = s.source === "device" ? "device" : "demo";
  const kind = roundDid(s).kind;
  const species = rewardsOf(db, child.id).species;
  const event = achieved(s);
  // stars of this round's own source (demo includes the sample stars, as on Home and the island)
  const news = starNews(starsFor(db, child, signal), s.stars);
  const met = s.call ? s.call.words.filter((w) => w.heard) : [];
  const now = new Date();
  const roundToday = db.sessions.filter((x) => x.childId === s.childId && x.game === s.game && x.source === s.source && x.startedAt <= s.startedAt && isSameDay(new Date(x.startedAt), now)).length;

  // no prize and no burst for a round without stars: the friend stands there instead
  const prize = s.stars > 0 ? <Prize s={s} kind={kind} species={species} /> : <RenderImg name={`hero-${species}`} fallback={null} />;

  // the place the round ended in; after a reload the little celebration island instead
  const [kept] = useState(() => lastSceneOf(kind));
  const world = mode.kind === "3d" ? kept?.world : null;
  const stage = (
    <div className={`stage stage--world gs__stage ${kept && (world || kept.flat) ? kept.stageClass : "rs__sky"}${mode.kind === "3d" ? " stage--3d" : ""}`} style={kept ? { ...kept.style, ...kept.stageStyle } : undefined} aria-hidden="true" inert>
      {world ? (
        <World3D {...world} active reduced={reduced} />
      ) : mode.kind === "3d" && s.stars > 0 ? (
        <World3D kind="celebrate" game={s.game as ThumbGame} variant={s.tower?.path ?? s.train?.cargo} outfit={outfitOf(db, child, signal)} species={species} tier={mode.tier} active reduced={reduced} />
      ) : (
        <div className="gs__safe gs__safe--flat">
          {kept?.flat ?? (
            <span className="rs__still">{prize}</span>
          )}
        </div>
      )}
    </div>
  );

  const again = () => navigate(isDoorAlone(s) ? "gate" : s.game);
  const back = () => (sheet ? setSheet(false) : navigate("home"));

  return (
    <Page title={TITLE[kind]} stage={stage} sheet={sheet} onAdult={() => setSheet((v) => !v)} onBack={back}>
      {sheet ? (
        <AdultSheet s={s} all={db.sessions} roundToday={roundToday} onClose={() => setSheet(false)} />
      ) : (
        <section className={`pad gs__pad gs__pad--done rs__pad${met.length > 0 && !news.got ? " has-friends" : ""}`} aria-labelledby="rs-title">
          <PadRings />
          <div className="gs__body">
            <div className="rs__top">
              {news.got ? (
                <span className="rs__gift" aria-hidden="true">
                  <RenderImg name={`item-${news.got.id}`} fallback={<CollectibleIcon id={news.got.id} size={90} />} />
                </span>
              ) : met.length > 0 ? (
                <ul className="rs__friends" aria-label="เพื่อนที่ได้ยินหนู">
                  {met.map((w) => (
                    <li key={w.id}>
                      <FriendPicture id={w.id as FriendId} word={w.word} />
                      <span lang="th">{w.word}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="gs__prize" aria-hidden="true">
                  {prize}
                </span>
              )}
              <div className="rs__words">
                <h2 id="rs-title">{news.got ? `ได้${news.got.name}!` : event.title}</h2>
                <p className="rs__sub">{news.got ? `${event.title} ดาวครบ ${news.got.stars} ดวงแล้ว` : event.sub}</p>
                {roundToday > 1 && !news.got ? <p className="rs__sub rs__today">รอบที่ {roundToday} ของวันนี้</p> : null}
              </div>
            </div>
            {s.stars > 0 ? (
              <div className="rs__stars">
                <span className="gs__stars" aria-hidden="true">
                  {Array.from({ length: s.stars }, (_, i) => (
                    <Icon key={i} name="star" size={30} />
                  ))}
                </span>
                <p>ได้ดาวเพิ่ม {s.stars} ดวง</p>
              </div>
            ) : null}
            {news.got ? (
              <p className="rs__next rs__next--got">เอาไปใส่ให้เพื่อนที่เกาะของหนูได้เลย</p>
            ) : news.next ? (
              <div className="rs__next">
                <RenderImg name={`item-${news.next.id}`} fallback={<CollectibleIcon id={news.next.id} size={48} />} />
                <div>
                  <strong>
                    อีก {news.left} ดาว ได้{news.next.name}
                  </strong>
                  <span className="rs__bar" aria-hidden="true">
                    <i style={{ width: `${Math.round((news.have / news.next.stars) * 100)}%` }} />
                  </span>
                  <small>ตอนนี้มี {news.have} ดาว</small>
                </div>
              </div>
            ) : (
              <p className="rs__next rs__next--got">ได้ของครบทุกชิ้นแล้ว มี {news.have} ดาว</p>
            )}
            <div className="gs__buttons gs__buttons--done">
              {news.got ? (
                <>
                  <button ref={goRef} type="button" className="pad__go" onClick={() => goToIsland("me")}>
                    ไปลองใส่ <Icon name="next" size={22} />
                  </button>
                  <button type="button" className="gs__plain" onClick={again}>
                    <Icon name="refresh" size={20} /> เล่นอีกรอบ
                  </button>
                </>
              ) : (
                <>
                  <button ref={goRef} type="button" className="pad__go" onClick={again}>
                    <Icon name="refresh" size={22} /> เล่นอีกรอบ
                  </button>
                  <button type="button" className="gs__plain" onClick={() => navigate("home")}>
                    <Icon name="home" size={20} /> กลับหน้าแรก
                  </button>
                </>
              )}
            </div>
            <p className="gs__note">ผู้ใหญ่: {RESEARCH_NOTE}</p>
          </div>
        </section>
      )}
    </Page>
  );
}

/** The numbers of this round. They describe; they never say better, worse, passed or failed. */
function AdultSheet({ s, all, roundToday, onClose }: { s: Session; all: Session[]; roundToday: number; onClose: () => void }) {
  const did = roundDid(s);
  const call = s.call ?? null;
  const rounds = recentRounds(all, s);
  const bars = nasalBars(rounds, s);
  const limit = 100 - s.oralThreshold;
  const source = s.source === "device" ? "อุปกรณ์จริง" : s.source === "sample" ? "ข้อมูลตัวอย่าง" : "โหมดสาธิต (สัญญาณจำลอง)";
  const usable = s.usableAttempts ?? s.attempts;
  const level = call
    ? null
    : s.bakery?.level === "phrase"
      ? "พูดเป็นวลี “ใส่ …”"
      : `ด่านที่ ${s.level} ${LEVEL_LABEL[s.level]}${s.plane ? (s.plane.level === "adventure" ? " (บินผจญภัย)" : " (บินสบาย)") : ""}`;
  return (
    <div className="gs__sheet">
      <Sheet title="ตัวเลขของรอบนี้" onClose={onClose}>
        {storagePersisted() ? null : (
          <div className="rs__unsaved" role="status">
            <p>
              <strong>เบราว์เซอร์นี้เก็บข้อมูลไม่ได้</strong> ปิดหน้านี้แล้วรอบนี้จะหาย ดาวก็ไม่ได้นับต่อ
            </p>
            <CopySummary text={`${TITLE[did.kind]} · ${new Date(s.startedAt).toLocaleString("th-TH")} · ${source} · ลองพูดที่สัญญาณใช้ได้ ${usable} ครั้ง · ดาว ${s.stars}`} />
          </div>
        )}
        <dl className="lesson-facts">
          <Fact name="เกม">{TITLE[did.kind]}</Fact>
          {level ? <Fact name="ชุดคำ">{level}</Fact> : null}
          <Fact name={did.label}>{did.value}</Fact>
          {call ? <Fact name="ลองเรียก">{s.attempts} ครั้ง</Fact> : null}
          <Fact name="ลองพูดที่สัญญาณใช้ได้">{usable} ครั้ง</Fact>
          {!call && s.attempts > 0 ? <Fact name={`ถึงเกณฑ์ออกปากตามแผน (${s.oralThreshold}%)`}>{s.passed} ครั้ง</Fact> : null}
          {s.balloon ? <Fact name="เวลาที่เสียงอยู่ในช่วงของแผน">{s.balloon.inZoneSec.toFixed(1)} วินาที</Fact> : null}
          {s.gate && s.gate.attempts > 0 ? (
            <Fact name={`ประตูเสียงจมูก ถึงเกณฑ์ (${s.gateThreshold}%)`}>
              {s.gate.passed} จาก {s.gate.attempts} ครั้ง
            </Fact>
          ) : null}
          {s.gate && s.gate.meanNasal !== null ? <Fact name="เสียงออกจมูกเฉลี่ยตอนเปิดประตู">{fmtPct(s.gate.meanNasal)}</Fact> : null}
          <Fact name="เวลาฝึก">{fmtDuration(s.durationSec)}</Fact>
          {roundToday > 0 ? <Fact name="วันนี้">รอบที่ {roundToday}</Fact> : null}
          <Fact name="เครื่อง">{source}</Fact>
        </dl>
        {call ? (
          <section>
            <h3 className="gs__sheet-title">คำที่ฝึกรอบนี้</h3>
            <WordTable words={call.words} caption="คำที่ฝึกรอบนี้" />
            <WordTableNote />
          </section>
        ) : bars.some((b) => b.value !== null) ? (
          <section>
            <h3 className="gs__sheet-title">
              เสียงออกจมูกเฉลี่ยตอนพูดคำที่ลมออกทางปาก{bars.length > 1 ? ` ${bars.length} รอบล่าสุด` : ""}
            </h3>
            <BarChart
              bars={bars}
              max={chartTop(bars.map((b) => b.value), limit)}
              unit="%"
              color="nasal"
              valueLabels="inside"
              refLine={{ value: limit, label: `แผนของรอบนี้ ไม่ควรเกิน ${limit}%` }}
              ariaLabel="กราฟเสียงออกจมูกเฉลี่ยของรอบล่าสุด"
              height={180}
            />
            {rounds.some((x) => x.source === "sample") ? (
              <p className="rs__sample">
                <i aria-hidden="true" /> ข้อมูลตัวอย่าง
              </p>
            ) : null}
            <p className="check-sheet__why">ตัวเลขขึ้นลงได้ทุกรอบ ให้นักแก้ไขการพูดช่วยอ่าน</p>
          </section>
        ) : null}
        {storagePersisted() ? (
          <p className="rs__saved">
            <Icon name="check" size={20} /> บันทึกในเครื่องนี้แล้ว ครูดูได้ในหน้าสำหรับครู
          </p>
        ) : null}
        <button type="button" className="pad__go" onClick={onClose}>
          <Icon name="star" size={20} /> กลับไปดูดาว
        </button>
        <p className="check-sheet__foot">ผลตามเกณฑ์ที่ตั้งไว้ในแผนฝึก ไม่ใช่ผลประเมินทางคลินิก</p>
        <p className="check-sheet__foot">
          <strong>{RESEARCH_NOTE}</strong> · {POSITIONING} · {VALIDATION_NOTE}
        </p>
      </Sheet>
    </div>
  );
}

function CopySummary({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <button type="button" className="gs__plain" onClick={() => void copy()}>
        <Icon name="save" size={20} /> {state === "done" ? "คัดลอกแล้ว" : "คัดลอกสรุปรอบนี้"}
      </button>
      {state === "failed" ? <p className="rs__copy">คัดลอกเองได้จากตรงนี้: {text}</p> : null}
    </>
  );
}
