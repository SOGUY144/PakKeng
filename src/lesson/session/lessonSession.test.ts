import { describe, expect, it } from "vitest";
import { normalizeAttempt } from "../../data/attempts/log";
import { SignalProcessor, type SignalFrame } from "../../signal/SignalProcessor";
import type { SignalSample } from "../../signal/types";
import { GUILT_PATTERN } from "../curriculum/copy";
import type { AttemptRecord, ClinicianAlert } from "../flow/types";
import { UtteranceCapture } from "./capture";
import { DEFAULT_LESSON_ITEMS, deviceVoiceExample, easierItemId, lessonItemRef } from "./itemRef";
import { LESSON_TIMINGS, LessonSession, type LessonPlan } from "./lessonSession";
import { toNewAttempt } from "./sink";

const DT = 1000 / 60;
const PACKET_MS = 25;
const ORAL = { nasal: 15, db: -20 };
const NASAL_HIGH = { nasal: 60, db: -20 };
const QUIET = { nasal: 15, db: -60 };
const SHOUT = { nasal: 15, db: -0.5 };

/** Device packets every 25 ms into a SignalProcessor, one frame every 1/60 s, like the game loop. */
class Feed {
  now = 1000;
  private readonly proc = new SignalProcessor();
  private seq = 0;
  private nextPacket = 1000;
  private latest: SignalSample | null = null;
  private readonly onFrame: (f: SignalFrame, now: number) => void;

  constructor(onFrame: (f: SignalFrame, now: number) => void) {
    this.onFrame = onFrame;
  }

  /** `ms` of frames; `voice` = what the child does meanwhile (null = room quiet). */
  run(ms: number, voice: { nasal: number; db: number } | null = null): void {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += DT;
      const batch: SignalSample[] = [];
      while (this.nextPacket <= this.now) {
        const t = this.nextPacket;
        const s: SignalSample = voice
          ? { nasalPercent: voice.nasal, speechDetected: true, nasalDb: voice.db, oralDb: voice.db, seq: this.seq++, deviceMs: t, t }
          : { nasalPercent: 50, speechDetected: false, nasalDb: -70, oralDb: -70, seq: this.seq++, deviceMs: t, t };
        batch.push(s);
        this.latest = s;
        this.nextPacket += PACKET_MS;
      }
      this.onFrame(this.proc.step(this.latest, "connected", this.now, batch), this.now);
    }
  }

  /** One utterance and the quiet after it (long enough for the segmenter to close it). */
  say(voice: { nasal: number; db: number }, ms = 400): void {
    this.run(ms, voice);
    this.run(300);
  }

  /** No frames for `ms` (paused / hidden tab); packets sent meanwhile are never seen, as after a pipeline reset. */
  away(ms: number): void {
    this.now += ms;
    this.nextPacket = this.now;
  }
}

function lesson(plan: Partial<LessonPlan> = {}, saves = true) {
  const records: AttemptRecord[] = [];
  const alerts: ClinicianAlert[] = [];
  let wall = Date.UTC(2026, 11, 21, 3, 0, 0);
  const s = new LessonSession(
    { childId: "C-001", deviceId: "mock-demo", source: "mock", items: ["p-syl-uu", "p-syl-aa"], ...plan },
    {
      item: (id) => lessonItemRef(id),
      easierItem: easierItemId,
      example: deviceVoiceExample,
      onRecord: (r) => records.push(r),
      onAlert: (a) => {
        alerts.push(a);
        return saves;
      },
      clock: () => (wall += 16),
    },
    1000,
  );
  const feed = new Feed((f, now) => s.tick(f, now));
  return { s, feed, records, alerts };
}

describe("word bank → lesson flow", () => {
  it("opens on ปู, an oral word with an oral-share criterion (decision 16)", () => {
    expect(DEFAULT_LESSON_ITEMS[0]).toBe("p-syl-uu");
    const pu = lessonItemRef("p-syl-uu");
    expect(pu?.word).toBe("ปู");
    expect(pu?.resonance).toBe("oral");
    expect(pu?.threshold.maxNasalance).toBeLessThan(50);
    for (const id of DEFAULT_LESSON_ITEMS) expect(lessonItemRef(id), id).toBeDefined();
  });

  it("gives a word with a nasal sound no nasalance bound: the adult's button decides, never 'lower wins'", () => {
    const fish = lessonItemRef("p-mixed-goldfish");
    expect(fish?.resonance).toBe("nasal");
    expect(fish?.threshold.maxNasalance).toBe(100);
    expect(fish?.threshold.minNasalance).toBeUndefined();
  });

  it("steps back one rung on the same sound", () => {
    const easier = easierItemId("p-syl-uu");
    expect(easier).not.toBeNull();
    expect(lessonItemRef(easier as string)?.word).toContain("ป");
    expect(easierItemId("p-sound")).toBeNull();
  });
});

describe("UtteranceCapture", () => {
  const run = (voice: { nasal: number; db: number }, ms: number) => {
    const cap = new UtteranceCapture();
    const events: ReturnType<UtteranceCapture["push"]>[] = [];
    const feed = new Feed((f, now) => {
      const ev = cap.push(f, now, now, true);
      if (ev) events.push(ev);
    });
    feed.run(ms, voice);
    feed.run(300);
    return events;
  };

  it("hands over one attempt per utterance with its nasalance and levels", () => {
    const events = run(ORAL, 400);
    expect(events.map((e) => e?.kind)).toEqual(["start", "attempt"]);
    const a = events[1]?.kind === "attempt" ? events[1].attempt : null;
    expect(a?.values.nasalance).toBeCloseTo(15, 5);
    expect(a?.values.loudEnough).toBe(true);
    expect(a?.values.clipped).toBeUndefined();
    expect(a?.values.levels.oralDb).toBeCloseTo(-20, 5);
    expect(a?.values.airflow).toBeUndefined();
    expect(a?.seq?.first).toBeTypeOf("number");
  });

  it("marks a whole quiet utterance as not loud enough and a shout as clipped", () => {
    const quiet = run(QUIET, 400)[1];
    expect(quiet?.kind === "attempt" && quiet.attempt.values.loudEnough).toBe(false);
    const shout = run(SHOUT, 400)[1];
    expect(shout?.kind === "attempt" && shout.attempt.values.clipped).toBe(true);
  });

  it("drops a blip too short to be a word", () => {
    expect(run(ORAL, 75).map((e) => e?.kind)).toEqual(["start", "dropped"]);
  });
});

describe("LessonSession (screen A)", () => {
  it("lets the buddy say the word first, then opens the child's turn", () => {
    const { s, feed } = lesson();
    expect(s.phase).toBe("modelDemo");
    expect(s.view(feed.now).word).toBe("ปู");
    expect(s.view(feed.now).aiWarning).toBeTruthy();
    feed.run(500, ORAL); // the mic is closed while the buddy talks
    expect(s.view(feed.now).spokenInSet).toBe(0);
    s.modelDone(feed.now);
    expect(s.phase).toBe("childTurn");
    expect(s.view(feed.now).listening).toBe(true);
  });

  it("falls back to the child's turn when the buddy's word never reports its end", () => {
    const { s, feed } = lesson();
    feed.run(LESSON_TIMINGS.modelFallbackMs + 50);
    expect(s.phase).toBe("childTurn");
  });

  it("fills the bar as soon as the child speaks, waits for the adult, and a 'like' passes the word", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    feed.say(ORAL);
    expect(s.phase).toBe("awaitRating");
    expect(s.view(feed.now).spokenInSet).toBe(1);
    expect(records).toHaveLength(0);
    s.rate("like", feed.now);
    expect(s.phase).toBe("celebrate");
    expect(records[0].outcome).toBe("pass");
    feed.run(LESSON_TIMINGS.celebrateMs + 50);
    expect(s.phase).toBe("modelDemo");
    expect(s.view(feed.now).word).toBe("ปา");
  });

  it("8 s of silence makes the buddy say the word again, never counted (decision 6)", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    feed.run(LESSON_TIMINGS.silenceMs - 200);
    expect(s.phase).toBe("childTurn");
    feed.run(400);
    expect(s.phase).toBe("modelReplay");
    expect(s.view(feed.now).spokenInSet).toBe(0);
    expect(records).toHaveLength(0);
  });

  it("does not run out the silence timer while the child is speaking", () => {
    const { s, feed } = lesson();
    s.modelDone(feed.now);
    feed.run(LESSON_TIMINGS.silenceMs - 300);
    feed.say(ORAL, 900);
    expect(s.phase).toBe("awaitRating");
  });

  it("never holds the child for the adult: no press closes the turn as values-only (decision 7)", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    feed.say(ORAL);
    feed.run(LESSON_TIMINGS.ratingMs + 50);
    expect(s.phase).toBe("valuesOnlyAck");
    expect(records[0].outcome).toBe("valuesOnly");
    expect(records[0].rating).toBeNull();
    feed.run(LESSON_TIMINGS.ackMs + 50);
    expect(s.view(feed.now).word).toBe("ปา");
  });

  it("a quiet attempt gets the louder cue and is not counted", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    feed.say(QUIET);
    expect(s.phase).toBe("hint");
    expect(s.view(feed.now).hint?.primary).toBe("tooQuiet");
    expect(s.view(feed.now).spokenInSet).toBe(0);
    expect(records[0].outcome).toBe("unusable");
  });

  it("3 not-yet in a row → an easier word and a note for the therapist (decision 8)", () => {
    const { s, feed, alerts } = lesson();
    for (let i = 0; i < 3; i++) {
      s.modelDone(feed.now);
      expect(s.phase).toBe("childTurn");
      feed.say(NASAL_HIGH);
      s.rate("like", feed.now);
      if (i < 2) {
        expect(s.phase).toBe("hint");
        expect(s.view(feed.now).hint?.primary).toBe("nasalResonanceHigh");
        feed.run(LESSON_TIMINGS.hintMs + 50);
        expect(s.phase).toBe("modelReplay");
      }
    }
    expect(s.phase).toBe("stepBack");
    const easier = easierItemId("p-syl-uu");
    expect(alerts).toEqual([expect.objectContaining({ kind: "stepBack", itemId: "p-syl-uu", toItemId: easier, source: "mock" })]);
    expect(s.view(feed.now).alerts).toEqual([expect.objectContaining({ itemId: "p-syl-uu", saved: true })]);
    expect(s.view(feed.now).stepBackWord).toBe(lessonItemRef(easier as string)?.word);
    feed.run(LESSON_TIMINGS.stepBackMs + 50);
    expect(s.phase).toBe("modelDemo");
    expect(s.flow.item.id).toBe(easier);
  });

  it("does not claim the therapist was told when the note was not saved", () => {
    const { s, feed } = lesson({}, false);
    for (let i = 0; i < 3; i++) {
      s.modelDone(feed.now);
      feed.say(NASAL_HIGH);
      s.rate("notLike", feed.now);
      feed.run(LESSON_TIMINGS.hintMs + 50);
    }
    expect(s.view(feed.now).alerts.map((a) => a.saved)).toEqual([false]);
  });

  it("pauses after a full set before the mic opens again, then goes on with set 2", () => {
    const { s, feed } = lesson({ setSize: 2 });
    s.modelDone(feed.now);
    feed.say(ORAL);
    s.rate("notLike", feed.now); // not yet: hint → the buddy again → the child's turn
    feed.run(LESSON_TIMINGS.hintMs + 50);
    s.modelDone(feed.now);
    feed.say(ORAL);
    expect(s.view(feed.now).spokenInSet).toBe(2);
    s.rate("like", feed.now);
    feed.run(LESSON_TIMINGS.celebrateMs + 50);
    expect(s.stage).toBe("setBreak");
    feed.run(LESSON_TIMINGS.silenceMs + 500, ORAL); // nothing is heard during the break
    expect(s.view(feed.now).spokenInSet).toBe(2);
    s.continueAfterBreak(feed.now);
    expect(s.stage).toBe("playing");
    expect(s.view(feed.now)).toMatchObject({ setNo: 2, spokenInSet: 0, spokenToday: 2, phase: "modelDemo" });
  });

  it("ends the day after the last set", () => {
    const { s, feed } = lesson({ setSize: 1, setsPerDay: 1 });
    s.modelDone(feed.now);
    feed.say(ORAL);
    s.rate("like", feed.now);
    feed.run(LESSON_TIMINGS.celebrateMs + 50);
    expect(s.stage).toBe("dayDone");
  });

  it("a pause does not let a timer run out, and nothing half-heard counts", () => {
    const { s, feed } = lesson();
    s.modelDone(feed.now);
    feed.run(LESSON_TIMINGS.silenceMs - 1000);
    feed.run(200, ORAL);
    s.interrupt();
    feed.away(60_000);
    feed.run(300);
    expect(s.phase).toBe("childTurn");
    expect(s.view(feed.now).spokenInSet).toBe(0);
  });

  it("skip leaves the word at once and is never counted", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    s.skip(feed.now);
    expect(s.view(feed.now).word).toBe("ปา");
    expect(s.view(feed.now).spokenInSet).toBe(0);
    expect(records).toHaveLength(0);
  });

  describe("leaving while the adult's optional button is still open", () => {
    const spoken = () => {
      const l = lesson();
      l.s.modelDone(l.feed.now);
      l.feed.say(ORAL);
      expect(l.s.phase).toBe("awaitRating");
      expect(l.records).toHaveLength(0);
      return l;
    };

    it("keeps the try, once, as not rated", () => {
      const { s, feed, records } = spoken();
      s.leave(feed.now);
      s.leave(feed.now);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ itemId: "p-syl-uu", rating: null, closedBy: "skip" });
      expect(toNewAttempt(records[0]).pass.usable).toBe(true);
    });

    it("a late button or the timer running out adds nothing to it", () => {
      const { s, feed, records } = spoken();
      s.leave(feed.now);
      s.rate("notLike", feed.now);
      s.noRating(feed.now);
      feed.run(LESSON_TIMINGS.ratingMs + 50);
      expect(records).toHaveLength(1);
    });

    it("a try already rated is not saved again", () => {
      const { s, feed, records } = spoken();
      s.rate("like", feed.now);
      s.leave(feed.now);
      expect(records).toHaveLength(1);
      expect(records[0].rating).toBe("like");
    });

    it("never counts toward the three in a row and never tells the therapist", () => {
      const { s, feed, records, alerts } = lesson();
      for (let i = 0; i < 3; i++) {
        s.modelDone(feed.now);
        feed.say(NASAL_HIGH);
        if (i < 2) {
          s.rate("notLike", feed.now);
          feed.run(LESSON_TIMINGS.hintMs + 50);
        }
      }
      s.leave(feed.now);
      expect(records).toHaveLength(3);
      expect(records[2]).toMatchObject({ streakAfter: 2, stepBack: false });
      expect(alerts).toEqual([]);
    });

    it("with nothing waiting it changes nothing, and the lesson can go on (the screen may only be re-mounting)", () => {
      const { s, feed, records } = lesson();
      s.leave(feed.now);
      expect(s.phase).toBe("modelDemo");
      s.modelDone(feed.now);
      s.leave(feed.now);
      expect(s.phase).toBe("childTurn");
      feed.say(ORAL);
      expect(s.phase).toBe("awaitRating");
      expect(records).toHaveLength(0);
    });
  });

  it("'listen again' on the child's turn replays the word without counting", () => {
    const { s, feed } = lesson();
    s.modelDone(feed.now);
    s.listenAgain(feed.now);
    expect(s.phase).toBe("modelReplay");
    expect(s.view(feed.now).spokenInSet).toBe(0);
  });
});

describe("records → attempt log", () => {
  it("maps a judged record onto a valid log entry (like → same, mock → demo)", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    feed.say(ORAL);
    s.rate("like", feed.now);
    const input = toNewAttempt(records[0], { lessonId: "lesson-1" });
    expect(input).toMatchObject({ parentRating: "same", device: { kind: "demo" }, pass: { usable: true, withinThreshold: true, passed: true }, issue: null });
    expect(input).not.toHaveProperty("airflow");
    const res = normalizeAttempt(input, new Date(), () => false);
    expect(res.ok).toBe(true);
  });

  it("carries today's device-check mark (null when the caller does not know it)", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    feed.say(ORAL);
    s.rate("like", feed.now);
    expect(toNewAttempt(records[0], { dailyCheck: "fail" }).dailyCheck).toBe("fail");
    expect(toNewAttempt(records[0]).dailyCheck).toBeNull();
  });

  it("keeps no nasalance for an unusable try and names its issue", () => {
    const { s, feed, records } = lesson();
    s.modelDone(feed.now);
    feed.say(QUIET);
    const input = toNewAttempt(records[0]);
    expect(input).toMatchObject({ nasalance: null, issue: "quiet", pass: { usable: false, withinThreshold: null, passed: false } });
    expect(normalizeAttempt(input, new Date(), () => false).ok).toBe(true);
  });
});

describe("copy", () => {
  it("never blames the child in the words the screen shows (decision 8)", () => {
    expect(GUILT_PATTERN.test("ลองคำนี้ก่อนนะ แล้วค่อยกลับมาใหม่")).toBe(false);
  });
});
