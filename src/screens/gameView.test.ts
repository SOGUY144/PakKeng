import { describe, expect, it } from "vitest";
import type { Line } from "./callStatus";
import { CallGame, type CallItem, type CallState } from "../logic/call";
import { airOf, callMoment, gameView, type GameMoment } from "./gameView";

const line = (text: string, sub?: string, tone: Line["tone"] = "speak"): Line => ({ tone, icon: "ear", text, sub });
const turn: GameMoment = { line: line("พูดได้เลย", "พูดแล้วนักเตะจะวิ่งไปเตะลูก"), word: "ปา", air: "mouth" };

describe("gameView: whose turn it is", () => {
  it("yellow and a mic when the child may speak", () => {
    expect(gameView(turn)).toMatchObject({ strip: "turn", text: "ตาหนูพูดนะ", say: "พูดแล้วนักเตะจะวิ่งไปเตะลูก", edge: "turn", picture: "papa", hint: "ให้ลมออกทางปาก" });
  });

  it("says it is hearing the child only while the child speaks", () => {
    expect(gameView({ ...turn, hearing: true, line: line("วิ่งเลย!", "พูดจนจบคำ แล้วเตะ") })).toMatchObject({ strip: "hear", text: "กำลังฟัง…", say: "วิ่งเลย! พูดจนจบคำ แล้วเตะ", edge: "hear" });
    expect(gameView({ ...turn, hearing: true, line: line("กำลังฟัง…") }).say).toBe("พูดจนจบคำนะ");
  });

  it("is never yellow while the game does not listen", () => {
    const shut: Partial<GameMoment>[] = [{ playing: "example" }, { playing: "adult" }, { playing: "reply" }, { settling: true }, { busy: true }, { trouble: true }, { good: true }, { holdOn: true }, { askListen: true }];
    for (const m of shut) {
      const v = gameView({ ...turn, hearing: true, ...m });
      expect(v.edge, JSON.stringify(m)).toBeNull();
      expect(["turn", "hear"], JSON.stringify(m)).not.toContain(v.strip);
    }
  });

  it("says who is speaking the example", () => {
    expect(gameView({ ...turn, playing: "example" })).toMatchObject({ strip: "listen", text: "ฟังก่อนนะ", say: "กระต่ายพูดให้ฟัง" });
    expect(gameView({ ...turn, playing: "adult" }).say).toBe("ผู้ใหญ่พูดให้ฟังนะ");
  });

  it("before the first listen it asks for a tap and does not claim that a sound is playing", () => {
    expect(gameView({ ...turn, askListen: true })).toMatchObject({ strip: "listen", text: "ฟังคำก่อนนะ", say: "แตะ “ฟังคำ” ได้เลย" });
  });

  it("while the scene moves the child only watches", () => {
    expect(gameView({ ...turn, busy: true, line: line("เตะแล้ว!", "ระหว่างลูกลอย เกมยังไม่ฟัง") })).toMatchObject({ strip: "watch", text: "เตะแล้ว!", sub: "ไมค์พักอยู่", say: "ยังไม่ต้องพูดนะ" });
    expect(gameView({ ...turn, busy: true, line: line("เกือบแล้ว!", "ลองพูดอีกครั้ง ให้ลมออกทางปาก") }).say).toBe("ลองพูดอีกครั้ง ให้ลมออกทางปาก");
  });

  it("smiles when it went through, without a mouth or nose instruction", () => {
    expect(gameView({ ...turn, good: true, line: line("เข้าประตู!", "แตะ “ลูกต่อไป” ได้เลย", "done") })).toMatchObject({ strip: "good", text: "เข้าประตู!", picture: "smile", hint: null });
  });

  it("device trouble waits for the adult and never points at the child", () => {
    expect(gameView({ ...turn, trouble: true, line: line("อุปกรณ์หลุด", "รอผู้ใหญ่ต่อใหม่ แล้วค่อยพูดต่อ", "warn") })).toMatchObject({ strip: "wait", text: "อุปกรณ์หลุด", say: "รอผู้ใหญ่ต่อใหม่ แล้วค่อยพูดต่อ" });
  });

  it("asks again in the game's own words", () => {
    expect(gameView({ ...turn, line: line("ขอฟังอีกครั้งนะ", "พูดด้วยเสียงปกติอีกครั้งนะ", "retry") })).toMatchObject({ strip: "turn", text: "ขอฟังอีกครั้งนะ", say: "พูดด้วยเสียงปกติอีกครั้งนะ" });
  });
});

describe("airOf: where the air of a word goes", () => {
  it.each([["ปา", "mouth"], ["เต่า", "mouth"], ["ใส่ ปา", "mouth"], ["ปา ปา ปา", "mouth"], ["มา", "nose"], ["หมา", "nose"], ["บ้าน", "nose"], ["น้ำ", "nose"], ["บอล", "nose"], ["ลา", "mouth"]])("%s → %s", (w, air) => {
    expect(airOf(w)).toBe(air);
  });
});

describe("callMoment: the facts of the turn-based games", () => {
  const items: CallItem[] = [{ id: "0", word: "ปา", resonance: "oral" }];
  const state = (over: Partial<CallState>): CallState => ({ ...new CallGame(items).state, ...over });
  const view = (over: Partial<CallState>, m: Partial<Parameters<typeof callMoment>[0]> = {}) =>
    gameView(callMoment({ s: state(over), status: "silent", valid: true, line: line("พูดได้เลย"), word: "ปา", kind: "tts", adultModelling: false, ...m }));
  const listened = state({}).words.map((w) => ({ ...w, listens: 1 }));

  it("asks to listen first, then gives the turn", () => {
    expect(view({}).strip).toBe("listen");
    expect(view({ words: listened }).strip).toBe("turn");
    expect(view({}, { kind: "none" }).strip).toBe("turn");
  });
  it("hears a child who speaks before listening", () => {
    expect(view({ inAttempt: true }).strip).toBe("hear");
  });
  it("says the mic rests while the heard word moves the scene, then cheers", () => {
    expect(view({ phase: "heard" }, { busy: true }).strip).toBe("watch");
    expect(view({ phase: "heard" }).strip).toBe("good");
  });
  it("hears a friend being called again after it already answered", () => {
    expect(view({ phase: "heard", inAttempt: true }).strip).toBe("hear");
  });
  it("shows device trouble even right after a heard word", () => {
    expect(view({ phase: "heard" }, { status: "disconnected", valid: false }).strip).toBe("wait");
  });
  it("is closed while a sound plays and just after it", () => {
    expect(view({ phase: "playing", playKind: "model" }).strip).toBe("listen");
    expect(view({ phase: "settle", playKind: "model" }).strip).toBe("listen");
    expect(view({ phase: "playing", playKind: "reply" }).strip).toBe("good");
  });
  it("waits when the device has trouble, even with an open attempt", () => {
    for (const status of ["disconnected", "connecting", "stale", "channel"] as const) expect(view({ inAttempt: true, words: listened }, { status, valid: false }).strip).toBe("wait");
  });
});
