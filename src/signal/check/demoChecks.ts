import type { MockParams } from "../MockSignalSource";
import type { CheckView } from "./checkSession";

/**
 * Demo mode only: what the simulated device "hears" so that each result of the check can be shown on purpose.
 * It drives the labelled mock source; nothing here runs with a real device.
 */
export type DemoCheck = "ok" | "refit" | "congested" | "tooQuiet" | "noisyRoom" | "noDevice";

export const DEMO_CHECKS: readonly { id: DemoCheck; label: string }[] = [
  { id: "ok", label: "พร้อม" },
  { id: "refit", label: "แยกไม่ชัด" },
  { id: "congested", label: "คัดจมูก" },
  { id: "tooQuiet", label: "ไม่ได้ยินเสียง" },
  { id: "noisyRoom", label: "ห้องเสียงดัง" },
  { id: "noDevice", label: "ไม่พบเครื่อง" },
];

/** Simulated nasal % of มมม and ปาปา. */
const NASAL: Record<DemoCheck, { hum: number; papa: number }> = {
  ok: { hum: 88, papa: 14 },
  refit: { hum: 60, papa: 48 },
  congested: { hum: 35, papa: 12 },
  tooQuiet: { hum: 88, papa: 14 },
  noisyRoom: { hum: 88, papa: 14 },
  noDevice: { hum: 88, papa: 14 },
};

/** The simulated child speaks from here to here inside a 3.5 s step (time to react, then a breath). */
const SPEAK_FROM_MS = 400;
const SPEAK_TO_MS = 3000;

type Driven = Pick<MockParams, "oralPercent" | "speechMode" | "holding" | "pattern" | "level" | "channels" | "linkUp">;

export function demoSignalFor(demo: DemoCheck, v: Pick<CheckView, "stage" | "step" | "stepElapsedMs">): Driven {
  const listening = v.stage === "listen";
  const inWindow = v.stepElapsedMs >= SPEAK_FROM_MS && v.stepElapsedMs < SPEAK_TO_MS;
  const speaks = listening && (v.step === "settle" ? demo === "noisyRoom" : demo !== "tooQuiet" && inWindow);
  return {
    oralPercent: 100 - NASAL[demo][v.step === "papa" ? "papa" : "hum"],
    speechMode: speaks ? "on" : "off",
    holding: false,
    pattern: "manual",
    level: "normal",
    channels: "both",
    linkUp: demo !== "noDevice",
  };
}
