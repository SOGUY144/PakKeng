import { useEffect, useRef, useState } from "react";
import { BuddySays, BuddyScene, PauseCard, SCENE_WHO } from "../components/BuddyScene";
import { AdultSheet, AdviceSheet, CheckCircle, CheckPicture, CheckSteps, ListenPreview } from "../components/CheckParts";
import { Icon } from "../components/Icon";
import { CheckLog } from "../data/dailyChecks";
import { useActiveChild, useDB } from "../data/store";
import { practiceDaysThisWeek } from "../data/todayPath";
import { useLessonLog } from "./useLessonLog";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { playExample, stopExample } from "../lib/speech";
import { checkAdvice, checkScene } from "../signal/check/checkScene";
import { CheckSession, type CheckView } from "../signal/check/checkSession";
import { demoSignalFor, type DemoCheck } from "../signal/check/demoChecks";
import type { MockParams } from "../signal/MockSignalSource";
import { currentDevice, mockSource, signalKind, signalSource } from "../signal/mock";
import { BuddyController } from "../three/buddy/buddyController";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import "../styles/lesson.css";

/**
 * #/calibrate — screen B, the check before play (design/mockups/B-before-play.html, approved 21 ธ.ค. 2569):
 * quiet for 3 s → hum มมม → say ปาปา → the lesson, or (device not ready) the adult chooses: try again, or the
 * listening game that measures nothing. Logic and wording live in src/signal/check (tested); this file draws them,
 * speaks the bunny's lines and saves the result.
 */

/** Demo mode: let the simulated device "hear" what the chosen result needs. Only writes what changed. */
function driveDemo(demo: DemoCheck, v: CheckView): void {
  const want = demoSignalFor(demo, v);
  const have = mockSource.getParams();
  if ((Object.keys(want) as (keyof typeof want)[]).some((k) => want[k] !== have[k])) mockSource.setParams(want);
}

export function CheckScreen() {
  const child = useActiveChild();
  const db = useDB();
  const lessonLog = useLessonLog();
  const reduced = useReducedMotion();
  const [demo, setDemo] = useState<DemoCheck>("ok");
  const demoRef = useRef<DemoCheck>("ok");
  const [adult, setAdult] = useState(false);
  const adultBtn = useRef<HTMLButtonElement>(null);
  const [ctl] = useState(() => new BuddyController({ who: SCENE_WHO, source: "device", loopModel: false, reduced }));

  const [log] = useState(() => new CheckLog());

  const runtime = useGameRuntime(
    () => new CheckSession(),
    (s, frame, now) => {
      if (signalSource().kind === "mock") driveDemo(demoRef.current, s.view(now));
      s.tick(frame.samples ?? [], now);
      // saved in the frame that made it, under the source that was listening
      const { result: done } = s.view(now);
      if (done) log.finished(child.id, done, { source: signalKind(), at: new Date(), deviceId: currentDevice().deviceId });
    },
  );
  const session = runtime.game;
  const source = useSourceGuard(() => {
    setAdult(false);
    runtime.restart();
  });
  const v = session.view(performance.now());
  const scene = checkScene(v);
  const advice = checkAdvice(v);
  const paused = runtime.paused !== null;

  // the demo drives the shared simulated device: give it back as it was for the next screen
  useEffect(() => {
    const before: MockParams = { ...mockSource.getParams() };
    return () => mockSource.setParams(before);
  }, []);

  // The bunny's turn: one line per prompt or result. Listening opens only after both the mouth and the voice have
  // ended, and a pause silences it; the same prompt starts over afterwards.
  const line = v.stage === "prompt" ? `prompt-${v.promptId}` : v.stage === "result" ? `result-${scene.id}` : v.stage;
  useEffect(() => {
    const at = session.view(performance.now());
    const s = checkScene(at);
    ctl.set({ state: s.buddy, word: s.buddyWord, loopModel: s.buddyLoop, hold: null });
    if (paused || !s.say || at.stage === "listen") return undefined;
    let live = true;
    const ended = { mouth: s.buddy !== "modelSpeaking", voice: false };
    const finish = () => {
      if (live && ended.mouth && ended.voice) session.promptDone(at.promptId, performance.now());
    };
    const off = ctl.whenModelDone(() => {
      ended.mouth = true;
      finish();
    });
    void playExample(s.say).then(() => {
      ended.voice = true;
      finish();
    });
    return () => {
      live = false;
      off();
      stopExample();
    };
  }, [line, paused, ctl, session]);

  useEffect(() => {
    ctl.set({ reduced });
  }, [ctl, reduced]);

  // the clinician's log hears about it only when the child is sent to the listening game
  const { result } = v;
  const toListen = v.next === "listen";
  useEffect(() => {
    if (toListen && result) log.givenUp(child.id, result);
  }, [toListen, result, child.id, log]);

  const go = v.autoInMs === 0;
  useEffect(() => {
    if (go) navigate("lesson");
  }, [go]);

  // focus goes back to the button once the header can be reached again
  const wasAdult = useRef(false);
  useEffect(() => {
    if (wasAdult.current && !adult) adultBtn.current?.focus();
    wasAdult.current = adult;
  }, [adult]);

  const openAdult = () => {
    runtime.pause();
    setAdult(true);
  };
  const closeAdult = () => {
    setAdult(false);
    runtime.resume();
  };
  const pickDemo = (d: DemoCheck) => {
    demoRef.current = d;
    setDemo(d);
    setAdult(false);
    runtime.restart();
  };

  const days = practiceDaysThisWeek(db.sessions, new Date(), child.id, undefined, lessonLog);
  // with less motion the ring moves once a second, like the number
  const left = reduced ? Math.ceil(v.leftMs / 1000) * 1000 : v.leftMs;
  const share = v.stage === "listen" ? Math.min(1, left / v.totalMs) : null;

  return (
    <BuddyScene
      ctl={ctl}
      active={!paused}
      reduced={reduced}
      title="เช็กเครื่องก่อนเล่น"
      onBack={() => navigate("home")}
      modal={adult}
      middle={
        scene.id === "nomeasure" ? (
          <p className="check-days">
            {days > 0 ? (
              <span className="check-days__chip">
                <span className="check-days__tick" aria-hidden="true">
                  <Icon name="check" size={16} />
                </span>
                ฝึก {days}/7 วัน
              </span>
            ) : null}
          </p>
        ) : (
          <CheckSteps marks={scene.steps} />
        )
      }
      right={
        <button ref={adultBtn} type="button" className="world-btn scene-b__adult" onClick={openAdult} aria-label="สำหรับผู้ใหญ่ (พักการเช็ก)">
          <Icon name="user" size={22} />
        </button>
      }
      bubble={
        <>
          {scene.id === "nomeasure" ? (
            <ListenPreview />
          ) : (
            <span className={`scene-b__pic scene-b__pic--${scene.id}`} aria-hidden="true">
              <CheckPicture id={scene.id} />
            </span>
          )}
          <span className={`scene-b__word${scene.id === "hum" || scene.id === "papa" ? "" : " scene-b__word--md"}`} lang="th">
            {scene.word}
          </span>
        </>
      }
      dock={
        <>
          <BuddySays text={scene.say} />
          {scene.id === "ok" ? (
            <button key="go" type="button" className="btn btn--primary btn--lg scene-b__go" onClick={() => navigate("lesson")} autoFocus>
              <Icon name="play" size={24} /> ไปเล่นกัน
            </button>
          ) : scene.id === "nomeasure" ? (
            <button key="listen" type="button" className="btn btn--primary btn--lg scene-b__go" onClick={() => navigate("listen")} autoFocus>
              <Icon name="play" size={24} /> ไปเล่นเกมฟัง
            </button>
          ) : (
            <>
              <CheckCircle scene={scene} share={share} />
              <span className="check-dots" aria-hidden="true">
                {scene.count !== null ? [1, 2, 3].map((i) => <i key={i} className={i <= (scene.count ?? 0) ? undefined : "is-off"} />) : null}
              </span>
              <p className="scene-b__label">{scene.label}</p>
            </>
          )}
          <p className="scene-b__note">
            <Icon name={scene.id === "hum" || scene.id === "papa" ? "clock" : scene.id === "ok" ? "check" : "info"} size={14} />
            <span>{scene.note}</span>
          </p>
        </>
      }
      sheet={
        adult ? (
          <AdultSheet mock={source === "demo"} demo={demo} onDemo={pickDemo} onClose={closeAdult} />
        ) : advice ? (
          <AdviceSheet key={`${result?.finishedAt}`} advice={advice} onRetry={() => session.retry()} onListen={() => session.chooseListening()} />
        ) : null
      }
    >
      {paused && !adult ? <PauseCard note="ตอนพัก ไมค์ไม่ฟัง และไม่มีอะไรถูกนับ" onResume={runtime.resume} onHome={() => navigate("home")} /> : null}
    </BuddyScene>
  );
}

export default CheckScreen;
