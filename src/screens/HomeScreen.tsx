import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import { CollectibleIcon } from "../components/Art";
import { AdultNotice } from "../components/Chrome";
import { Icon } from "../components/Icon";
import { EggArt, PetArt } from "../components/IslandArt";
import { RenderImg } from "../components/RenderImg";
import { childSessions, COLLECTIBLES, nextCollectible } from "../data/analytics";
import { isSameDay } from "../data/format";
import { ISLAND_GAMES, islandPicture, spotVars, wordSize, type IslandPlay } from "../data/homeIsland";
import { firstLessonItem, lessonPlanOf } from "../data/lessonPlan";
import { lessonDay, lessonTriesToday, type LessonDay } from "../data/lessonToday";
import { isDoorAlone } from "../data/resultCards";
import { BEDS, bedView, eggView, ledgerOf, nowMs, PET_NAME, rewardsOf, starsFor } from "../data/rewards";
import type { AvatarSpecies, Plan, Session } from "../data/schema";
import { findChild } from "../data/store";
import { freshPlays, practiceDaysThisWeek, todayPath, type PathPlay } from "../data/todayPath";
import { haptics } from "../lib/haptics";
import { hrefFor, navigate, type Route } from "../lib/router";
import { signalKind, useConnection, useSignalSource } from "../signal/mock";
import { useLessonLog } from "./useLessonLog";
import { useRewardDB } from "./useRewardDB";
import "../styles/home.css";

type Play = IslandPlay;

/** What each game invites the child to do: the verb is the label on the island, the game's name is for screen readers. */
const PLAYS: Record<Play, { verb: string; name: string; open: (p: Plan) => boolean }> = {
  tower: { verb: "ปีนหอคอย", name: "หอคอยเมฆ", open: (p) => p.games.tower },
  plane: { verb: "บินพาเมฆยิ้ม", name: "นักบินเมฆยิ้ม", open: (p) => p.games.plane },
  balloon: { verb: "พาบอลลูนไปส่ง", name: "บอลลูน", open: (p) => p.games.balloon },
  kick: { verb: "ยิงจุดโทษ", name: "ฟุตบอล", open: (p) => p.games.kick },
  bakery: { verb: "ทำขนมให้เพื่อน", name: "ร้านขนมของเพื่อน", open: (p) => p.games.bakery },
  gate: { verb: "เปิดประตู", name: "ประตูเสียงก้องจมูก", open: (p) => p.gateEnabled },
  frog: { verb: "เรียกเพื่อน", name: "กบข้ามบึง", open: (p) => p.games.frog },
  runner: { verb: "เลือกทางวิ่ง", name: "กระต่ายวิ่ง", open: (p) => p.games.runner },
  train: { verb: "ส่งของด้วยรถไฟ", name: "รถไฟส่งของ", open: (p) => p.games.train },
};

/** Same width as in home.css: phones get the tall island, everything wider the wide one. */
const PHONE = "(max-width: 599.98px)";

/** The day's chest, rendered from the 3D chest model (2D drawing if the image cannot load). */
function ChestPic({ open }: { open: boolean }) {
  return <RenderImg key={open ? "open" : "shut"} name={open ? "chest-open" : "chest-closed"} fallback={<ChestArt open={open} />} />;
}

/** A small clay chest (lid lifted once the day's chest is open). */
function ChestArt({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 64 56" width="100%" aria-hidden="true">
      <rect x="6" y="26" width="52" height="26" rx="6" fill={open ? "#e8a33a" : "#c9c3d8"} />
      <rect x="6" y="26" width="52" height="7" fill={open ? "#c9832a" : "#b3acc6"} />
      {open ? (
        <>
          <ellipse cx="32" cy="24" rx="20" ry="6" fill="#fff3b0" />
          <path d="M8 22 Q32 -2 56 22 L56 18 Q32 -8 8 18Z" fill="#f2b84b" />
        </>
      ) : (
        <path d="M6 28 Q32 4 58 28Z" fill="#d6d0e3" />
      )}
      <rect x="27" y="30" width="10" height="12" rx="3" fill={open ? "#fff3b0" : "#e9e5f5"} />
    </svg>
  );
}

/** The last round played in this demo, if its game is still in the plan: marked "play on" among the choices. */
function lastPlay(sessions: Session[], plan: Plan): Play | null {
  const last = sessions.filter((s) => s.source !== "sample").at(-1);
  if (!last) return null;
  const play: PathPlay = isDoorAlone(last) ? "gate" : last.game;
  return play !== "listen" && PLAYS[play].open(plan) ? play : null;
}

/**
 * The rows of dots on the notepad: every time the child speaks in "ครูพาพูด" fills one dot, one row a set (the child's own
 * setting; the same dots as the bar inside the lesson). A full row lights its star. No minutes here: they are on the
 * teacher's side. The rows are "ชุด" (sets of the lesson), never "รอบ": rounds are games.
 */
function SetRows({ day }: { day: LessonDay }) {
  return (
    <ol className="pad-sets" style={{ "--dots": day.setSize } as CSSProperties}>
      {day.sets.map((s, i) => (
        <li key={i} className={`pad-set is-${s.state}`}>
          <span className="pad-set__no" aria-hidden="true">
            ชุด {i + 1}
          </span>
          <span className="pad-set__dots" role="img" aria-label={`ชุดที่ ${i + 1} พูดแล้ว ${s.filled} จาก ${day.setSize} ครั้ง`}>
            {Array.from({ length: day.setSize }, (_, d) => (
              <span key={d} className={`pad-dot${d < s.filled ? " is-on" : s.state === "now" && d === s.filled ? " is-next" : ""}`} />
            ))}
          </span>
          <span className="pad-set__star" aria-hidden="true">
            <Icon name="star" size={20} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The island: a still picture with each open game standing on it. A game the teacher turned off is not there. */
function GameIsland({ open, again, fresh, me, listRef }: { open: Play[]; again: Play | null; fresh: PathPlay[]; me: AvatarSpecies; listRef: RefObject<HTMLUListElement | null> }) {
  return (
    <div className="isle">
      <picture>
        <source media={PHONE} srcSet={`${import.meta.env.BASE_URL}renders/home-island-tall.webp`} />
        <img className="isle__ground" src={`${import.meta.env.BASE_URL}renders/home-island-wide.webp`} alt="" draggable={false} />
      </picture>
      <ul className="isle__games" ref={listRef}>
        {ISLAND_GAMES.filter((g) => open.includes(g.id)).map((g) => {
          const isNew = fresh.includes(g.id);
          const badge = again === g.id ? "เล่นต่อ" : isNew ? "ใหม่" : null;
          return (
            <li key={g.id}>
              <button
                type="button"
                className="isle-game"
                data-play={g.id}
                style={spotVars(g) as CSSProperties}
                onClick={() => {
                  haptics.buzz("tap");
                  navigate(g.id as Route);
                }}
              >
                <span className="isle-game__pic" aria-hidden="true">
                  <RenderImg key={me} name={islandPicture(g.id, me)} fallback={null} />
                </span>
                {badge ? (
                  <span className={`isle-game__badge${again === g.id ? " is-again" : ""}`} aria-hidden="true">
                    {badge}
                  </span>
                ) : null}
                <span className="isle-game__name">{PLAYS[g.id].verb}</span>
                <span className="sr-only">
                  {PLAYS[g.id].name}
                  {isNew ? " เกมใหม่" : ""}
                  {again === g.id ? " เล่นต่อจากรอบก่อน" : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Modal layer shared by the collectibles and the chest: Esc / backdrop closes, focus moves in and back out. */
function useDialog(onClose: () => void, firstRef: RefObject<HTMLElement | null>, returnTo: RefObject<HTMLElement | null>) {
  // the latest onClose without re-running the open/close effect on every Home render (focus must not jump)
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  // a passive effect on purpose: its cleanup runs after the page behind is no longer inert, so focus can go back
  useEffect(() => {
    // returnTo is set by whoever opened the dialog *before* opening it: once the page behind turns inert the
    // browser has already dropped focus from the opener, so document.activeElement is no longer it here
    const back = returnTo.current;
    (firstRef.current?.querySelector("button") ?? firstRef.current)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      back?.focus();
    };
  }, [firstRef, returnTo]);
}

/** The child's own character (picked on the island), full body · falls back to the bunny, then to nothing. */
function MeImg({ species }: { species: AvatarSpecies }) {
  const bunny = <RenderImg name="hero-bunny" fallback={<RenderImg name="avatar-bunny" fallback={null} />} />;
  return species === "bunny" ? bunny : <RenderImg key={species} name={`hero-${species}`} fallback={bunny} />;
}

function ChestDialog({ title, starsToday, nextText, onMore, onClose, returnTo, me }: { title: string; starsToday: number; nextText: string; onMore: (() => void) | null; onClose: () => void; returnTo: RefObject<HTMLElement | null>; me: AvatarSpecies }) {
  const card = useRef<HTMLDivElement>(null);
  useDialog(onClose, card, returnTo);
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={card} className="overlay__card home-chest" role="dialog" aria-modal="true" aria-labelledby="chest-title">
        <span className="home-chest__bunny" aria-hidden="true">
          <MeImg species={me} />
        </span>
        <h2 id="chest-title">{title}</h2>
        {/* the word lesson gives no stars yet: a day of only the lesson says nothing about them */}
        {starsToday > 0 ? (
          <p className="home-chest__stars">
            <Icon name="star" size={22} /> วันนี้ได้ {starsToday} ดาว
          </p>
        ) : null}
        <p className="overlay__text">{nextText}</p>
        <div className="overlay__actions">
          {onMore ? (
            <button type="button" className="btn btn--primary btn--lg btn--block" onClick={onMore}>
              <Icon name="play" size={20} /> เล่นเพิ่ม
            </button>
          ) : null}
          <button type="button" className="link-btn" onClick={onClose}>
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
}

/** ของสะสม: what the child has, and how many stars the next ones take. */
function CollectDialog({ stars, nextText, onClose, returnTo }: { stars: number; nextText: string; onClose: () => void; returnTo: RefObject<HTMLElement | null> }) {
  const card = useRef<HTMLDivElement>(null);
  useDialog(onClose, card, returnTo);
  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={card} className="overlay__card home-collect" role="dialog" aria-modal="true" aria-labelledby="collect-title">
        <div className="home-collect__head">
          <h2 id="collect-title">ของสะสม</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="ปิด">
            <Icon name="close" size={20} />
          </button>
        </div>
        <ul className="home-collect__items">
          {COLLECTIBLES.map((c) => {
            const mine = stars >= c.stars;
            return (
              <li key={c.id} className={mine ? undefined : "is-locked"}>
                <span className="home-collect__pic" aria-hidden="true">
                  <RenderImg name={`item-${c.id}`} fallback={<CollectibleIcon id={c.id} size={56} />} />
                </span>
                <strong>{c.name}</strong>
                <small>{mine ? "ได้แล้ว" : `ครบ ${c.stars} ดาว`}</small>
              </li>
            );
          })}
        </ul>
        <p className="overlay__text">
          ตอนนี้มี {stars} ดาว {nextText}
        </p>
      </div>
    </div>
  );
}

export function HomeScreen() {
  const db = useRewardDB();
  const child = findChild(db, db.activeChildId);
  const plan = child.plan;
  const conn = useConnection();
  const src = useSignalSource();
  const [chest, setChest] = useState(false);
  const [collect, setCollect] = useState(false);
  const chestRef = useRef<HTMLButtonElement>(null);
  const collectRef = useRef<HTMLButtonElement>(null);
  const gamesRef = useRef<HTMLUListElement>(null);

  const now = new Date();
  const sessions = childSessions(db, child.id);
  const cal = db.calibrations[child.id];
  const calToday = cal ? isSameDay(new Date(cal.at), now) : false;
  const log = useLessonLog();
  const firstWord = firstLessonItem(plan);
  const weekDays = practiceDaysThisWeek(sessions, now, child.id, undefined, log);
  // stars of the current signal source only (demo play and real-device practice are kept apart)
  const source = signalKind();
  const lesson = lessonDay(lessonTriesToday(log, { childId: child.id, source, now }), lessonPlanOf(plan));
  // the rounds, the chest and today's stars are of this source too, like the dots: a demo round never opens the device's chest
  const path = todayPath({ dailyMinutes: plan.dailyMinutes, sessions: childSessions(db, child.id, source), calibratedToday: calToday, now, lessonDone: lesson.complete });
  const stars = starsFor(db, child, source);
  const ledger = ledgerOf(rewardsOf(db, child.id), source);
  // the child's character (chosen on the island) plays the games on Home's island
  const me = rewardsOf(db, child.id).species;
  const egg = eggView(db, child.id, source, ledger);
  const ripe = Array.from({ length: BEDS }, (_, i) => bedView(db, child.id, source, ledger, i, nowMs(source))).filter((b) => b.ready).length;
  const islandHint = egg?.ready
    ? "ไข่พร้อมฟักแล้ว!"
    : ripe > 0
      ? "มีผักพร้อมเก็บแล้ว!"
      : egg
        ? `ลองพูดอีก ${egg.need - egg.tries} ครั้ง ${PET_NAME[egg.pet]}จะออกมา`
        : ledger.pets.length === 0
          ? "เลือกสัตว์เลี้ยงตัวแรกได้เลย"
          : "สัตว์เลี้ยง สวน และตู้เสื้อผ้า";
  /** Something on the child's island is waiting: a dot on its button says so (the words are in islandHint). */
  const islandReady = egg?.ready === true || ripe > 0;
  const next = nextCollectible(stars);
  const plays = ISLAND_GAMES.map((g) => g.id).filter((id) => PLAYS[id].open(plan));
  const closed = ISLAND_GAMES.length - plays.length;
  const again = lastPlay(sessions, plan);
  const fresh = freshPlays(sessions, child.id);
  const demo = src.kind === "mock";
  // the seed keeps a placeholder (child codes only, no real names): greet without it until an adult sets one
  const named = child.nickname.trim() !== "" && !child.nickname.startsWith("[");
  // the adult corner names the source, or what is wrong with it
  const deviceText = conn === "connecting" ? "กำลังเชื่อมต่อ…" : conn === "disconnected" ? "อุปกรณ์หลุด" : demo ? "โหมดสาธิต" : "อุปกรณ์จริง";
  const nextText = next ? `อีก ${next.stars - stars} ดาว ได้${next.name}` : "สะสมของครบทุกชิ้นแล้ว";
  const invite = firstWord.rung === 1 ? "วันนี้มาออกเสียง" : firstWord.rung === 4 ? "วันนี้มาพูดว่า" : "วันนี้มาพูดคำว่า";

  /** "เล่นเพิ่ม": one game → straight in; otherwise the island comes into view with the last game (or the first) in focus. */
  const playMore = () => {
    if (plays.length === 1) {
      navigate(plays[0] as Route);
      return;
    }
    const games = gamesRef.current;
    const first = games?.querySelector<HTMLButtonElement>(again ? `[data-play="${again}"]` : "button");
    first?.scrollIntoView({ block: "center" });
    first?.focus({ preventScroll: true });
  };

  return (
    <div className="kid-screen">
      <div className="kid-frame home" inert={chest || collect ? true : undefined}>
        <header className="home-head">
          <div className="home-head__who">
            <h1 className="home-head__name">{named ? `สวัสดี น้อง${child.nickname}` : "สวัสดีจ้า"}</h1>
            <p className="home-head__stats">
              <span className="home-stat home-stat--stars">
                <Icon name="star" size={18} /> {stars} ดาว
              </span>
              <span className="home-stat home-stat--days" title="นับวันจันทร์ถึงวันอาทิตย์">
                <Icon name="flag" size={17} /> <span className="sr-only">สัปดาห์นี้</span>ฝึก {weekDays}/7 วัน
              </span>
            </p>
          </div>

          <nav className="home-nav" aria-label="เมนูของเด็ก">
            <a className="home-nav__item is-here" href={hrefFor("home")} aria-current="page">
              <Icon name="home" size={24} /> หน้าแรก
            </a>
            <button ref={collectRef} type="button" className="home-nav__item" onClick={() => setCollect(true)}>
              <span className="home-nav__pic" aria-hidden="true">
                <RenderImg key={next?.id ?? "crown"} name={`item-${next?.id ?? "crown"}`} fallback={<CollectibleIcon id={next?.id ?? "crown"} size={30} />} />
              </span>
              ของสะสม
            </button>
            <a className="home-nav__item" href={hrefFor("island")} title={islandHint}>
              <span className="home-nav__pic" aria-hidden="true">
                {/* the egg at its crack stage, or the buddy pet: stills of the island's own 3D models */}
                {egg ? (
                  <RenderImg key={`egg-${egg.kind}-${egg.crack}`} name={`egg-${egg.kind}-${egg.crack}`} fallback={<EggArt kind={egg.kind} crack={egg.crack} size={34} />} />
                ) : (
                  <RenderImg key={`pet-${ledger.buddy ?? "puppy"}`} name={`pet-${ledger.buddy ?? "puppy"}`} fallback={<PetArt kind={ledger.buddy ?? "puppy"} size={34} />} />
                )}
                {islandReady ? <span className="home-nav__ready" /> : null}
              </span>
              เกาะของฉัน
              {islandReady ? <span className="sr-only">{islandHint}</span> : null}
            </a>
          </nav>

          {/* everything for the adult in one place (decision 14): the teacher's page, with the signal source under it */}
          <a className={`home-adult home-adult--${conn}`} href={hrefFor("dashboard")}>
            <Icon name="user" size={18} />
            <span className="home-adult__text">
              สำหรับครู <small>{deviceText}</small>
            </span>
          </a>
        </header>

        <main className="home-main">
          {/* the notepad: today's word, the lesson "ครูพาพูด" (#/lesson) and the day's tries */}
          <section className="pad" aria-labelledby="pad-title">
            <span className="pad__rings" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => (
                <span key={i} />
              ))}
            </span>
            <div className="pad__word">
              <h2 id="pad-title">
                <span className="pad__invite">{invite}</span> <span className={`pad__text pad__text--${wordSize(firstWord.text)}`}>{firstWord.text}</span>
              </h2>
              <div className="pad__stickers" aria-hidden="true">
                <span className="pad__bunny">
                  <RenderImg name="hero-bunny" fallback={null} />
                </span>
                <span className="pad__pic">{firstWord.id === "p-syl-uu" ? <RenderImg name="friend-crab" fallback={null} /> : <span className="pad__emoji">{firstWord.pic}</span>}</span>
              </div>
              <a className="pad__go" href={hrefFor("lesson")} onClick={() => haptics.buzz("tap")}>
                <Icon name="play" size={26} /> ฝึกกับกระต่าย
              </a>
            </div>

            <div className="pad__day">
              <div className="pad__count">
                <p>
                  พูดแล้ว {lesson.spoken} / {lesson.goal} ครั้ง
                </p>
                <a className={`pad__mic${calToday ? " is-done" : ""}`} href={hrefFor("calibrate")}>
                  <Icon name={calToday ? "check" : "mic"} size={18} /> {calToday ? "เช็กไมค์แล้ว" : "เช็กไมค์ก่อน"}
                </a>
              </div>
              <SetRows day={lesson} />
              {path.chestOpen ? (
                <button
                  ref={chestRef}
                  type="button"
                  className="pad__chest is-open"
                  onClick={() => {
                    // the day's chest: one reward buzz per child per day (opening it again later stays quiet)
                    haptics.buzz("reward", { key: `chest:${child.id}:${source}:${now.toDateString()}` });
                    setChest(true);
                  }}
                >
                  <span className="pad__chest-pic" aria-hidden="true">
                    <ChestPic open />
                  </span>
                  เปิดหีบรางวัลของวันนี้
                </button>
              ) : (
                <p className="pad__chest">
                  <span className="pad__chest-pic" aria-hidden="true">
                    <ChestPic open={false} />
                  </span>
                  <span>
                    พูดครบ {lesson.sets.length} ชุด ได้เปิดหีบรางวัล
                    {plays.length > 0 ? (
                      <small>
                        หรือเล่นเกมให้ครบ {path.rounds} รอบ ตอนนี้ {path.played} รอบ
                      </small>
                    ) : null}
                  </span>
                </p>
              )}
            </div>
          </section>

          <section className="home-games" aria-labelledby="games-title">
            <h2 id="games-title" className="home-games__title">
              เลือกเกมบนเกาะ
            </h2>
            {plays.length === 0 ? <p className="home-games__note">ครูยังไม่ได้เปิดเกม ให้ผู้ใหญ่ช่วยดูแผนการฝึกนะ</p> : null}
            <GameIsland open={plays} again={again} fresh={fresh} me={me} listRef={gamesRef} />
          </section>
        </main>

        <footer className="home-foot">
          {closed > 0 && plays.length > 0 ? <p>เกมอื่นจะเปิดเมื่อครูตั้งไว้ในแผน</p> : null}
          <AdultNotice className="home-foot__notice" />
          <p>
            รหัสเด็ก {child.id} · เป้าวันนี้ {lesson.goal} ครั้ง · เวลาฝึกและรายละเอียดอยู่หน้า “สำหรับครู” ·{" "}
            {demo ? "โหมดสาธิต ค่าในเกมมาจากสัญญาณจำลอง ยังไม่ได้ต่ออุปกรณ์จริง" : "ค่าในเกมมาจากอุปกรณ์จริงที่ต่อไว้"} · ดาวและวันที่ฝึกมีข้อมูลตัวอย่างรวมอยู่
          </p>
        </footer>
      </div>

      {collect ? <CollectDialog stars={stars} nextText={nextText} onClose={() => setCollect(false)} returnTo={collectRef} /> : null}
      {chest ? (
        <ChestDialog
          me={me}
          title={path.complete ? "ครบรอบวันนี้แล้ว!" : "วันนี้พูดครบแล้ว!"}
          starsToday={path.starsToday}
          nextText={nextText}
          onMore={
            plays.length > 0
              ? () => {
                  // close the chest first so its focus-return and the inert page are done before focus moves on
                  flushSync(() => setChest(false));
                  playMore();
                }
              : null
          }
          onClose={() => setChest(false)}
          returnTo={chestRef}
        />
      ) : null}
    </div>
  );
}
