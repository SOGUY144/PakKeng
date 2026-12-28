import { DEFAULT_CALL_WORDS } from "./callWords";
import type { Plan } from "./schema";

// apart from plan.ts so the word bank can read them: plan.ts itself reads the word bank (through lessonPlan.ts)

/** ค่าเริ่มต้นของเดโม (ไม่ใช่เกณฑ์มาตรฐานสำหรับเด็กทุกคน) — แก้ได้ที่แดชบอร์ด */
export const DEFAULT_PLAN: Omit<Plan, "updatedAt"> = {
  words: ["ปา", "ตา", "กา"],
  nasalWords: ["มา"],
  oralThreshold: 70,
  gateThreshold: 40,
  dailyMinutes: 10,
  balloonHoldSec: 3,
  level: 3,
  games: { runner: true, balloon: true, frog: true, kick: true, tower: true, train: true, plane: true, bakery: true },
  gateEnabled: true,
  callWords: [...DEFAULT_CALL_WORDS],
};

export const PLAN_LIMITS = {
  oralThreshold: { min: 50, max: 95 },
  gateThreshold: { min: 20, max: 80 },
  dailyMinutes: { min: 1, max: 60 },
  balloonHoldSec: { min: 1, max: 10 },
  words: { min: 1, max: 8, maxLength: 12 },
} as const;
