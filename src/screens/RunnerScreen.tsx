import { useEffect, useMemo, useRef, useState } from "react";
import { Bunny, CloudPal } from "../components/Art";
import { GameScene, type PadButton } from "../components/GameScene";
import { RenderImg } from "../components/RenderImg";
import { Destination, RouteFlag } from "../components/RouteArt";
import { PickScene } from "../components/PickScene";
import { outfitOf, rewardsOf, speciesName } from "../data/rewards";
import { promptFor } from "../data/plan";
import { finishRound, setPendingRunner } from "../data/rounds";
import { ROUTES, routeById, routePoints, type Route, type RouteId } from "../data/routes";
import { routeDoneLine } from "../data/resultCards";
import { useActiveChild } from "../data/store";
import { useReducedMotion } from "../lib/hooks";
import { navigate } from "../lib/router";
import { exampleKind, playExample, stopExample, subscribeVoices } from "../lib/speech";
import { showToast } from "../lib/toast";
import type { CallIssue, CallItem } from "../logic/call";
import { ROUTE_LEGS, RouteRun } from "../logic/route";
import { signalKind, useSignalSource } from "../signal/mock";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import { callStatusLine } from "./callStatus";
import { routeCue } from "../logic/hapticCues";
import { playCue } from "./hapticCue";
import { callMoment, lastTry } from "./gameView";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import { useRewardDB } from "./useRewardDB";
import "../styles/runner.css";

const RUN_ISSUE: Record<CallIssue, string> = {
  quiet: "พูดด้วยเสียงปกติอีกครั้งนะ",
  loud: "พูดเสียงสบาย ๆ อีกครั้งนะ",
  lost: "สัญญาณหลุดไปแป๊บหนึ่ง พูดใหม่ได้เลย",
  channel: "รอผู้ใหญ่ช่วยดูไมค์แป๊บหนึ่ง",
};

/** Two ways through the same meadow: the child taps the one to run. Both are the same length. */
function RoutePicker({ onPick }: { onPick: (id: RouteId) => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const species = rewardsOf(db, child.id).species;
  return (
    <PickScene
      title="เลือกทางวิ่ง"
      ask="วันนี้วิ่งไปทางไหน"
      how={`แตะทางที่อยากไป พูดแล้ว${speciesName(species)}จะวิ่ง`}
      choices={ROUTES.map((r) => ({ id: r.id, name: r.name, sub: `ไป${r.destination}`, aria: `${r.name} วิ่งผ่าน ${ROUTE_LEGS - 1} ธง ไปถึง${r.destination}`, art: <RenderImg name={`route-${r.id}-${species}`} fallback={<Destination route={r} size={96} />} /> }))}
      onPick={onPick}
      threshold={child.plan.oralThreshold}
      world={{ game: "runner", species, outfit: outfitOf(db, child, signalKind()) }}
    />
  );
}

/** 2D fallback: the same route as a strip — flags come in from the right, the bunny runs one leg per word. */
function Route2D({ run, route }: { run: RouteRun; route: Route }) {
  const legs = run.legs;
  return (
    <div className="stage2d route2d">
      <div className="route2d__path" aria-hidden="true" />
      {Array.from({ length: legs }, (_, i) => i + 1).map((k) => {
        const x = 34 + (k - run.pos) * 48;
        if (x < -30 || x > 130) return null;
        return (
          <div key={k} className={k === legs ? "route2d__goal" : "route2d__flag"} style={{ left: `${x}%` }} aria-hidden="true">
            {k === legs ? <Destination route={route} size={140} /> : <RouteFlag color={route.flag} size={72} />}
          </div>
        );
      })}
      <div className={`route2d__bunny${run.running || run.dashing ? " is-running" : ""}`} aria-hidden="true">
        <Bunny size={88} />
      </div>
      <div className="route2d__pal" style={{ left: `${34 - 8 - 22 * run.gap}%` }} aria-hidden="true">
        <CloudPal size={64} />
      </div>
    </div>
  );
}

function RouteRound({ route, onPlayAgain }: { route: Route; onPlayAgain: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const plan = child.plan;
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  useSignalSource();
  const startedAt = useRef(new Date().toISOString());
  const [adultModel, setAdultModel] = useState(false);
  const [, setVoices] = useState(0);
  const points = useMemo(() => routePoints(route, ROUTE_LEGS), [route]);
  // the line under the word names the child's own character (กระต่าย / ลูกหมา / ไดโน / แมวเหมียว)
  const hero = useMemo(() => speciesName(rewardsOf(db, child.id).species), [db, child.id]);
  const items = useMemo<CallItem[]>(() => {
    const prompts = (plan.words.length ? plan.words : ["ปา"]).map((w) => promptFor(w, plan.level));
    return Array.from({ length: ROUTE_LEGS }, (_, k) => ({ id: String(k), word: prompts[k % prompts.length], resonance: "oral" }));
  }, [plan.words, plan.level]);

  useEffect(() => subscribeVoices(() => setVoices((n) => n + 1)), []);
  useEffect(() => () => stopExample(), []);

  const rt = useGameRuntime(
    () => new RouteRun(items, plan.oralThreshold),
    (game, frame, now, dt, round) => {
      const events = game.update(frame, now, dt);
      // optional vibration: setting off on a word, and reaching the destination by voice (the run does not listen)
      const lastHeard = game.call.state.words[game.legs - 1]?.heard === true;
      for (const e of events) playCue(routeCue(e, round, game.legs, lastHeard), frame, (t) => game.call.holdUntil(t));
      return events.some((e) => e.type === "finish");
    },
  );

  const { game, frame } = rt;
  const s = game.call.state;
  /** The point the bunny is heading for (1 … ROUTE_LEGS). */
  const goal = game.running ? (game.leg?.to ?? 1) : Math.min(game.reached + 1, ROUTE_LEGS);
  const stat = s.words[Math.min(s.index, s.words.length - 1)];
  const kind = exampleKind(stat.word);
  const playing = s.phase === "playing";
  const adultModelling = adultModel && playing && s.playKind === "model";
  const nextPoint = points[goal - 1];
  const frozen = !frame.valid && !playing && !game.running;

  let line = callStatusLine(s, frame, adultModelling, kind, "", RUN_ISSUE);
  if (game.done) line = { tone: "done", icon: "star", text: `ถึง${route.destination}แล้ว!` };
  else if (game.running) line = { tone: "heard", icon: "next", text: `วิ่งไป${nextPoint}…`, sub: "ระหว่างวิ่ง เกมยังไม่ฟัง" };
  else if (game.dashing)
    line =
      game.dash > 0.6
        ? { tone: "speak", icon: "next", text: "เกือบถึงธงแล้ว!", sub: `พูดจบคำ ${hero}จะวิ่งถึงธง` }
        : { tone: "speak", icon: "next", text: "วิ่งเลย!", sub: `พูดจนจบคำ ${hero}จะถึงธง` };
  else if (line.text === "พูดได้เลย") line = { ...line, sub: `พูดแล้ว${hero}จะวิ่งหนีเพื่อนเมฆ` };

  useEffect(() => {
    if (rt.paused !== null) stopExample();
  }, [rt.paused]);

  const settleAudio = () => {
    stopExample();
    setAdultModel(false);
  };

  const listen = () => {
    const g = rt.gameRef.current;
    if (!g || g.done || g.running) return;
    g.call.listenStart("model");
    if (kind === "none") {
      setAdultModel(true);
      return;
    }
    setAdultModel(false);
    void playExample(stat.word).then((r) => {
      if (rt.gameRef.current !== g) return;
      if (r === "ended") g.call.listenEnd(performance.now());
      else if (r === "error") setAdultModel(true);
    });
  };

  const adultDone = () => {
    setAdultModel(false);
    rt.gameRef.current?.call.listenEnd(performance.now());
  };

  const retry = () => {
    settleAudio();
    rt.gameRef.current?.call.retry();
  };

  const skip = () => {
    settleAudio();
    rt.gameRef.current?.skip();
  };

  const choice = { kind: "route" as const, id: route.id, label: `${route.name} ไป${route.destination}` };

  /** Save the round (or hand it to the door game when the plan has it on). */
  const save = (endedEarly: boolean, then: "result" | "gate" | "again") => {
    const g = game;
    if (g.attempts.length === 0 && g.reached === 0) {
      showToast("ยังไม่มีการพูดในรอบนี้ จึงยังไม่ได้บันทึก");
      if (then === "again") onPlayAgain();
      else navigate("home");
      return;
    }
    const practiceMs = g.call.state.practiceMs;
    if (then === "gate") {
      setPendingRunner({ childId: child.id, startedAt: startedAt.current, attempts: g.attempts, stars: g.stars, practiceMs, completed: g.done, choice, source });
      navigate("gate");
      return;
    }
    finishRound({ child, game: "runner", source: signalKind(), startedAt: startedAt.current, practiceMs, attempts: g.attempts, stars: g.stars, gate: null, choice, endedEarly });
    if (then === "again") {
      showToast("บันทึกรอบนี้แล้ว เลือกทางใหม่ได้เลย");
      onPlayAgain();
    } else navigate("result");
  };

  const finishEarly = () => {
    rt.gameRef.current?.finish();
    save(true, "result");
  };

  const restart = () => {
    settleAudio();
    startedAt.current = new Date().toISOString();
    rt.restart();
  };

  // one round = one signal source: switching demo <-> device mid-round starts the round again (nothing is mixed)
  const source = useSourceGuard(restart);
  const look = useMemo(() => ({ outfit: outfitOf(db, child, source), species: rewardsOf(db, child.id).species }), [db, child, source]);

  const is3d = mode.kind === "3d";
  const primary: PadButton | null = adultModelling
    ? { label: "ผู้ใหญ่พูดแล้ว ถึงตาหนู", icon: "ear", onClick: adultDone }
    : null;
  const busy = game.done || game.running;
  const target = { kind: "oral" as const, threshold: plan.oralThreshold };
  const moment = callMoment({ s, status: frame.status, valid: frame.valid, line, word: stat.word, kind, adultModelling, busy: game.running && !game.done, good: game.done });

  return (
    <GameScene
      title={route.name}
      stageClass="stage--runner"
      mode={mode}
      reduced={reduced}
      frozen={frozen}
      scene={
        is3d ? (
          <World3D
            kind="runner"
            route={route.id}
            tier={mode.tier}
            active={rt.paused === null}
            reduced={reduced}
            gameRef={rt.gameRef}
            frameRef={rt.frameRef}
            outfit={look.outfit}
            species={look.species}
          />
        ) : null
      }
      over={is3d ? null : <Route2D run={game} route={route} />}
      moment={moment}
      count={`ธงที่ ${goal}`}
      countLabel={`ถึงแล้ว ${game.reached} จาก ${ROUTE_LEGS} จุด`}
      steps={points.map((p, i) => {
        const reached = game.reached > i;
        return { state: reached ? (s.words[i]?.skipped ? "skip" : "done") : goal === i + 1 && !game.done ? "now" : "next", label: `${p} ${reached ? "ถึงแล้ว" : "ยังไม่ถึง"}` };
      })}
      listen={{ label: stat.listens > 0 ? "ฟังอีกครั้ง" : "ฟังคำ", icon: "speaker", onClick: listen, disabled: busy || playing }}
      main={primary}
      skip={{ label: "ข้าม", icon: "skip", onClick: skip, disabled: busy }}
      rt={rt}
      onRetry={busy ? null : retry}
      onRestart={restart}
      onFinish={finishEarly}
      onHome={() => navigate("home")}
      source={source}
      adult={{
        target,
        issue: s.issue,
        last: lastTry(game.attempts, target),
        facts: [
          ["ลองพูดที่สัญญาณใช้ได้", `${game.attempts.length} ครั้ง`],
          ["ถึงเกณฑ์ออกปากตามแผน", `${game.attempts.filter((a) => a.passed).length} ครั้ง`],
        ],
        notes: <p className="check-sheet__why">
          ตัวละครวิ่งต่อเมื่อเกมได้ยินเสียงที่สัญญาณใช้ได้ ข้ามช่วงได้โดยไม่เสียอะไร เกณฑ์ออกปาก {plan.oralThreshold}% ของผู้เชี่ยวชาญใช้บันทึกในหน้าผู้ดูแลเท่านั้น ไม่ได้ใช้ตัดสินในฉาก
        </p>,
      }}
      done={{
        pic: <RenderImg name={`route-${route.id}-${look.species}`} fallback={<Destination route={route} size={110} />} />,
        title: game.stars > 0 ? `ถึง${route.destination}แล้ว!` : `ถึง${route.destination}แล้ว`,
        text: routeDoneLine(game.stars, ROUTE_LEGS, route.name),
        stars: game.stars,
        actions: [
          ...(plan.gateEnabled ? [{ label: "ไปเปิดประตูต่อ", icon: "next" as const, onClick: () => save(false, "gate") }] : []),
          { label: "ดูสรุปรอบ", icon: "next", onClick: () => save(false, "result") },
          { label: "เลือกทางใหม่", icon: "refresh", onClick: () => save(false, "again") },
        ],
      }}
    />
  );
}

export function RunnerScreen() {
  const [route, setRoute] = useState<RouteId | null>(null);
  const [round, setRound] = useState(0);
  if (route === null) {
    return (
      <RoutePicker
        onPick={(id) => {
          setRoute(id);
          setRound((r) => r + 1);
        }}
      />
    );
  }
  return <RouteRound key={round} route={routeById(route)} onPlayAgain={() => setRoute(null)} />;
}
