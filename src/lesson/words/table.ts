/**
 * The review table in docs/WORDS.md, generated from the bank so the document can never drift from the code
 * (a test compares them). Columns are in Thai for the therapist.
 */
import { thresholdFor } from "./thresholds";
import { WORD_BANK, type WordItem } from "./wordBank";

const RUNG_TH = { 1: "1 เสียงเดี่ยว", 2: "2 พยางค์", 3: "3 คำ", 4: "4 ประโยค" } as const;
const VOWEL_TH = { open: "เปิด", mid: "กลาง", close: "ปิด (อี อู)", none: "ไม่มีสระ" } as const;

function nasalWhere(w: WordItem): string {
  if (!w.nasal) return "ไม่มี";
  const parts: string[] = [];
  if (w.nasalInitial) parts.push("ต้น");
  if (w.nasalVowel) parts.push("สระอำ");
  if (w.nasalFinal) parts.push("สะกด");
  if (w.dialectNasal) parts.push("ญ (ภาษาถิ่น)");
  return `**มี: ${parts.join(", ")}**`;
}

function criterionText(w: WordItem): string {
  const t = thresholdFor(w);
  if (t.criterion === "nasal-airflow") return "ลมจมูก (ยังไม่มีค่าในเว็บ — ผู้ใหญ่ฟัง)";
  if (t.criterion === "therapist-only") return "หมอตั้งเอง";
  return `ออกปาก ≥ ${t.oralAtLeast}%`;
}

export function wordBankTableMarkdown(bank: readonly WordItem[] = WORD_BANK): string {
  const head = [
    "| id | ขั้น | เป้า | คำ | คำอ่าน | ภาพ | เสียงนาสิก | พยางค์แรงดันสูง | สระ | ปรับเกณฑ์ (จุด) | เกณฑ์เริ่มต้น |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  const rows = bank.map((w) =>
    [
      "",
      `\`${w.id}\``,
      RUNG_TH[w.rung],
      w.target,
      w.text,
      w.split,
      w.pic,
      nasalWhere(w),
      String(w.pressureLoad),
      VOWEL_TH[w.vowelClass],
      w.thresholdOffset === 0 ? "0" : `+${w.thresholdOffset}`,
      criterionText(w),
      "",
    ].join(" | ").trim(),
  );
  return [...head, ...rows].join("\n");
}
