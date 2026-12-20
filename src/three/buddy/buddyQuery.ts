import type { BuddyControls } from "./buddyController";
import type { AirHint, BuddyState } from "./buddyDrive";
import { BUDDY_WHO, type BuddyWho } from "./buddyLook";
import { BUDDY_WORDS } from "./buddyScript";

/**
 * ค่าที่ตั้งล่วงหน้าผ่าน URL ของหน้า #/buddy (ภาพหน้าจอทำซ้ำได้ทุกครั้ง) เช่น
 * #/buddy?state=listening&nasal=50&loud=0.8   #/buddy?state=success&t=0.45   #/buddy?gfx=2d
 * state, who (bunny|dog), word (คำไทย หรือ pa|pu|pla|maeo), loud 0..1, nasal 0..100, air 0..1, hint (nose|quiet),
 * t = วินาทีที่ให้ภาพค้างไว้ในสถานะ/คำตัวอย่าง, rhythm=1, src=device, reduced=1|0, gfx=2d
 */
export interface BuddyQuery {
  controls: Partial<BuddyControls>;
  force2d: boolean;
  /** reduced motion fixed by the URL (otherwise it follows the device / demo setting). */
  reduced: boolean | null;
}

const STATES: BuddyState[] = ["idle", "modelSpeaking", "listening", "success", "tryAgain"];
const WORD_IDS: Record<string, string> = { pa: "ปา", pu: "ปู", pla: "ปลา", maeo: "แมว" };

function num(v: string | null, lo: number, hi: number): number | undefined {
  if (v === null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : undefined;
}

export function parseBuddyQuery(hash: string): BuddyQuery {
  const q = hash.indexOf("?");
  const p = new URLSearchParams(q >= 0 ? hash.slice(q + 1) : "");
  const c: Partial<BuddyControls> = {};
  const state = p.get("state");
  if (state && (STATES as string[]).includes(state)) {
    c.state = state as BuddyState;
    if (state === "modelSpeaking") c.loopModel = true;
  }
  const who = p.get("who");
  if (who && (BUDDY_WHO as string[]).includes(who)) c.who = who as BuddyWho;
  const word = p.get("word");
  if (word) {
    const w = WORD_IDS[word] ?? word;
    if (BUDDY_WORDS.some((x) => x.word === w)) c.word = w;
  }
  const loud = num(p.get("loud"), 0, 1);
  if (loud !== undefined) c.loud = loud;
  const nasal = num(p.get("nasal"), 0, 100);
  if (nasal !== undefined) c.nasal = nasal;
  const air = num(p.get("air"), 0, 1);
  if (air !== undefined) c.air = air;
  const hint = p.get("hint");
  if (hint === "nose" || hint === "quiet") c.hint = hint as AirHint;
  const t = num(p.get("t"), 0, 60);
  if (t !== undefined) c.hold = t;
  if (p.get("rhythm") === "1") c.rhythm = true;
  if (p.get("src") === "device") c.source = "device";
  const r = p.get("reduced");
  return { controls: c, force2d: p.get("gfx") === "2d", reduced: r === "1" ? true : r === "0" ? false : null };
}
