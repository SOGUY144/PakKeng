import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/anuphan/400.css";
import "@fontsource/anuphan/500.css";
import "@fontsource/anuphan/600.css";
import "@fontsource/anuphan/700.css";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/kid.css";
import "./styles/dashboard.css";
import { App } from "./App";
import { initMotion } from "./lib/motion";
import { initHaptics } from "./lib/haptics";
import { initSfx } from "./lib/sfx";

initMotion();
initSfx();
initHaptics();

const root = createRoot(document.getElementById("root") as HTMLElement);
if (import.meta.env.DEV && new URLSearchParams(location.search).has("studio")) {
  // dev-only render studio: saves still images of the 3D models into public/renders/
  void import("./three/RenderStudio").then(({ RenderStudio }) => root.render(<RenderStudio />));
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
