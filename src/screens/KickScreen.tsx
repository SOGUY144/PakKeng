import { useEffect, useMemo, useRef, useState } from "react";
import { Bunny } from "../components/Art";
import { FriendPicture } from "../components/CallParts";
import { GameScene, type PadButton } from "../components/GameScene";
import { PickScene } from "../components/PickScene";
import { RenderImg } from "../components/RenderImg";
import { promptFor } from "../data/plan";
import { ledgerOf, outfitOf, rewardsOf } from "../data/rewards";
import { kickDoneLine } from "../data/resultCards";
import { finishRound } from "../data/rounds";
import { useActiveChild } from "../data/store";
import { TEAMS, teamById, type Team, type TeamId } from "../data/teams";
import { useReducedMotion } from "../lib/hooks";
import { motionReduced } from "../lib/motion";
import { navigate } from "../lib/router";
import { exampleKind, playExample, stopExample, subscribeVoices } from "../lib/speech";
import { playKickThump, playSuccessChime, stopSfx } from "../lib/sfx";
import { showToast } from "../lib/toast";
import type { CallIssue, CallItem } from "../logic/call";
import { KICK_SHOTS, KickMatch, type ShotStyle } from "../logic/kick";
import { signalKind } from "../signal/mock";
import { stageMode, useGfx } from "../three/gfx";
import { World3D } from "../three/World3D";
import { callStatusLine, type Line } from "./callStatus";
import { kickCue } from "../logic/hapticCues";
import { playCue } from "./hapticCue";
import { callMoment, lastTry } from "./gameView";
import { useGameRuntime } from "./useGameRuntime";
import { useSourceGuard } from "./useSourceGuard";
import { useRewardDB } from "./useRewardDB";
import "../styles/kick.css";

const KICK_ISSUE: Record<CallIssue, string> = {
  quiet: "พูดด้วยเสียงปกติอีกครั้งนะ",
  loud: "พูดเสียงสบาย ๆ อีกครั้งนะ",
  lost: "สัญญาณหลุดไปแป๊บหนึ่ง พูดใหม่ได้เลย",
  channel: "รอผู้ใหญ่ช่วยดูไมค์แป๊บหนึ่ง",
};

/** Where each ball ends inside the 2D goal (percent of the goal box) — the same fixed order as the 3D scene. */
const AIM_2D: Record<ShotStyle, { x: number; y: number }> = {
  "low-left": { x: 16, y: 78 },
  "high-right": { x: 84, y: 24 },
  chip: { x: 50, y: 16 },
  "low-right": { x: 82, y: 80 },
  "top-left": { x: 18, y: 22 },
};

function TrophyArt({ size = 96 }: { size?: number }) {
  return (
    <svg viewBox="0 0 96 96" width={size} height={size} aria-hidden="true">
      <path d="M30 14h36v20c0 14-8 24-18 24S30 48 30 34z" fill="#ffd34d" stroke="#b07800" strokeWidth="3" strokeLinejoin="round" />
      <path d="M30 20H18c0 12 6 18 14 18M66 20h12c0 12-6 18-14 18" fill="none" stroke="#b07800" strokeWidth="3" strokeLinecap="round" />
      <path d="M42 58h12v12H42z" fill="#ffc21a" stroke="#b07800" strokeWidth="3" />
      <rect x="30" y="70" width="36" height="10" rx="4" fill="#8a5a2b" stroke="#5b3a18" strokeWidth="3" />
      <path d="M40 26l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#fff6c9" />
    </svg>
  );
}

/** The team sets the goalie, colours and crowd. Every team plays the same way. */
function TeamPicker({ onPick }: { onPick: (id: TeamId) => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  return (
    <PickScene
      title="ยิงจุดโทษ"
      ask="วันนี้เตะกับทีมไหน"
      how="แตะเพื่อนที่อยากเตะด้วย พูดคำแล้วนักเตะจะเตะลูก"
      choices={TEAMS.map((t) => ({ id: t.id, name: t.name, aria: `ยิงประตูกับ${t.name}`, art: <FriendPicture id={t.goalie} word={t.name} /> }))}
      onPick={onPick}
      threshold={child.plan.oralThreshold}
      world={{ game: "kick", species: rewardsOf(db, child.id).species, outfit: outfitOf(db, child, signalKind()) }}
    />
  );
}

/** 2D fallback: the same pitch from behind the kicker — the ball flies to the same corner as in 3D, the goalie dives the other way. */
function Kick2D({ match, team }: { match: KickMatch; team: Team }) {
  const aim = AIM_2D[match.style];
  const flying = match.phase === "flight";
  const inNet = match.phase === "cheer";
  const k = flying ? match.flightK : inNet ? 1 : 0;
  // goal box: left 22–78 %, top 10–44 % of the stage; the penalty spot sits at 50 %, 84 %
  const gx = 22 + (aim.x / 100) * 56;
  const gy = 10 + (aim.y / 100) * 34;
  const lift = Math.sin(Math.PI * k) * (match.style === "chip" ? 20 : 7);
  const bx = 50 + (gx - 50) * k;
  const by = 84 + (gy - 84) * k - lift;
  const dive = flying || inNet ? (aim.x < 45 ? "right" : aim.x > 55 ? "left" : "low") : null;
  return (
    <div className="stage2d kick2d" style={{ ["--team" as string]: team.color, ["--team-deep" as string]: team.deep }}>
      <div className="kick2d__stands" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={`kick2d__fan${inNet ? " is-cheer" : ""}`} style={{ ["--i" as string]: String(i) }} />
        ))}
      </div>
      <div className={`kick2d__goal${inNet ? " is-bulge" : ""}`} aria-hidden="true" />
      <div className={`kick2d__goalie${dive ? ` is-dive-${dive}` : ""}${match.charging ? " is-ready" : ""}`} aria-hidden="true">
        <FriendPicture id={team.goalie} word={team.name} />
      </div>
      <div className="kick2d__spot" aria-hidden="true" />
      <div className={`kick2d__ball${flying ? " is-flying" : ""}`} style={{ left: `${bx}%`, top: `${by}%` }} aria-hidden="true" />
      <div className={`kick2d__kicker${match.charging ? " is-running" : ""}`} style={{ ["--runup" as string]: String(match.runup) }} aria-hidden="true">
        <Bunny size={84} />
      </div>
    </div>
  );
}

function KickRound({ team, onPlayAgain }: { team: Team; onPlayAgain: () => void }) {
  const child = useActiveChild();
  const db = useRewardDB();
  const plan = child.plan;
  const reduced = useReducedMotion();
  const mode = stageMode(useGfx());
  const startedAt = useRef(new Date().toISOString());
  const [adultModel, setAdultModel] = useState(false);
  const [, setVoices] = useState(0);
  const items = useMemo<CallItem[]>(() => {
    const prompts = (plan.words.length ? plan.words : ["ปา"]).map((w) => promptFor(w, plan.level));
    return Array.from({ length: KICK_SHOTS }, (_, k) => ({ id: String(k), word: prompts[k % prompts.length], resonance: "oral" }));
  }, [plan.words, plan.level]);

  useEffect(() => subscribeVoices(() => setVoices((n) => n + 1)), []);
  useEffect(
    () => () => {
      stopExample();
      stopSfx();
    },
    [],
  );

  const rt = useGameRuntime(
    () => new KickMatch(items, plan.oralThreshold, { cheerMs: motionReduced() ? 900 : undefined }),
    (game, frame, now, dt, round) => {
      const events = game.update(frame, now, dt);
      // sound only while the game is not listening (ball in flight / celebration); silenced before it listens again
      for (const e of events) {
        if (e.type === "kick") playKickThump();
        else if (e.type === "goal") playSuccessChime();
        else if (e.type === "ready" || e.type === "finish") stopSfx();
        // optional vibration: one per ball, at the goal (the celebration does not listen; the mics stay closed after it)
        playCue(kickCue(e, round), frame, (t) => game.call.holdUntil(t));
      }
      return events.some((e) => e.type === "finish");
    },
  );

  const settleAudio = () => {
    stopExample();
    setAdultModel(false);
  };

  const restart = () => {
    settleAudio();
    startedAt.current = new Date().toISOString();
    rt.restart();
  };

  // one round = one signal source: switching demo ↔ device mid-round starts the round again
  const source = useSourceGuard(restart);

  // the round re-renders every frame: read the character, clothes and pet once per data change
  const look = useMemo(() => {
    const r = rewardsOf(db, child.id);
    return { outfit: outfitOf(db, child, source), species: r.species, buddy: ledgerOf(r, source).buddy ?? "" };
  }, [db, child, source]);

  const { game, frame } = rt;
  const s = game.call.state;
  const stat = s.words[Math.min(s.index, s.words.length - 1)];
  const kind = exampleKind(stat.word);
  const playing = s.phase === "playing";
  const adultModelling = adultModel && playing && s.playKind === "model";
  const frozen = !frame.valid && !playing && !game.busy;
  const ball = Math.min(game.shot, KICK_SHOTS - 1) + 1;

  let line: Line = callStatusLine(s, frame, adultModelling, kind, "", KICK_ISSUE);
  if (game.done) line = { tone: "done", icon: "star", text: game.goals > 0 ? `ยิงเข้า ${game.goals} ลูก!` : "จบรอบแล้ว" };
  else if (game.phase === "flight") line = { tone: "heard", icon: "next", text: "เตะแล้ว!", sub: "ระหว่างลูกลอย เกมยังไม่ฟัง" };
  else if (game.phase === "cheer") line = { tone: "done", icon: "star", text: "เข้าประตู!", sub: "แตะ “ลูกต่อไป” ได้เลย" };
  else if (game.charging)
    line =
      game.runup > 0.6
        ? { tone: "speak", icon: "next", text: "เกือบถึงลูกแล้ว!", sub: "พูดจนจบคำ นักเตะจะเตะ" }
        : { tone: "speak", icon: "next", text: "วิ่งเลย!", sub: "พูดจนจบคำ แล้วเตะ" };
  else if (line.text === "พูดได้เลย") line = { ...line, sub: "พูดแล้วนักเตะจะวิ่งไปเตะลูก" };

  useEffect(() => {
    if (rt.paused !== null) {
      stopExample();
      stopSfx();
    }
  }, [rt.paused]);

  const listen = () => {
    const g = rt.gameRef.current;
    if (!g || g.done || g.busy) return;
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

  // skipping the last ball, or "ลูกต่อไป" after the last goal, ends the round outside the frame loop: tell the runtime
  const skip = () => {
    settleAudio();
    if (rt.gameRef.current?.skip().some((e) => e.type === "finish")) rt.end();
  };

  const nextBall = () => {
    stopSfx();
    if (rt.gameRef.current?.skipCheer().some((e) => e.type === "finish")) rt.end();
  };

  const save = (endedEarly: boolean, then: "result" | "again") => {
    const g = game;
    if (g.attempts.length === 0 && g.goals === 0) {
      showToast("ยังไม่ได้ลองพูดในรอบนี้ จึงยังไม่ได้บันทึก");
      if (then === "again") onPlayAgain();
      else navigate("home");
      return;
    }
    finishRound({
      child,
      game: "kick",
      source,
      startedAt: startedAt.current,
      practiceMs: g.call.state.practiceMs,
      attempts: g.attempts,
      stars: g.goals,
      kick: { goals: g.goals, shots: g.shots, team: team.id },
      choice: { kind: "team", id: team.id, label: team.name },
      endedEarly,
    });
    if (then === "again") {
      showToast("บันทึกรอบนี้แล้ว เลือกทีมใหม่ได้เลย");
      onPlayAgain();
    } else navigate("result");
  };

  const finishEarly = () => {
    rt.gameRef.current?.finish();
    save(true, "result");
  };

  const primary: PadButton | null = adultModelling
    ? { label: "ผู้ใหญ่พูดแล้ว ถึงตาหนู", icon: "ear", onClick: adultDone }
    : game.phase === "cheer"
      ? { label: "ลูกต่อไป", icon: "next", onClick: nextBall }
      : null;
  const busy = game.done || game.busy;
  const target = { kind: "oral" as const, threshold: plan.oralThreshold };
  const moment = callMoment({ s, status: frame.status, valid: frame.valid, line, word: stat.word, kind, adultModelling, busy: game.phase === "flight", good: game.done || game.phase === "cheer" });

  return (
    <GameScene
      title={`เตะกับ${team.name}`}
      stageClass="stage--kick"
      stageStyle={{ ["--team" as string]: team.color, ["--team-deep" as string]: team.deep }}
      mode={mode}
      reduced={reduced}
      frozen={frozen}
      scene={
        mode.kind === "3d" ? (
          <World3D
            kind="kick"
            team={team.id}
            tier={mode.tier}
            active={rt.paused === null}
            reduced={reduced}
            gameRef={rt.gameRef}
            frameRef={rt.frameRef}
            outfit={look.outfit}
            species={look.species}
            buddy={look.buddy}
          />
        ) : null
      }
      over={mode.kind === "3d" ? null : <Kick2D match={game} team={team} />}
      moment={moment}
      count={`ลูกที่ ${ball}`}
      countLabel={`เข้าประตู ${game.goals} จาก ${KICK_SHOTS} ลูก`}
      steps={game.results.map((r, i) => ({
        state: r === "goal" ? "done" : r === "skip" ? "skip" : i === game.shot && !game.done ? "now" : "next",
        label: `ลูกที่ ${i + 1} ${r === "goal" ? "เข้าประตู" : r === "skip" ? "ข้าม" : "ยังไม่เตะ"}`,
      }))}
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
        notes: (
          <p className="check-sheet__why">
            ลูกเข้าประตูทุกครั้งที่ตรวจพบการลองพูดที่สัญญาณใช้ได้ ข้ามลูกได้โดยไม่เสียอะไร ทิศและแรงเตะไม่ขึ้นกับความดังหรือค่าเสียงจมูก เกณฑ์ออกปาก {plan.oralThreshold}% ของผู้เชี่ยวชาญใช้บันทึกในหน้าผู้ดูแลเท่านั้น ไม่ได้ใช้ตัดสินในฉาก
          </p>
        ),
      }}
      done={{
        pic: game.goals > 0 ? <RenderImg name="trophy" fallback={<TrophyArt size={104} />} /> : null,
        title: game.goals > 0 ? `ยิงเข้า ${game.goals} ลูก!` : "จบรอบแล้ว",
        text: kickDoneLine(game.goals, game.shots, team.name),
        stars: game.goals,
        actions: [
          { label: "ดูสรุปรอบ", icon: "next", onClick: () => save(false, "result") },
          { label: "เลือกทีมใหม่", icon: "refresh", onClick: () => save(false, "again") },
        ],
      }}
    />
  );
}

export function KickScreen() {
  const [team, setTeam] = useState<TeamId | null>(null);
  const [round, setRound] = useState(0);
  if (team === null) {
    return (
      <TeamPicker
        onPick={(id) => {
          setTeam(id);
          setRound((r) => r + 1);
        }}
      />
    );
  }
  return <KickRound key={round} team={teamById(team)} onPlayAgain={() => setTeam(null)} />;
}
