import { useRef, type RefObject } from "react";
import { childSessions, COLLECTIBLES, nextCollectible } from "../data/analytics";
import { BEDS, bedView, eggView, ledgerOf, nowMs, PET_NAME, rewardsOf, starsFor } from "../data/rewards";
import { findChild } from "../data/store";
import { practiceDaysThisWeek } from "../data/todayPath";
import { useDialog } from "../lib/useDialog";
import { hrefFor } from "../lib/router";
import { useLessonLog } from "../screens/useLessonLog";
import { useRewardDB } from "../screens/useRewardDB";
import { signalKind, useConnection, useSignalSource } from "../signal/mock";
import { nextItemText } from "../data/nextItem";
import { CollectibleIcon } from "./Art";
import { Icon } from "./Icon";
import { EggArt, PetArt } from "./IslandArt";
import { RenderImg } from "./RenderImg";
import "../styles/kidhead.css";

/**
 * The top of the child's pages (Home and เกาะของฉัน): greeting, the oval menu and the adult corner. The page that shows it
 * renders <CollectDialog> itself, beside its frame, so the frame can be inert while the dialog is open.
 */
export function KidHead({ here, onCollect, collectRef }: { here: "home" | "island"; onCollect: () => void; collectRef: RefObject<HTMLButtonElement | null> }) {
  const db = useRewardDB();
  const child = findChild(db, db.activeChildId);
  const conn = useConnection();
  const demo = useSignalSource().kind === "mock";
  const log = useLessonLog();
  // stars of the current signal source only (demo play and real-device practice are kept apart)
  const source = signalKind();
  const stars = starsFor(db, child, source);
  const next = nextCollectible(stars);
  const weekDays = practiceDaysThisWeek(childSessions(db, child.id), new Date(), child.id, undefined, log);
  const ledger = ledgerOf(rewardsOf(db, child.id), source);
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
  // the seed keeps a placeholder (child codes only, no real names): greet without it until an adult sets one
  const named = child.nickname.trim() !== "" && !child.nickname.startsWith("[");
  // the adult corner names the source, or what is wrong with it
  const deviceText = conn === "connecting" ? "กำลังเชื่อมต่อ…" : conn === "disconnected" ? "อุปกรณ์หลุด" : demo ? "โหมดสาธิต" : "อุปกรณ์จริง";
  // on the island the page's own title is the heading
  const Name = here === "home" ? "h1" : "p";

  return (
    <header className="home-head">
      <div className="home-head__who">
        <Name className="home-head__name">{named ? `สวัสดี น้อง${child.nickname}` : "สวัสดีจ้า"}</Name>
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
        <a className={`home-nav__item${here === "home" ? " is-here" : ""}`} href={hrefFor("home")} aria-current={here === "home" ? "page" : undefined}>
          <Icon name="home" size={24} /> หน้าแรก
        </a>
        <button ref={collectRef} type="button" className="home-nav__item" onClick={onCollect}>
          <span className="home-nav__pic" aria-hidden="true">
            <RenderImg key={next?.id ?? "crown"} name={`item-${next?.id ?? "crown"}`} fallback={<CollectibleIcon id={next?.id ?? "crown"} size={30} />} />
          </span>
          ของสะสม
        </button>
        <a className={`home-nav__item${here === "island" ? " is-here" : ""}`} href={hrefFor("island")} aria-current={here === "island" ? "page" : undefined} title={islandHint}>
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
        <span className="home-adult__icon" aria-hidden="true">
          <Icon name="user" size={24} />
        </span>
        <span className="home-adult__text">
          สำหรับครู <small>{deviceText}</small>
        </span>
      </a>
    </header>
  );
}

/** ของสะสม: what the child has, and how many stars the next ones take. */
export function CollectDialog({ onClose, returnTo }: { onClose: () => void; returnTo: RefObject<HTMLElement | null> }) {
  const db = useRewardDB();
  const stars = starsFor(db, findChild(db, db.activeChildId), signalKind());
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
          ตอนนี้มี {stars} ดาว {nextItemText(stars)}
        </p>
      </div>
    </div>
  );
}
