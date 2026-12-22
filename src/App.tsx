import { lazy, Suspense, useEffect } from "react";
import { GAME_NAME } from "./data/copy";
import { Icon } from "./components/Icon";
import { ToastRegion } from "./components/Toast";
import { useActiveChild } from "./data/store";
import { navigate, useRoute, type Route } from "./lib/router";
import { BalloonScreen } from "./screens/BalloonScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { FrogScreen } from "./screens/FrogScreen";
import { GateScreen } from "./screens/GateScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { IslandScreen } from "./screens/IslandScreen";
import { KickScreen } from "./screens/KickScreen";
import { ResultScreen } from "./screens/ResultScreen";
import { RunnerScreen } from "./screens/RunnerScreen";
import { TowerScreen } from "./screens/TowerScreen";
import { TrainScreen } from "./screens/TrainScreen";
import { PlaneScreen } from "./screens/PlaneScreen";
import { BakeryScreen } from "./screens/BakeryScreen";
import { LabScreen } from "./screens/LabScreen";
import { ReportScreen } from "./screens/ReportScreen";
import { WelcomeScreen } from "./screens/WelcomeScreen";

// prototype (#/buddy, not linked from any menu): its own chunk, so the app's first load does not grow
const BuddyLabScreen = lazy(() => import("./screens/BuddyLabScreen"));
// screen A “ครูพาพูด” (#/lesson): the same buddy chunk plus the lesson flow
const LessonScreen = lazy(() => import("./screens/LessonScreen"));
// screen B, the pre-play device check (#/calibrate: Home's mic step), and the game that measures nothing (#/listen)
const CheckScreen = lazy(() => import("./screens/CheckScreen"));
const ListenScreen = lazy(() => import("./screens/ListenScreen"));

const TITLES: Record<Route, string> = {
  welcome: "ยินดีต้อนรับ",
  home: "หน้าหลัก",
  calibrate: "เช็กเครื่องก่อนเล่น",
  runner: "กระต่ายวิ่ง",
  gate: "เปิดประตู",
  result: "สรุปรอบ",
  balloon: "บอลลูน",
  frog: "กบข้ามบึง",
  kick: "ยิงจุดโทษ",
  tower: "หอคอยเมฆ",
  train: "รถไฟส่งของ",
  plane: "นักบินฟองสบู่",
  bakery: "ร้านขนมของเพื่อน",
  island: "เกาะของฉัน",
  dashboard: "แดชบอร์ดนักแก้ไขการพูด",
  report: "รายงานรอบฝึก",
  lab: "ห้องแล็บทดสอบเครื่อง",
  buddy: "เพื่อนพูดเก่ง (ต้นแบบ)",
  lesson: "ครูพาพูด",
  listen: "ฟังแล้วแตะ",
};

/** A game the teacher has not enabled for this child cannot be opened by URL either. */
function Locked({ game }: { game: string }) {
  return (
    <div className="kid-screen">
      <div className="kid-frame kid-frame--page">
        <section className="card empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="lock" size={28} />
          </span>
          <h1 className="empty__title">ครูยังไม่เปิด{game}</h1>
          <p>เกมนี้ยังไม่อยู่ในแผนการฝึกที่นักแก้ไขการพูดตั้งไว้ให้ ลองเล่นเกมในภารกิจวันนี้ก่อนนะ</p>
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={() => navigate("home")}>
            กลับหน้าหลัก
          </button>
        </section>
      </div>
    </div>
  );
}

function Screen({ route }: { route: Route }) {
  const plan = useActiveChild().plan;
  if (route === "runner" && !plan.games.runner) return <Locked game="เกมกระต่ายวิ่ง" />;
  if (route === "gate" && !plan.gateEnabled) return <Locked game="ด่านประตูเสียงนาสิก" />;
  if (route === "balloon" && !plan.games.balloon) return <Locked game="เกมบอลลูน" />;
  if (route === "frog" && !plan.games.frog) return <Locked game="เกมกบข้ามบึง" />;
  if (route === "kick" && !plan.games.kick) return <Locked game="เกมยิงจุดโทษ" />;
  if (route === "tower" && !plan.games.tower) return <Locked game="เกมหอคอยเมฆ" />;
  if (route === "train" && !plan.games.train) return <Locked game="เกมรถไฟส่งของ" />;
  if (route === "plane" && !plan.games.plane) return <Locked game="เกมนักบินฟองสบู่" />;
  if (route === "bakery" && !plan.games.bakery) return <Locked game="เกมร้านขนมของเพื่อน" />;
  switch (route) {
    case "welcome":
      return <WelcomeScreen />;
    case "home":
      return <HomeScreen />;
    case "calibrate":
      return (
        <Suspense fallback={null}>
          <CheckScreen />
        </Suspense>
      );
    case "runner":
      return <RunnerScreen />;
    case "gate":
      return <GateScreen />;
    case "result":
      return <ResultScreen />;
    case "balloon":
      return <BalloonScreen />;
    case "frog":
      return <FrogScreen />;
    case "kick":
      return <KickScreen />;
    case "tower":
      return <TowerScreen />;
    case "train":
      return <TrainScreen />;
    case "plane":
      return <PlaneScreen />;
    case "bakery":
      return <BakeryScreen />;
    case "island":
      return <IslandScreen />;
    case "dashboard":
      return <DashboardScreen />;
    case "report":
      return <ReportScreen />;
    case "lab":
      return <LabScreen />;
    case "buddy":
      return (
        <Suspense fallback={null}>
          <BuddyLabScreen />
        </Suspense>
      );
    case "lesson":
      return (
        <Suspense fallback={null}>
          <LessonScreen />
        </Suspense>
      );
    case "listen":
      return (
        <Suspense fallback={null}>
          <ListenScreen />
        </Suspense>
      );
  }
}

export function App() {
  const route = useRoute();
  useEffect(() => {
    window.scrollTo(0, 0);
    // the report page sets its own title: it becomes the saved PDF's file name
    if (route !== "report") document.title = `${TITLES[route]} · ${GAME_NAME}`;
  }, [route]);

  return (
    <>
      <div className={`app ${route === "dashboard" ? "app--teacher" : route === "report" ? "app--report" : "app--kid"}`}>
        <Screen key={route} route={route} />
      </div>
      <ToastRegion />
    </>
  );
}
