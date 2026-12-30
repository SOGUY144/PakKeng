import { Icon } from "../components/Icon";
import { RenderImg } from "../components/RenderImg";
import { GAME_NAME, POSITIONING, RESEARCH_NOTE, VALIDATION_NOTE } from "../data/copy";
import { hrefFor, navigate } from "../lib/router";
import "../styles/welcome.css";

/** Friends waiting on the island (still renders of the real 3D models, no WebGL needed here). */
const FRIENDS = ["bird", "turtle", "crab", "dog"] as const;

/**
 * Welcome: Home's island with the friends waiting on it, the app's name and one start button.
 * Shown when the app is opened from its plain link; in-app "home" links and shared #/screen links skip it.
 */
export function WelcomeScreen() {
  return (
    <main className="welcome">
      <a className="welcome__teacher" href={hrefFor("dashboard")}>
        <span aria-hidden="true">
          <Icon name="user" size={20} />
        </span>
        สำหรับครู
      </a>

      <header className="welcome__title">
        <h1>{GAME_NAME}</h1>
        <p>มาฝึกพูดกับเพื่อน ๆ กัน</p>
      </header>

      <div className="welcome__stage" aria-hidden="true">
        <div className="welcome__isle">
          <img className="welcome__ground" src={`${import.meta.env.BASE_URL}renders/home-island-wide.webp`} alt="" draggable={false} />
          {FRIENDS.map((f) => (
            <span key={f} className={`welcome__friend welcome__friend--${f}`}>
              <RenderImg name={`hero-${f}`} fallback={<RenderImg name={`friend-${f}`} fallback={null} />} />
            </span>
          ))}
          <span className="welcome__friend welcome__friend--bunny">
            <RenderImg name="hero-bunny" fallback={<RenderImg name="avatar-bunny" fallback={null} />} />
          </span>
        </div>
      </div>

      <button type="button" className="welcome__go" onClick={() => navigate("home")}>
        <Icon name="play" size={30} /> เริ่มเล่น
      </button>

      <footer className="welcome__foot">
        <p>
          <strong>{RESEARCH_NOTE}</strong>
        </p>
        <p>
          {POSITIONING} {VALIDATION_NOTE}
        </p>
      </footer>
    </main>
  );
}
