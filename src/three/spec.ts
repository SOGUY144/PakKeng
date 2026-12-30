import type { RefObject } from "react";
import type { BalloonGame } from "../logic/balloon";
import type { CallGame } from "../logic/call";
import type { GateGame } from "../logic/gate";
import type { BakeryShop } from "../logic/bakery";
import type { KickMatch } from "../logic/kick";
import type { PlaneFlight } from "../logic/plane";
import type { RouteRun } from "../logic/route";
import type { TowerClimb } from "../logic/tower";
import type { TrainTrip } from "../logic/train";
import type { SignalFrame } from "../signal/SignalProcessor";
import type { Tier } from "./gfx";

/**
 * Props ของฉาก 3D แต่ละเกม — ส่งเป็น ref + ค่า primitive เท่านั้น
 * ฉากอ่านสถานะเกมจาก ref ทุกเฟรมเอง หน้าจอที่ render ทุกเฟรมจึงไม่ทำให้ฉาก 3D render ซ้ำ
 * (ตรรกะเกม/การให้คะแนนอยู่ใน src/logic เท่านั้น ฉาก 3D แค่แสดงผล)
 */
interface WorldCommon {
  tier: Tier;
  /** false = paused: the canvas stops rendering. */
  active: boolean;
  reduced: boolean;
}

interface GameWorld<G> extends WorldCommon {
  gameRef: RefObject<G | null>;
  frameRef: RefObject<SignalFrame>;
}

export interface RunnerSpec extends GameWorld<RouteRun> {
  kind: "runner";
  /** Unlocked collectibles worn by the bunny, e.g. "cap,scarf". */
  outfit: string;
  /** Character the child picked on the island ("bunny" | "puppy" | "dino" | "kitty"); absent = bunny. */
  species?: string;
  /** Route the child picked on the map (id in src/data/routes.ts): its flags and destination. */
  route: string;
}

export interface GateSpec extends GameWorld<GateGame> {
  kind: "gate";
  outfit: string;
  species?: string;
  /** Door the child picked (its pattern and what waits behind it); absent = the classic gate. */
  door?: string;
}

export interface BalloonSpec extends GameWorld<BalloonGame> {
  kind: "balloon";
  threshold: number;
  /** Screen anchor for the HTML zone label (positioned by the scene each frame). */
  labelRef: RefObject<HTMLElement | null>;
  /** Where the child is sending the balloons (its pin and balloon colours); absent = the classic sky. */
  destination?: string;
  /** What the character wears and which character it is (picked on the island). */
  outfit?: string;
  species?: string;
}

/** The pond of the call-a-friend level (adapted from กบข้ามบึง). */
export interface FrogSpec extends GameWorld<CallGame> {
  kind: "frog";
  /** Friends in round order as a stable string, e.g. "crab,dog,fish". */
  friends: string;
  /** HTML speech bubble the scene keeps above the friend being called. */
  bubbleRef: RefObject<HTMLElement | null>;
}

/** The penalty-kick pitch (ยิงจุดโทษ). */
export interface KickSpec extends GameWorld<KickMatch> {
  kind: "kick";
  /** Unlocked collectibles worn by the kicker, e.g. "cap,scarf". */
  outfit: string;
  species?: string;
  /** The pet that comes along (shown on the touchline); "" = none. */
  buddy?: string;
  /** The team the child plays against (id in src/data/teams.ts): its goalie, colours and crowd. */
  team: string;
}

/** The cloud tower (หอคอยเมฆ). */
export interface TowerSpec extends GameWorld<TowerClimb> {
  kind: "tower";
  /** The path the child picked (id in src/data/towerPaths.ts): the side the clouds climb, the sky and the keepsakes. */
  path: string;
  /** Unlocked collectibles worn by the climber, e.g. "cap,scarf". */
  outfit: string;
  species?: string;
  /** The pet that climbs along; "" = none. */
  buddy?: string;
}

/** The delivery train (รถไฟส่งของ). */
export interface TrainSpec extends GameWorld<TrainTrip> {
  kind: "train";
  /** The cargo the child picked (id in src/data/trainCargo.ts): what rides on the wagon, who receives it, which branch. */
  cargo: string;
  /** Unlocked collectibles worn by the driver, e.g. "cap,scarf". */
  outfit: string;
  species?: string;
}

/** The bubble pilot (นักบินฟองสบู่): the child's character flies the plane. */
export interface PlaneSpec extends GameWorld<PlaneFlight> {
  kind: "plane";
  outfit: string;
  species?: string;
}

/** The animal bakery (ร้านขนมของเพื่อน): the child's character bakes, the friends come to the counter. */
export interface BakerySpec extends GameWorld<BakeryShop> {
  kind: "bakery";
  /** Friends in customer order as a stable string, e.g. "dog,crab,bird". */
  customers: string;
  outfit: string;
  species?: string;
}

/**
 * เกาะของฉัน: ตัวละครที่เลือก (ชนิด + ชุด) สัตว์ที่พาไปด้วย ไข่ และแปลงผัก — ทุกอย่างมาจากรางวัลที่คำนวณจากรอบที่บันทึก
 * (src/data/rewards.ts) ส่งเป็นค่า primitive: เปลี่ยนเมื่อเด็กเลือก/ฟัก/ปลูก/เก็บ ไม่ใช่ทุกเฟรม
 */
export interface IslandSpec extends WorldCommon {
  kind: "island";
  species: string;
  outfit: string;
  /** Pet that walks with the character ("" = none). */
  buddy: string;
  /** Other pets the child has, comma separated (they idle around the island). */
  pets: string;
  /** "kind:crack:ready" of the egg being warmed, or "" when there is none. */
  egg: string;
  /** Beds left to right as "kind:stage" or "" for an empty bed, comma separated, e.g. "carrot:1,,sunflower:3". */
  beds: string;
  /** Increment to play: the egg hatching / a plant being picked (index) / the character cheering after a change. */
  hatchSeq: number;
  pickSeq: number;
  pickBed: number;
  cheerSeq: number;
}

export interface CelebrateSpec extends WorldCommon {
  kind: "celebrate";
  game: "runner" | "balloon" | "frog" | "kick" | "tower" | "train" | "plane" | "bakery";
  /** The round's own look where a game has two (cloud tower: "rainbow" | "star" path). */
  variant?: string;
  outfit: string;
  species?: string;
}

/** The page before a game: the things to choose from stand in the game's own world. */
export interface PickSpec extends WorldCommon {
  kind: "pick";
  game: "bakery" | "plane" | "balloon" | "runner" | "train" | "frog" | "gate" | "kick";
  /** Ids of the choices in page order, comma separated. */
  options: string;
  species?: string;
  outfit?: string;
  /** Door game: doors opened before, comma separated. */
  opened?: string;
  /** Plane game: the plan has nasal words, so the adventure has hail. */
  hail?: boolean;
  /** The page's list of buttons ([data-pick=id]); the scene puts each one over its thing and sends a "placed" event. */
  listRef: RefObject<HTMLElement | null>;
}

export type WorldSpec = PickSpec | RunnerSpec | GateSpec | BalloonSpec | FrogSpec | KickSpec | TowerSpec | TrainSpec | PlaneSpec | BakerySpec | IslandSpec | CelebrateSpec;
