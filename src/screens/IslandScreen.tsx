import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../components/Icon";
import { StageNote } from "../components/StageNote";
import { AdultNotice } from "../components/Chrome";
import { CollectDialog, KidHead } from "../components/KidHead";
import { EggArt, PetArt, PlantArt, SpeciesArt, WearArt } from "../components/IslandArt";
import { RenderImg } from "../components/RenderImg";
import {
  adoptStarter,
  attemptsOnDay,
  bedDrops,
  BEDS,
  bedView,
  chooseEgg,
  chooseSpecies,
  dayKey,
  dayOffset,
  EGGS,
  eggView,
  harvestBed,
  hatchEgg,
  ledgerOf,
  nowMs,
  outfitOf,
  PET_NAME,
  PLANTS,
  plantSeed,
  rewardsOf,
  setBuddy,
  setDayOffset,
  SPECIES,
  STAGE_NAME,
  STARTER_PETS,
  toggleWear,
  wearViews,
  wornIds,
} from "../data/rewards";
import type { AvatarSpecies, Child, EggKind, PetKind, PlantKind, RewardLedger, SignalKind } from "../data/schema";
import { useActiveChild } from "../data/store";
import { useReducedMotion } from "../lib/hooks";
import { hrefFor } from "../lib/router";
import { haptics } from "../lib/haptics";
import { showToast } from "../lib/toast";
import { signalKind, useSignalSource } from "../signal/mock";
import { stageMode, useGfx } from "../three/gfx";
import { firstIslandTab, forgetIslandTab } from "./islandTab";
import { ISLAND_LABELS, ISLAND_VIEW, PET_SPOTS, SPOT, stagePoint, type IslandTab } from "../three/islandLayout";
import { World3D } from "../three/World3D";
import "../styles/island.css";
import { useRewardDB } from "./useRewardDB";

const TABS: { id: IslandTab; label: string }[] = [
  { id: "me", label: "แต่งตัว" },
  { id: "pets", label: "สัตว์เลี้ยง" },
  { id: "garden", label: "สวน" },
];

const plantName = (k: PlantKind) => PLANTS.find((p) => p.id === k)?.name ?? k;

/** What the child saw on the island last time (this tab): the scene starts from it and grows to today, so progress shows. */
const SEEN_KEY = "nasal-trainer-demo:island-seen";

function readSeen(key: string): { beds: string; egg: string } | null {
  try {
    const v = sessionStorage.getItem(`${SEEN_KEY}:${key}`);
    return v ? (JSON.parse(v) as { beds: string; egg: string }) : null;
  } catch {
    return null;
  }
}

function writeSeen(key: string, v: { beds: string; egg: string }): void {
  try {
    sessionStorage.setItem(`${SEEN_KEY}:${key}`, JSON.stringify(v));
  } catch {
    // per-tab nicety only
  }
}

/** Beds as last seen where the same plant has grown since (then the scene shows it growing), otherwise as now. */
function blendBeds(seen: string, now: string): string {
  const old = seen.split(",");
  return now
    .split(",")
    .map((cur, i) => {
      const was = old[i];
      if (!cur || !was) return cur;
      const [k1, s1] = was.split(":");
      const [k2, s2] = cur.split(":");
      return k1 === k2 && Number(s1) < Number(s2) ? was : cur;
    })
    .join(",");
}

/** The egg as last seen if the same egg has cracked more since. */
function blendEgg(seen: string, now: string): string {
  if (!seen || !now) return now;
  const [k1, c1] = seen.split(":");
  const [k2, c2] = now.split(":");
  return k1 === k2 && Number(c1) < Number(c2) ? seen : now;
}

/** What just happened on the island (the 3D scene plays it once; the data has already changed). */
type IslandFx = { type: "hatch"; egg: EggKind } | { type: "pick"; bed: number; kind: PlantKind } | { type: "cheer" };

function MePanel({ child, source, onFx }: { child: Child; source: SignalKind; onFx: (fx: IslandFx) => void }) {
  const d = useRewardDB();
  const r = rewardsOf(d, child.id);
  const views = wearViews(d, child, source);
  const worn = new Set(wornIds(d, child, source));
  return (
    <div className="island-panel">
      <h2 className="island-panel__title">เลือกตัวละคร</h2>
      <ul className="island-grid island-grid--species">
        {SPECIES.map((s) => (
          <li key={s.id}>
            <button type="button" className="island-tile" aria-pressed={r.species === s.id} onClick={() => {
                chooseSpecies(child.id, s.id);
                onFx({ type: "cheer" });
              }}>
              <RenderImg className="island-pic island-pic--64" name={`avatar-${s.id}`} fallback={<SpeciesArt id={s.id} size={64} />} />
              <span className="island-tile__name">{s.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <h2 className="island-panel__title">ตู้เสื้อผ้า</h2>
      <p className="island-panel__hint">แตะเพื่อใส่หรือถอด ใส่ได้ตำแหน่งละชิ้น</p>
      <ul className="island-grid">
        {views.map((w) => (
          <li key={w.id}>
            <button
              type="button"
              className={`island-tile${w.unlocked ? "" : " is-locked"}`}
              aria-pressed={w.unlocked ? worn.has(w.id) : undefined}
              disabled={!w.unlocked}
              onClick={() => {
                toggleWear(child, source, w.id);
                onFx({ type: "cheer" });
              }}
            >
              <RenderImg key={`${w.id}-${r.species}`} className="island-pic island-pic--wear" name={`wear-${w.id}-${r.species}`} fallback={<WearArt id={w.id} size={48} />} />
              <span className="island-tile__name">{w.name}</span>
              <span className="island-tile__state">
                {w.unlocked ? (worn.has(w.id) ? "ใส่อยู่" : "แตะเพื่อใส่") : `อีก ${w.left} ${w.unit}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PetsPanel({ child, source, l, onFx }: { child: Child; source: SignalKind; l: RewardLedger; onFx: (fx: IslandFx) => void }) {
  const d = useRewardDB();
  const egg = eggView(d, child.id, source, l);
  const eggsLeft = EGGS.filter((e) => !l.pets.includes(e.pet));
  // buttons that disappear after use hand focus to their section heading (keyboard users keep their place)
  const eggTitle = useRef<HTMLHeadingElement>(null);
  const focusEgg = () => requestAnimationFrame(() => eggTitle.current?.focus());
  const hatch = () => {
    const kind = egg?.kind;
    const pet = hatchEgg(child.id, source);
    if (pet && kind) {
      haptics.buzz("reward");
      showToast(`${PET_NAME[pet]}ออกมาแล้ว!`);
      onFx({ type: "hatch", egg: kind });
      focusEgg();
    }
  };
  return (
    <div className="island-panel">
      {l.pets.length === 0 ? (
        <>
          <h2 className="island-panel__title">เลือกเพื่อนตัวแรกได้เลย</h2>
          <ul className="island-grid island-grid--two">
            {STARTER_PETS.map((p) => (
              <li key={p}>
                <button
                  type="button"
                  className="island-tile"
                  onClick={() => {
                    haptics.buzz("tap");
                    adoptStarter(child.id, source, p);
                    focusEgg();
                  }}
                >
                  <RenderImg className="island-pic island-pic--72" name={`pet-${p}`} fallback={<PetArt kind={p} size={72} />} />
                  <span className="island-tile__name">{PET_NAME[p]}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <h2 ref={eggTitle} tabIndex={-1} className="island-panel__title">
        ไข่
      </h2>
      {egg ? (
        <div className="island-egg">
          <RenderImg key={`${egg.kind}-${egg.crack}`} className="island-pic island-pic--96" name={`egg-${egg.kind}-${egg.crack}`} fallback={<EggArt kind={egg.kind} crack={egg.crack} size={96} />} />
          <div className="island-egg__text">
            <p className="island-egg__line">
              {egg.ready ? "ไข่พร้อมฟักแล้ว!" : `ลองพูดอีก ${egg.need - egg.tries} ครั้ง ${PET_NAME[egg.pet]}จะออกมา`}
            </p>
            <div className="island-meter" role="progressbar" aria-label="ความคืบหน้าของไข่" aria-valuemin={0} aria-valuemax={egg.need} aria-valuenow={egg.tries}>
              <span style={{ width: `${(egg.tries / egg.need) * 100}%` }} />
            </div>
            {egg.ready ? (
              <button type="button" className="btn btn--primary" onClick={hatch}>
                ฟักไข่
              </button>
            ) : (
              <p className="island-panel__hint">นับจากการลองพูดในเกมและในครูพาพูด หลังเลือกไข่ใบนี้</p>
            )}
          </div>
        </div>
      ) : eggsLeft.length > 0 ? (
        <>
          <p className="island-panel__hint">เลือกไข่ที่อยากฟัก รู้ก่อนเลยว่ามีใครอยู่ข้างใน</p>
          <ul className="island-grid island-grid--eggs">
            {eggsLeft.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="island-tile"
                  onClick={() => {
                    chooseEgg(child.id, source, e.id);
                    focusEgg();
                  }}
                >
                  <RenderImg className="island-pic island-pic--72" name={`egg-${e.id}-0`} fallback={<EggArt kind={e.id} size={64} />} />
                  <span>
                    <span className="island-tile__name">{e.name}</span>
                    <span className="island-tile__state">มี{PET_NAME[e.pet]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="island-panel__hint">ฟักครบทุกใบแล้ว!</p>
      )}

      {l.pets.length > 0 ? (
        <>
          <h2 className="island-panel__title">เพื่อนของฉัน</h2>
          <p className="island-panel__hint">แตะเพื่อเลือกตัวที่จะพาไปด้วย</p>
          <ul className="island-grid">
            {l.pets.map((p) => (
              <li key={p}>
                <button type="button" className="island-tile" aria-pressed={l.buddy === p} onClick={() => setBuddy(child.id, source, l.buddy === p ? null : p)}>
                  <RenderImg className="island-pic island-pic--64" name={`pet-${p}`} fallback={<PetArt kind={p} size={64} />} />
                  <span className="island-tile__name">{PET_NAME[p]}</span>
                  <span className="island-tile__state">{l.buddy === p ? "พาไปด้วย" : "อยู่บนเกาะ"}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** One drop a try, up to the plant's next stage (the words beside it say the same). */
function Drops({ drops }: { drops: { filled: number; total: number } | null }) {
  if (!drops) return null;
  return (
    <span className="island-drops" aria-hidden="true">
      {Array.from({ length: drops.total }, (_, i) => (
        <i key={i} className={i < drops.filled ? "is-on" : undefined} />
      ))}
    </span>
  );
}

function GardenPanel({ child, source, l, onFx }: { child: Child; source: SignalKind; l: RewardLedger; onFx: (fx: IslandFx) => void }) {
  const d = useRewardDB();
  const now = nowMs(source);
  const beds = Array.from({ length: BEDS }, (_, i) => bedView(d, child.id, source, l, i, now));
  const [choosing, setChoosing] = useState<number | null>(null);
  const picked = Object.entries(l.harvest).filter(([, n]) => (n ?? 0) > 0);
  const gardenTitle = useRef<HTMLHeadingElement>(null);
  const chooser = useRef<HTMLDivElement>(null);
  const focusGarden = () => requestAnimationFrame(() => gardenTitle.current?.focus());
  // the seed choice opens in place of its button: focus its first seed
  useEffect(() => {
    if (choosing !== null) chooser.current?.querySelector("button")?.focus();
  }, [choosing]);
  const pick = (i: number) => {
    const kind = harvestBed(child.id, source, i);
    if (kind) {
      haptics.buzz("reward");
      showToast(`เก็บ${plantName(kind)}แล้ว!`);
      onFx({ type: "pick", bed: i, kind });
      focusGarden();
    }
  };
  return (
    <div className="island-panel">
      <h2 ref={gardenTitle} tabIndex={-1} className="island-panel__title">
        แปลงผัก
      </h2>
      <p className="island-panel__hint">ทุกครั้งที่ลองพูด ต้นไม้ได้น้ำหนึ่งหยด ไม่เหี่ยว ไม่ต้องรีบ</p>
      <ul className="island-beds">
        {beds.map((b) => (
          <li key={b.index} className="island-bed">
            <RenderImg
              key={`${b.kind ?? "empty"}-${b.stage}`}
              className="island-pic island-pic--92"
              name={b.kind ? `plant-${b.kind}-${Math.max(0, Math.min(3, b.stage))}` : "plant-empty"}
              fallback={<PlantArt kind={b.kind} stage={b.stage} size={92} />}
            />
            {b.kind ? (
              <>
                <div className="island-bed__text">
                  <p className="island-bed__name">{plantName(b.kind)}</p>
                  <p className="island-bed__state">
                    {STAGE_NAME[b.stage]} {b.ready ? "" : b.waitTomorrow ? "พรุ่งนี้มาเก็บได้" : `ลองพูดอีก ${b.toNext ?? 0} ครั้ง ต้นจะโต`}
                  </p>
                  <Drops drops={bedDrops(b)} />
                </div>
                {b.ready ? (
                  <button type="button" className="btn btn--primary" aria-label={`เก็บ${plantName(b.kind)}`} onClick={() => pick(b.index)}>
                    เก็บเลย
                  </button>
                ) : null}
              </>
            ) : choosing === b.index ? (
              <div ref={chooser} className="island-bed__choose" role="group" aria-label={`เลือกเมล็ดสำหรับแปลงที่ ${b.index + 1}`}>
                {PLANTS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="island-chip"
                    onClick={() => {
                      plantSeed(child.id, source, b.index, p.id);
                      setChoosing(null);
                      focusGarden();
                    }}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="island-bed__text">
                  <p className="island-bed__name">แปลงว่าง</p>
                  <p className="island-bed__state">เลือกเมล็ดมาปลูก</p>
                </div>
                <button type="button" className="btn btn--secondary" onClick={() => setChoosing(b.index)}>
                  ปลูกต้นไม้
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {picked.length > 0 ? (
        <p className="island-panel__hint">เก็บแล้ว: {picked.map(([k, n]) => `${plantName(k as PlantKind)} ${n}`).join(" · ")}</p>
      ) : null}
    </div>
  );
}

const at = (p: [number, number, number]): CSSProperties => {
  const s = stagePoint(p);
  return { left: `${s.x}%`, top: `${s.y}%` };
};

/** The island without WebGL: a still of the same scene with the child's own things standing on it. */
function StillIsland({ species, buddy, pets, egg, beds }: { species: AvatarSpecies; buddy: PetKind | null; pets: PetKind[]; egg: string; beds: string }) {
  const [eggKind, crack] = egg.split(":");
  return (
    <>
      <RenderImg className="isl-still__ground" name="my-island" fallback={null} />
      {beds.split(",").map((b, i) =>
        b ? (
          <span key={i} className="isl-still isl-still--plant" style={at([SPOT.garden[0] + (i - 1) * 1.5, 0, SPOT.garden[2] + 0.1])}>
            <RenderImg key={b} name={`plant-${b.replace(":", "-")}`} fallback={null} />
          </span>
        ) : null,
      )}
      {egg ? (
        <span className="isl-still isl-still--egg" style={at([SPOT.nest[0], 0, SPOT.nest[2] + 0.5])}>
          <RenderImg key={egg} name={`egg-${eggKind}-${crack}`} fallback={<EggArt kind={eggKind as EggKind} size={64} />} />
        </span>
      ) : null}
      {pets.map((p, i) => (
        <span key={p} className="isl-still isl-still--pet" style={at(PET_SPOTS[i % PET_SPOTS.length])}>
          <RenderImg name={`pet-${p}`} fallback={<PetArt kind={p} size={64} />} />
        </span>
      ))}
      <span className="isl-still isl-still--me" style={at([SPOT.me[0], 0, SPOT.me[2] + 0.4])}>
        <RenderImg key={species} name={`hero-${species}`} fallback={<SpeciesArt id={species} size={110} />} />
      </span>
      {buddy ? (
        <span className="isl-still isl-still--pet" style={at(SPOT.buddy)}>
          <RenderImg key={buddy} name={`pet-${buddy}`} fallback={<PetArt kind={buddy} size={64} />} />
        </span>
      ) : null}
    </>
  );
}

/** Demo-only: move the demo clock to tomorrow so the garden can be shown without waiting a real night. */
function DemoDayTool({ onChange }: { onChange: () => void }) {
  const off = dayOffset();
  return (
    <section className="island-demo" aria-label="เครื่องมือสาธิตสำหรับผู้ใหญ่">
      <p>
        <strong>สาธิตเท่านั้น:</strong> เลื่อนวันจำลองเพื่อดูสวนโตข้ามวัน {off > 0 ? `(ตอนนี้ +${off} วัน)` : ""}
      </p>
      <div className="island-demo__row">
        <button
          type="button"
          className="quiet-btn"
          onClick={() => {
            setDayOffset(off + 1);
            onChange();
          }}
        >
          ข้ามไปวันพรุ่งนี้
        </button>
        {off > 0 ? (
          <button
            type="button"
            className="quiet-btn"
            onClick={() => {
              setDayOffset(0);
              onChange();
            }}
          >
            กลับวันจริง
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function IslandScreen() {
  const d = useRewardDB();
  const child = useActiveChild();
  useSignalSource();
  const source = signalKind();
  const [tab, setTab] = useState<IslandTab>(firstIslandTab);
  useEffect(forgetIslandTab, []);
  const [, setTick] = useState(0);
  const [collect, setCollect] = useState(false);
  const collectRef = useRef<HTMLButtonElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const mode = stageMode(useGfx());
  const reduced = useReducedMotion();
  const r = rewardsOf(d, child.id);
  const l = ledgerOf(r, source);
  const today = attemptsOnDay(d, child.id, source, dayKey(nowMs(source)));
  const egg = eggView(d, child.id, source, l);
  const now = nowMs(source);
  const beds = Array.from({ length: BEDS }, (_, i) => bedView(d, child.id, source, l, i, now));

  // a hatch / pick keeps the old egg or plant on screen for the length of its animation (the data already moved on)
  const [fx, setFx] = useState({ hatchSeq: 0, hatching: null as EggKind | null, pickSeq: 0, pickBed: -1, picking: null as PlantKind | null, cheerSeq: 0 });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onFx = (e: IslandFx) => {
    window.clearTimeout(timer.current);
    if (e.type === "hatch") {
      setFx((f) => ({ ...f, hatchSeq: f.hatchSeq + 1, hatching: e.egg }));
      timer.current = window.setTimeout(() => setFx((f) => ({ ...f, hatching: null })), reduced ? 2200 : 1700);
    } else if (e.type === "pick") {
      setFx((f) => ({ ...f, pickSeq: f.pickSeq + 1, pickBed: e.bed, picking: e.kind }));
      timer.current = window.setTimeout(() => setFx((f) => ({ ...f, picking: null })), reduced ? 500 : 1100);
    } else setFx((f) => ({ ...f, cheerSeq: f.cheerSeq + 1 }));
  };
  const eggProp = fx.hatching ? `${fx.hatching}:3:1` : egg ? `${egg.kind}:${egg.crack}:${egg.ready ? 1 : 0}` : "";
  const bedsProp = beds.map((b) => (fx.picking && b.index === fx.pickBed ? `${fx.picking}:3` : b.kind ? `${b.kind}:${b.stage}` : "")).join(",");
  const is3d = mode.kind === "3d";

  // coming back after a game: show last time first, then grow to now (the plant pops, the can pours, the egg cracks)
  const seenKey = `${child.id}:${source}`;
  const [seenAtMount] = useState(() => readSeen(seenKey));
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setRevealed(true), reduced ? 300 : 900);
    return () => window.clearTimeout(id);
  }, [reduced]);
  useEffect(() => {
    if (revealed) writeSeen(seenKey, { beds: bedsProp, egg: eggProp });
  }, [revealed, seenKey, bedsProp, eggProp]);
  const seen = seenAtMount;
  const shownBeds = !revealed && seen ? blendBeds(seen.beds, bedsProp) : bedsProp;
  const shownEgg = !revealed && seen && !fx.hatching ? blendEgg(seen.egg, eggProp) : eggProp;

  return (
    <div className="kid-screen">
      <div className="kid-frame home isl" inert={collect ? true : undefined}>
        <KidHead here="island" onCollect={() => setCollect(true)} collectRef={collectRef} />

        <main className="isl-main">
          <h1 className="sr-only">เกาะของฉัน</h1>

          <div className="isl-view">
            {/* the picture is for looking and quick taps; everything on it is also in the notepad's tabs, for keyboards and readers */}
            <div className="isl-stage" style={{ aspectRatio: ISLAND_VIEW.aspect }} aria-hidden="true">
              {is3d ? (
                <World3D
                  kind="island"
                  tier={mode.tier}
                  active={!collect}
                  reduced={reduced}
                  species={r.species}
                  outfit={outfitOf(d, child, source)}
                  buddy={l.buddy ?? ""}
                  pets={l.pets.filter((p) => p !== l.buddy).join(",")}
                  egg={shownEgg}
                  beds={shownBeds}
                  hatchSeq={fx.hatchSeq}
                  pickSeq={fx.pickSeq}
                  pickBed={fx.pickBed}
                  cheerSeq={fx.cheerSeq}
                />
              ) : (
                <StillIsland species={r.species} buddy={l.buddy} pets={l.pets.filter((p) => p !== l.buddy)} egg={shownEgg} beds={shownBeds} />
              )}
              {ISLAND_LABELS.map((p) => (
                <button
                  key={p.tab}
                  type="button"
                  tabIndex={-1}
                  className={`isl-label${tab === p.tab ? " is-here" : ""}`}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  onClick={() => {
                    haptics.buzz("tap");
                    setTab(p.tab);
                    // on a phone the notepad is under the island: bring its tabs into view, no further than needed
                    tabsRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
                  }}
                >
                  <span>{TABS.find((t) => t.id === p.tab)?.label}</span>
                </button>
              ))}
            </div>
            <StageNote mode={mode} />
          </div>

          <section className="pad isl-pad" aria-label="ของในเกาะ">
            <span className="pad__rings" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => (
                <span key={i} />
              ))}
            </span>
            <div ref={tabsRef} className="island__tabs" role="tablist" aria-label="ของในเกาะ">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`island-tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls="island-panel"
                  className="island__tab"
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div id="island-panel" role="tabpanel" aria-labelledby={`island-tab-${tab}`}>
              {tab === "me" ? (
                <MePanel child={child} source={source} onFx={onFx} />
              ) : tab === "pets" ? (
                <PetsPanel child={child} source={source} l={l} onFx={onFx} />
              ) : (
                <GardenPanel child={child} source={source} l={l} onFx={onFx} />
              )}
            </div>
            <div className="isl-pad__foot">
              <p>
                วันนี้ลองพูดแล้ว <strong>{today} ครั้ง</strong>
              </p>
              <a className="pad__go" href={hrefFor("home")} onClick={() => haptics.buzz("tap")}>
                <Icon name="play" size={24} /> ไปเล่นกัน
              </a>
            </div>
          </section>
        </main>

        <footer className="home-foot">
          <p>
            ของในเกาะโตจากการลองพูดในเกมและในครูพาพูดที่ตรวจพบและสัญญาณใช้ได้เท่านั้น ไม่มีของสุ่ม ไม่มีการซื้อ ไม่มีของหายเมื่อไม่ได้มาเล่น
            {source === "demo" ? " · ของที่ได้ในโหมดสาธิตแยกจากของที่ได้กับอุปกรณ์จริง" : ""}
          </p>
          <AdultNotice className="home-foot__notice" />
          {source === "demo" ? <DemoDayTool onChange={() => setTick((n) => n + 1)} /> : null}
        </footer>
      </div>
      {collect ? <CollectDialog onClose={() => setCollect(false)} returnTo={collectRef} /> : null}
    </div>
  );
}
