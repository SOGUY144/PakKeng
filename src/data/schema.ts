import type { DailyCheckDetail, DailyCheckOutcome } from "../signal/calc/dailyCheck";
import type { ChildRegistration } from "./registration";

export type GameId = "runner" | "balloon" | "frog" | "kick" | "tower" | "train" | "plane" | "bakery";
/**
 * What a saved round can be: a game of the plan, or "listen" (ฟังแล้วแตะ), the listening game offered when the daily
 * check cannot vouch for the device. "listen" measures nothing, so it is not a game of the plan (GameId) and its
 * rounds are built only by data/listenRound.ts.
 */
export type SessionGame = GameId | "listen";
export type Level = 1 | 2 | 3;

/** แผนการฝึกที่นักแก้ไขการพูดตั้งต่อเด็กหนึ่งคน — แหล่งเดียวของเกณฑ์ทุกค่าในเกม */
export interface Plan {
  /** ชุดคำด้านปาก (โจทย์ของเกมวิ่งและบอลลูน) */
  words: string[];
  /** คำนาสิกสำหรับด่านประตู */
  nasalWords: string[];
  /** เกณฑ์ด้านปาก: ออกปากอย่างน้อย (%) */
  oralThreshold: number;
  /** เกณฑ์ด่านนาสิก: ออกจมูกอย่างน้อย (%) */
  gateThreshold: number;
  /** เวลาเป้าหมายต่อวัน (นาที) */
  dailyMinutes: number;
  /** เวลาสะสมในโซนของบอลลูนต่อหนึ่งลูก (วินาที) */
  balloonHoldSec: number;
  level: Level;
  games: Record<GameId, boolean>;
  gateEnabled: boolean;
  /** ชุดคำของด่านเรียกเพื่อน (id ใน CALL_WORDS) — ไม่มี = ใช้ชุดตั้งต้น */
  callWords?: string[];
  /** บทเรียน “ครูพาพูด” ของเด็กคนนี้ — ไม่มี = ใช้ค่าตั้งต้น (อ่านผ่าน lessonPlanOf ใน lessonPlan.ts เสมอ) */
  lesson?: LessonSetting;
  updatedAt: string;
}

export interface LessonSetting {
  /** Word-bank ids in the order they are practised; the first one opens the lesson. */
  items: string[];
  /** Usable tries in a set, and sets in a day. */
  setSize: number;
  setsPerDay: number;
}

export interface Child {
  /** The child's code (e.g. "C-014") — never a name. */
  id: string;
  /** Placeholder only — never a real name. */
  nickname: string;
  plan: Plan;
  /** Stars from the seeded sample history (demo rounds add on top). */
  sampleStars: number;
  /**
   * Clinical registration (velopharyngeal closure, fistula, goals, consent) — see registration.ts. Absent = not
   * registered yet (the seeded sample children and every child saved by v1 data): nothing is ever invented for them.
   */
  registration?: ChildRegistration;
}

export interface GateSummary {
  attempts: number;
  /** Attempts whose signal was usable (not clipped, not too quiet); older rounds have none. */
  usable?: number;
  passed: number;
  meanNasal: number | null;
  opened: boolean;
  skipped: boolean;
}

export interface BalloonSummary {
  completed: number;
  target: number;
  inZoneSec: number;
  speakingSec: number;
  holdSec: number;
}

export interface FrogSummary {
  steps: number;
  target: number;
}

/** One round of penalty kicks: goals scored by voice out of the balls in the round, against the team the child picked. */
export interface KickSummary {
  goals: number;
  shots: number;
  team: string;
}

/**
 * One climb of the cloud tower: floors reached by a jump on a usable word, out of the floors of the round.
 * Skipped floors (the cloud lift) are counted apart and never as speech. `path` = the side the child picked.
 */
export interface TowerSummary {
  floors: number;
  total: number;
  skipped: number;
  path: string;
}

/**
 * One delivery of the train: legs ridden on a usable word, out of the legs of the round. Coasted legs (skip) are counted
 * apart and never as speech. `cargo` = what the child picked to deliver (its receiver is in src/data/trainCargo.ts).
 */
export interface TrainSummary {
  legs: number;
  total: number;
  coasted: number;
  cargo: string;
}

/**
 * One flight of the bubble pilot: clouds popped and hail rolled past on a usable word (on target in adventure), out
 * of the encounters. Drifted (3 tries below target) and skipped ones are counted apart and never as a miss against the
 * child. `nasal*` = attempts on nasal words (hail), kept apart from the oral-word attempts of the session.
 */
export interface PlaneSummary {
  hits: number;
  total: number;
  drifted: number;
  skipped: number;
  level: "easy" | "adventure";
  nasalAttempts: number;
  nasalPassed: number;
  nasalMean: number | null;
}

/** One round of the animal bakery: customers who got their whole order on usable words, out of the customers. */
export interface BakerySummary {
  served: number;
  customers: number;
  toppings: number;
  level: "word" | "phrase";
}

/** สรุปรายคำของด่านเรียกเพื่อน — เก็บเท่าที่จำเป็น: ไม่มีเสียงดิบ มีแต่จำนวนครั้งและค่าเฉลี่ย */
export interface CallWordSummary {
  id: string;
  word: string;
  resonance: "oral" | "nasal";
  listens: number;
  /** Detected speech segments while the game listened. */
  attempts: number;
  /** Attempts whose signal was usable. */
  usable: number;
  /** Unusable attempts by reason (device/signal trouble, not the child's failure). */
  issues: { quiet: number; loud: number; lost: number; channel: number };
  /** Mean nasal % of usable attempts — descriptive, judged per word type by the therapist. */
  meanNasal: number | null;
  heard: boolean;
  skipped: boolean;
}

export interface CallSummary {
  words: CallWordSummary[];
  /** Friends that heard the child at least once / friends in the round. */
  heard: number;
  target: number;
  /** "demo" = labelled demo mode (simulated signal), "device" = real ESP32 data. */
  source: "demo" | "device";
}

/** What the child picked at the start of a round (friend order, balloon trip, route, door) — shown back on the result screen. */
export interface RoundChoice {
  kind: "friends" | "trip" | "route" | "door" | "team" | "path" | "cargo" | "mode";
  /** Stable id of the choice (e.g. "crab,dog,fish", "lighthouse", "river", "flower"). */
  id: string;
  /** Short Thai name the child saw, e.g. "ประภาคาร". */
  label: string;
}

export interface Session {
  id: string;
  childId: string;
  /**
   * Where the round came from: "sample" = seeded example history (never counted as progress), "demo" = played in this
   * app on the labelled simulated signal, "device" = played on a real device. Rewards and summaries keep them apart.
   */
  source: "sample" | SignalKind;
  startedAt: string;
  durationSec: number;
  game: SessionGame;
  rounds: number;
  words: string[];
  level: Level;
  oralThreshold: number;
  gateThreshold: number;
  /** Voiced attempts judged on the oral criterion (call rounds: all detected attempts). */
  attempts: number;
  /** Attempts that met the oral criterion (call rounds: attempts with usable signal — no criterion is applied). */
  passed: number;
  /** Mean nasal % while saying oral-target words (null when nothing was said). */
  meanNasalOral: number | null;
  gate: GateSummary | null;
  balloon: BalloonSummary | null;
  frog: FrogSummary | null;
  /** Present on rounds of the call-a-friend level. */
  call?: CallSummary | null;
  /** Present on penalty-kick rounds. */
  kick?: KickSummary | null;
  /** Present on cloud-tower rounds. */
  tower?: TowerSummary | null;
  /** Present on delivery-train rounds. */
  train?: TrainSummary | null;
  /** Present on bubble-pilot rounds. */
  plane?: PlaneSummary | null;
  /** Present on animal-bakery rounds. */
  bakery?: BakerySummary | null;
  /**
   * Detected speech attempts with usable signal in this round (never the example word, never silence/clipping/lost data).
   * Not a count of correct words — there is no speech recognition. The only thing rewards (eggs, garden, clothes) grow
   * on. Older rounds have none: see sessionAttempts() in rewards.ts.
   */
  usableAttempts?: number;
  /** The child's own pick for this round (older sessions have none). */
  choice?: RoundChoice | null;
  stars: number;
  /** false = the round measured nothing (the listening game): a practice day, never a try. Absent = a measuring round. */
  measured?: false;
  /** Ended early by the child/demo user ("จบรอบ"). */
  endedEarly: boolean;
  /** Device that produced the round (schema v2; older rounds have none — never guessed). "mock-…" for the demo signal. */
  deviceId?: string | null;
  /** Firmware version reported by that device (null when unknown). */
  fw?: string | null;
}

/** "The device was ready": written when a pre-play check ends ready. Home ticks today's mic step from `at`. */
export interface Calibration {
  at: string;
  /** True when the check ran on the simulated demo signal. */
  simulated: boolean;
  /** อาาา / มาาา nasal % of the earlier calibration screen (gone since the pre-play check replaced it): kept as saved. */
  aaNasal?: number;
  maNasal?: number;
  /** When those two values were taken, once `at` has moved on. */
  valuesAt?: string;
}

/** The latest pre-play check (screen B) of one child on one signal source. Values are null when not measured. */
export interface DailyCheckRecord {
  at: string;
  source: SignalKind;
  deviceId: string | null;
  outcome: DailyCheckOutcome;
  detail: DailyCheckDetail | null;
  humPct: number | null;
  papaPct: number | null;
  separationPts: number | null;
  flagForClinician: boolean;
}

export type AvatarSpecies = "bunny" | "puppy" | "dino" | "kitty";
export type PetKind = "puppy" | "kitten" | "chick" | "dino" | "dragon" | "unicorn";
export type EggKind = "sun" | "leaf" | "sky" | "star";
export type PlantKind = "carrot" | "sunflower" | "strawberry" | "starfruit";
export type WearId = "cap" | "shoes" | "scarf" | "crown" | "jersey" | "cape" | "hoodie" | "dress";

/** Where a round's signal came from: the labelled demo (simulated) source or a real device. */
export type SignalKind = "demo" | "device";

/**
 * One pool of rewards (เกาะของฉัน). There is one pool per signal kind, so play with the simulated demo signal never
 * mixes with practice on the real device. Only the child's own picks are stored here — progress (how close the egg is,
 * how big a plant is, which clothes are unlocked) is always computed from saved rounds, so it can only grow from
 * usable spoken words, and saving or reopening a round twice cannot add anything.
 */
export interface RewardLedger {
  /** The egg being warmed and from when its words count. */
  egg: { kind: EggKind; since: string } | null;
  /** Pets the child has (starter pet + hatched eggs), in order. */
  pets: PetKind[];
  /** The pet that comes along in the games. */
  buddy: PetKind | null;
  /** Garden beds: what is planted and from when its words count. */
  beds: ({ kind: PlantKind; since: string } | null)[];
  /** Picked harvest per plant. */
  harvest: Partial<Record<PlantKind, number>>;
}

/** รางวัลของเด็กหนึ่งคน: ตัวละครและชุดที่เลือก (ใช้ร่วมกัน) + กองรางวัลแยกตามชนิดสัญญาณ ไม่มีของสุ่ม เงิน หรือการลงโทษวันที่ไม่ได้เล่น */
export interface RewardState {
  species: AvatarSpecies;
  /** Items the child chose to wear; null = never chose (wear every unlocked classic collectible, as before). */
  wear: WearId[] | null;
  /** The way up the cloud tower the child picked after a round (id of towerPaths.ts); absent = never picked. */
  towerPath?: string;
  ledgers: Partial<Record<SignalKind, RewardLedger>>;
}

/** Bookkeeping of the stored data (schema v2). */
export interface DbMeta {
  /** Set once when v1 data was migrated: where from, when, and what was carried over. */
  migratedFrom?: {
    version: number;
    key: string;
    at: string;
    children: number;
    sessions: number;
    /** Rounds whose missing/unknown source was inferred from the id ("s-…" = sample, else demo). */
    repairedSources: number;
  };
  /** Entries that failed validation when loaded: kept here as they were, never silently dropped or counted. */
  invalid?: { children: unknown[]; sessions: unknown[] };
}

export interface DemoDB {
  /** 2 = current schema. 1 = the legacy shape (read from older storage and migrated on load; tests may still build it). */
  version: 1 | 2;
  seededAt: string;
  activeChildId: string;
  children: Child[];
  sessions: Session[];
  calibrations: Record<string, Calibration>;
  /** Per child id, then per source (never mixed); absent in older saved data. */
  dailyChecks?: Record<string, Partial<Record<SignalKind, DailyCheckRecord>>>;
  /** Per child id; absent in older saved data (= nothing chosen yet). */
  rewards?: Record<string, RewardState>;
  meta?: DbMeta;
}

export const GAME_LABEL: Record<SessionGame, string> = {
  runner: "กระต่ายวิ่ง",
  balloon: "บอลลูน",
  frog: "กบข้ามบึง",
  kick: "ยิงจุดโทษ",
  tower: "หอคอยเมฆ",
  train: "รถไฟส่งของ",
  plane: "นักบินเมฆยิ้ม",
  bakery: "ร้านขนมของเพื่อน",
  listen: "ฟังแล้วแตะ (ไม่วัดค่า)",
};

export const LEVEL_LABEL: Record<Level, string> = {
  1: "ลากเสียงยาว",
  2: "พยางค์เดี่ยว",
  3: "พยางค์ซ้ำ",
};
