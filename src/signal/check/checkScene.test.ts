import { describe, expect, it } from "vitest";
import { GUILT_PATTERN } from "../../lesson/curriculum/copy";
import type { DailyCheckDetail, DailyCheckOutcome, DailyCheckResult } from "../calc/dailyCheck";
import { CHILD_TEXT } from "../calc/messages";
import type { CheckView } from "./checkSession";
import { checkAdvice, checkScene } from "./checkScene";

const view = (over: Partial<CheckView> = {}): CheckView => ({
  stage: "prompt",
  step: "settle",
  promptKey: "daily.prompt.settle",
  promptId: 1,
  stepElapsedMs: 0,
  leftMs: 3000,
  totalMs: 3000,
  settleAttempt: 1,
  result: null,
  next: null,
  repeatsLeft: 2,
  autoInMs: null,
  patchy: false,
  ...over,
});
const res = (outcome: DailyCheckOutcome, detail: DailyCheckDetail | null, over: Partial<DailyCheckResult> = {}): DailyCheckResult => ({
  outcome,
  detail,
  messageKey: `daily.${outcome}`,
  flagForClinician: outcome !== "ok",
  switchToNonMeasuringGame: outcome !== "ok",
  canRetry: outcome !== "congested",
  affectsStreak: false,
  humPct: 48,
  papaPct: 44,
  separationPts: 4,
  baseline: null,
  hum: null,
  papa: null,
  settleAttempts: 1,
  startedAt: 0,
  finishedAt: 1,
  ...over,
});
const done = (r: DailyCheckResult, next: CheckView["next"], over: Partial<CheckView> = {}) => view({ stage: "result", step: "papa", promptKey: r.messageKey, result: r, next, ...over });

const FAILS: [DailyCheckOutcome, DailyCheckDetail][] = [
  ["refit", "separation-small"],
  ["refit", "inverted"],
  ["refit", "channel-dead"],
  ["refit", "clipped"],
  ["tooQuiet", "hum-quiet"],
  ["tooQuiet", "papa-quiet"],
  ["noisyRoom", "spoke"],
  ["noisyRoom", "room-too-loud"],
  ["noDevice", "no-data"],
];

describe("checkScene: which picture of mockup B each moment shows", () => {
  it("silence: counts 3-2-1 only while the mic listens", () => {
    expect(checkScene(view())).toMatchObject({ id: "silence", say: CHILD_TEXT["daily.prompt.settle"], count: null, tone: "calm", steps: ["now", "todo", "todo"] });
    expect(checkScene(view({ stage: "listen", leftMs: 2999 })).count).toBe(3);
    expect(checkScene(view({ stage: "listen", leftMs: 1000 })).count).toBe(1);
    expect(checkScene(view({ stage: "listen", leftMs: 0 })).count).toBe(1);
  });

  it("noisy: the quiet step is asked again, with the reason from CHILD_TEXT", () => {
    expect(checkScene(view({ settleAttempt: 2, promptKey: "baseline.spoke" }))).toMatchObject({ id: "noisy", word: "อีกที", say: CHILD_TEXT["baseline.spoke"] });
    expect(checkScene(view({ stage: "listen", settleAttempt: 2, leftMs: 2000 }))).toMatchObject({ id: "silence", count: 2 });
  });

  it("hum and ปาปา: the bunny shows it first (calm circle), then the ring turns yellow to listen", () => {
    const hum = view({ step: "hum", promptKey: "daily.prompt.hum" });
    expect(checkScene(hum)).toMatchObject({ id: "hum", tone: "calm", label: "ฟังก่อนนะ", buddy: "modelSpeaking", buddyWord: "มมม", steps: ["done", "now", "todo"] });
    expect(checkScene({ ...hum, stage: "listen" })).toMatchObject({ id: "hum", tone: "listen", label: "ตาหนูฮัมนะ" });
    // the lips stay shut for มมม: the live picture opens the mouth with the voice, so the bunny hums along instead
    expect(checkScene({ ...hum, stage: "listen" })).toMatchObject({ buddy: "modelSpeaking", buddyLoop: true });
    expect(checkScene(hum).buddyLoop).toBe(false);
    expect(checkScene(view({ step: "papa", promptKey: "daily.prompt.papa", stage: "listen" }))).toMatchObject({ id: "papa", word: "ปา ปา", label: "ตาหนูพูดนะ", buddy: "listening", steps: ["done", "done", "now"] });
  });

  it("a lost signal waits, and says that it is not counted", () => {
    const s = checkScene(view({ stage: "waiting", step: "hum" }));
    expect(s).toMatchObject({ id: "waiting", word: "รอแป๊บนะ" });
    expect(s.note).toContain("ไม่นับ");
  });

  it("result: ready, ask the adult, or the listening game", () => {
    expect(checkScene(done(res("ok", null), "lesson", { autoInMs: 2100 }))).toMatchObject({ id: "ok", buddy: "success", steps: ["done", "done", "done"] });
    expect(checkScene(done(res("ok", null), "lesson", { autoInMs: 2100 })).note).toContain("3 วินาที");
    expect(checkScene(done(res("refit", "separation-small"), "retryOrListen"))).toMatchObject({ id: "unclear", say: CHILD_TEXT["daily.refit"] });
    expect(checkScene(done(res("congested", "hum-low"), "listen"))).toMatchObject({ id: "nomeasure", say: CHILD_TEXT["daily.congested"] });
    expect(checkScene(done(res("refit", "separation-small"), "listen"))).toMatchObject({ id: "nomeasure", say: CHILD_TEXT["daily.listen"] });
  });

  it("a check that stopped early does not tick the steps it never reached", () => {
    expect(checkScene(done(res("noisyRoom", "spoke"), "retryOrListen", { step: "settle" })).steps).toEqual(["todo", "todo", "todo"]);
    expect(checkScene(done(res("noDevice", "no-data"), "retryOrListen", { step: "hum" })).steps).toEqual(["done", "todo", "todo"]);
  });
});

describe("checkAdvice: the adult's sheet", () => {
  it("has a title, a reason and both ways on for every result that asks the adult", () => {
    const titles = FAILS.map(([o, d]) => {
      const a = checkAdvice(done(res(o, d), "retryOrListen"))!;
      for (const t of [a.title, a.reason, a.retry.title, a.retry.sub, a.listen.title, a.listen.sub, a.foot]) expect(t.length).toBeGreaterThan(5);
      expect(a.listen.sub).toContain("นับว่าได้ฝึก");
      return a.title;
    });
    expect(new Set(titles).size).toBeGreaterThanOrEqual(7);
    expect(checkAdvice(view())).toBeNull();
    expect(checkAdvice(done(res("ok", null), "lesson"))).toBeNull();
  });

  it("compares มมม and ปาปา only when both were measured and the reason is about them", () => {
    expect(checkAdvice(done(res("refit", "separation-small"), "retryOrListen"))!.compare).toEqual({ hum: 48, papa: 44, humGoal: 50, papaGoal: 30 });
    expect(checkAdvice(done(res("refit", "separation-small", { papaPct: undefined }), "retryOrListen"))!.compare).toBeNull();
    expect(checkAdvice(done(res("refit", "channel-dead"), "retryOrListen"))!.compare).toBeNull();
    expect(checkAdvice(done(res("tooQuiet", "hum-quiet"), "retryOrListen"))!.compare).toBeNull();
  });

  it("asks about a blocked nose only when the values could mean that", () => {
    expect(checkAdvice(done(res("refit", "separation-small"), "retryOrListen"))!.listen.title).toBe("วันนี้คัดจมูกไหม?");
    expect(checkAdvice(done(res("noDevice", "no-data"), "retryOrListen"))!.listen.title).not.toContain("คัดจมูก");
  });

  it("a device that is there but drops data is not called missing, and nothing is promised to restart by itself", () => {
    const gone = checkAdvice(done(res("noDevice", "no-data"), "retryOrListen"))!;
    const patchy = checkAdvice(done(res("noDevice", "no-data"), "retryOrListen", { patchy: true }))!;
    expect(gone.foot).toContain("เริ่มเช็กใหม่เอง");
    expect(patchy.title).not.toBe(gone.title);
    expect(patchy.foot).not.toContain("เอง");
  });

  it("says how many repeats are left, and that a missing device uses none", () => {
    expect(checkAdvice(done(res("refit", "separation-small"), "retryOrListen", { repeatsLeft: 1 }))!.foot).toContain("อีก 1 ครั้ง");
    expect(checkAdvice(done(res("noDevice", "no-data"), "retryOrListen"))!.foot).not.toMatch(/อีก \d ครั้ง/);
  });
});

describe("the picture in the big circle", () => {
  it("follows the step: finger on the lips, air through the nose, air through the mouth, a smile", () => {
    expect(checkScene(view()).picture).toBe("quiet");
    expect(checkScene(view({ settleAttempt: 2 })).picture).toBe("quiet");
    expect(checkScene(view({ step: "hum" })).picture).toBe("hum");
    expect(checkScene(view({ step: "papa", stage: "listen" })).picture).toBe("papa");
    expect(checkScene(done(res("ok", null), "lesson")).picture).toBe("smile");
    expect(checkScene(view({ stage: "waiting", step: "hum" })).picture).toBeNull();
    expect(checkScene(done(res("refit", "separation-small"), "retryOrListen")).picture).toBeNull();
  });

  it("asks for the air to go somewhere; it never says that the air was seen or measured there", () => {
    for (const step of ["hum", "papa"] as const)
      for (const stage of ["prompt", "listen"] as const) {
        const { hint } = checkScene(view({ step, stage }));
        expect(hint).toMatch(/^ให้ลมออกทาง/);
        expect(hint).not.toMatch(/กำลัง|แล้ว/);
      }
  });

  it("the adult's advice names the colour that the ring really has", () => {
    for (const d of ["hum-quiet", "papa-quiet"] as const) expect(checkAdvice(done(res("tooQuiet", d), "retryOrListen"))!.retry.sub).toContain("สีเหลือง");
  });
});

describe("wording", () => {
  it("never blames the child, asks for a louder voice, or promises that the clinician already sees it", () => {
    const views = [
      view(),
      view({ stage: "listen" }),
      view({ settleAttempt: 3 }),
      view({ stage: "waiting" }),
      view({ step: "hum" }),
      view({ step: "papa", stage: "listen" }),
      done(res("ok", null), "lesson", { autoInMs: 1 }),
      done(res("congested", "hum-low"), "listen"),
      ...FAILS.map(([o, d]) => done(res(o, d), "retryOrListen")),
    ];
    for (const v of views) {
      const s = checkScene(v);
      for (const t of [s.word, s.label, s.say ?? "", s.hint ?? "", s.note]) {
        expect(t).not.toMatch(/ผิด|พลาด|ตะโกน|ดัง ๆ|ดังขึ้น|หมอเห็น|หมอจะเห็น/);
      }
      // what the child sees and hears also follows the app's own list of guilt words
      for (const t of [s.word, s.label, s.say ?? "", s.hint ?? ""]) expect(t).not.toMatch(GUILT_PATTERN);
      const a = checkAdvice(v);
      if (a) expect(Object.values(a).map((x) => JSON.stringify(x)).join()).not.toMatch(/ผิด|พลาด|ตะโกน|หมอเห็น|หมอจะเห็น|แม่นยำ|วินิจฉัย/);
    }
  });
});
