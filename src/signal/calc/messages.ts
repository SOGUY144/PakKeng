import type { AirflowResult } from "./airflow";
import type { BaselineProblem } from "./baseline";
import type { DailyCheckDetail } from "./dailyCheck";
import type { UtteranceFlag } from "./utterance";

/**
 * Thai text for the results of src/signal/calc. Modules return only keys; screens look the text up here.
 *
 * CHILD_TEXT is read to / shown to the child: gentle, short, never "ผิด", never asks to shout.
 * ADULT_TEXT explains a reason code to the parent or clinician (adult corner, dashboard).
 */

export const CHILD_TEXT = {
  // noise baseline (a 2–3 s quiet window before play)
  "baseline.connection": "เครื่องส่งข้อมูลมาไม่ครบ ขอผู้ใหญ่ช่วยดูเครื่องหน่อยนะ",
  "baseline.tooShort": "ขอเงียบอีกแป๊บนึงนะ",
  "baseline.channel": "เครื่องยังได้ยินเสียงไม่ครบสองข้าง ขอผู้ใหญ่ช่วยดูเครื่องหน่อยนะ",
  "baseline.spoke": "มีเสียงพูดแทรกนิดนึง เงียบด้วยกันอีกรอบนะ",
  "baseline.roomTooLoud": "ห้องเสียงดังไปนิด ลองหาที่เงียบกว่านี้นะ",
  // daily check prompts
  "daily.prompt.settle": "นั่งเงียบ ๆ ด้วยกันแป๊บนึงนะ",
  "daily.prompt.hum": "ปิดปากแล้วฮัม \"มมม\" ยาว ๆ",
  "daily.prompt.papa": "พูด \"ปาปา\" ด้วยเสียงปกติ",
  // daily check outcomes
  "daily.ok": "เครื่องพร้อมแล้ว ไปเล่นกันเลย",
  "daily.refit": "ลองใส่เครื่องใหม่อีกทีนะ",
  "daily.congested": "วันนี้คัดจมูกไหม วันนี้ไปเล่นเกมสนุก ๆ กันก่อนนะ",
  "daily.tooQuiet": "ลองฮัมกับพูดด้วยเสียงปกติอีกครั้งนะ",
  "daily.noDevice": "ยังไม่เจอเครื่องเลย ขอผู้ใหญ่ช่วยดูหน่อยนะ",
  "daily.waiting": "รอเครื่องแป๊บนึงนะ เดี๋ยวมาต่อด้วยกัน",
  "daily.listen": "วันนี้มาเล่นเกมฟังกันนะ ฟังแล้วแตะรูปที่ได้ยิน",
  "daily.noisyRoom": "ห้องเสียงดังไปนิด ลองหาที่เงียบกว่านี้นะ",
} as const;

export type ChildMessageKey = keyof typeof CHILD_TEXT;

/** Adult-facing text for every reason code a module returns, grouped per module (Record<Union, string> = complete). */
export const ADULT_TEXT: {
  baseline: Record<BaselineProblem, string>;
  daily: Record<DailyCheckDetail, string>;
  utterance: Record<UtteranceFlag, string>;
  airflow: Record<NonNullable<AirflowResult["reason"]>, string>;
} = {
  baseline: {
    "too-few-samples": "ข้อมูลจากเครื่องมาไม่ถึง 20 ครั้งต่อวินาที หรือขาดช่วงเกิน 0.3 วินาที — ตรวจการเชื่อมต่อ",
    "too-short": "ช่วงเงียบสั้นกว่า 2 วินาที",
    "nasal-dead": "ไมค์บน (ช่องจมูก) ไม่มีสัญญาณระหว่างช่วงเงียบ — ตรวจสาย I2S / ขา L/R",
    "oral-dead": "ไมค์ล่าง (ช่องปาก) ไม่มีสัญญาณระหว่างช่วงเงียบ — ตรวจสาย I2S / ขา L/R",
    "spoke-during-window": "มีเสียงพูดหรือเสียงดังไม่สม่ำเสมอแทรกในช่วงเงียบ — เก็บค่าฐานใหม่",
    "room-too-loud": "เสียงรบกวนในห้องดังเกินค่าตั้งต้น — ค่า nasalance จะถูกดึงเข้าหา 50%",
  },
  daily: {
    "separation-small": "ค่า มมม กับ ปาปา แยกกันน้อยกว่าเกณฑ์ — อาจใส่เครื่องไม่แนบหรือแผ่นกั้นขยับ",
    inverted: "ค่า ปาปา สูงกว่า มมม — อาจสลับช่องไมค์ หรือใส่เครื่องกลับด้าน",
    "channel-dead": "ไมค์ช่องใดช่องหนึ่งไม่มีสัญญาณ — ตรวจสาย I2S / ขา L/R ก่อนให้น้องลองใหม่",
    clipped: "สัญญาณล้นบ่อยเกิน 20% ของช่วงพูด — ไมค์อาจชิดปากเกินไป",
    "hum-low": "ค่า มมม ต่ำกว่าเกณฑ์ ขณะที่ ปาปา ต่ำกว่า มมม ตามปกติ — อาจคัดจมูก",
    "hum-quiet": "เสียงฮัมเบาหรือสั้นเกินไปจนวัดไม่ได้",
    "papa-quiet": "เสียง ปาปา เบาหรือสั้นเกินไปจนวัดไม่ได้",
    spoke: "มีเสียงพูดแทรกในช่วงเงียบซ้ำหลายรอบ",
    "room-too-loud": "เสียงรบกวนในห้องดังเกินค่าตั้งต้นตอนนั่งเงียบ",
    "no-data": "ไม่มีข้อมูลจากเครื่อง หรือข้อมูลขาดช่วงเกิน 1 วินาที",
  },
  utterance: {
    "no-speech": "ไม่พบช่วงพูดที่ดังกว่าเสียงรบกวนในห้องพอ",
    "too-short": "ช่วงพูดที่ใช้คำนวณได้สั้นกว่า 150 ms",
    clipped: "สัญญาณล้นเกิน 20% ของช่วงพูด — ครั้งนี้ใช้ค่าไม่ได้",
    "no-value": "มีช่วงพูด แต่ไม่มีระดับเสียงสองช่องหรือ nasalPercent ให้คำนวณ",
    "nasal-weak": "ช่องจมูกแทบไม่ขึ้นเหนือเสียงรบกวน — ค่า nasalance ที่ได้เป็นค่าสูงสุดที่เป็นไปได้ (ถูกจำกัดด้วยเสียงรบกวนห้อง)",
    "oral-weak": "ช่องปากแทบไม่ขึ้นเหนือเสียงรบกวน — ปกติเมื่อฮัม มมม แต่ไม่ควรเกิดกับคำที่ไม่มีเสียงจมูก (ตรวจตำแหน่งไมค์ล่าง)",
    "low-coverage": "ใช้คำนวณได้ไม่ถึง 30% ของช่วงพูด (เสียงเบาลงหรือข้อมูลขาดช่วง)",
    "no-level-check": "อุปกรณ์ไม่ส่งระดับเสียง จึงตรวจเกณฑ์ความดังไม่ได้ ใช้การตรวจเสียงพูดของเฟิร์มแวร์อย่างเดียว",
    "no-baseline": "ไม่มีค่าฐานเสียงรบกวน จึงใช้เกณฑ์ความดังขั้นต่ำอย่างเดียว",
  },
  airflow: {
    "no-sensor": "ไม่มีข้อมูลลมจมูก (ยังไม่ได้ต่อเซนเซอร์ลม)",
    "no-speech": "ไม่พบช่วงพูด จึงไม่มีช่วงพยัญชนะให้ดูค่าลม",
    "no-rest": "ไม่มีค่าลมขณะพักให้เทียบ",
    "plan-mismatch": "จำนวนพยางค์ที่พบไม่ตรงกับคำ จึงไม่ตัดสินค่าลมครั้งนี้",
    "no-pressure-windows": "ไม่มีช่วงพยัญชนะแรงดันสูงที่ใช้ดูค่าลมได้",
  },
};
