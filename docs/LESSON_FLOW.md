# LESSON_FLOW — ลำดับการเล่นรายคำ และการเช็กว่าน้องพูดคำเหมือนตัวอย่าง (brief 4.4 + 4.5)

สถานะ: **ตรรกะล้วน (pure TypeScript) มีเทสต์ ยังไม่มีหน้าจอ ยังไม่ต่อกับเกมไหน** ทดสอบด้วยข้อมูลจำลองเท่านั้น ไม่มีข้อมูลหรือเสียงของเด็กจริง
ต้นแบบเพื่อการวิจัย ไม่ใช่เพื่อการวินิจฉัยหรือรักษา ค่าที่วัดได้ยังไม่เคยเทียบกับ Nasometer

ไม่มีการถอดเสียงอัตโนมัติ (ASR) ที่ไหนเลย: ความ "เหมือนตัวอย่าง" มาจากผู้ปกครองกดปุ่มเท่านั้น

## ไฟล์ (`src/lesson/flow/`)
| ไฟล์ | ทำอะไร | เทสต์ |
|---|---|---|
| `types.ts` | ชนิดข้อมูลที่ใช้ร่วม + interface ที่รับจากงานอื่น (`UtteranceValues`, `LessonItemRef`, `AttemptSink`, `AlertSink`) | — |
| `wordFlow.ts` | state machine รายคำ (reducer บริสุทธิ์ `stepWordFlow`) + ตัวขับ `createWordFlow` ที่ส่ง record/alert ไปที่เก็บ | `wordFlow.test.ts` |
| `judge.ts` | ตัดสินหนึ่งครั้ง: ค่า (เกณฑ์รายคำ) + คำ (ปุ่มผู้ปกครอง) → ผ่าน / values-only / ยังไม่ผ่าน + เหตุผล | `judge.test.ts` |
| `targets.ts` | เทียบคำแบบไม่นับ ล/ร ควบกล้ำ (ปลา = ปา) | `targets.test.ts` |
| `levelGate.ts` | reducer สถานะด่าน: locked → clinicOnly → awaitingReview → approvedHome (+ revoke, lock) | `levelGate.test.ts` |
| `voices.ts` | ทะเบียนเสียงตัวอย่าง: เสียงน้องที่หมออัด > เสียงคนที่หมออนุมัติ > เสียง AI (มีคำเตือน) | `voices.test.ts` |
| `weeklyClips.ts` | คัดคลิปให้หมอฟังไม่เกิน 5 คลิปต่อสัปดาห์ | `weeklyClips.test.ts` |
| `copy.ts` | ข้อความที่ส่งให้ UI (คำใบ้ ปุ่มผู้ปกครอง คำเตือนเสียง AI) | `copy.test.ts` |
| `random.ts` | ตัวสุ่มแบบกำหนด seed (mulberry32) | ผ่าน `weeklyClips.test.ts` |
| `index.ts` | รวม export | `integration.test.ts` (ต่อทุกชิ้นตั้งแต่อนุมัติด่านจนคัดคลิป) |

ทุกอย่าง deterministic: เวลาเข้ามาทาง argument (`at`) หรือนาฬิกาที่ฉีดเข้ามา (`now()`), การสุ่มใช้ seed

## 1. ลำดับการเล่นของแต่ละคำ (4.4)

```mermaid
stateDiagram-v2
  state judge <<choice>>
  [*] --> modelDemo
  modelDemo --> childTurn: demoDone
  childTurn --> awaitRating: attempt
  childTurn --> judge: attempt (โหมดไม่มีผู้ปกครอง)
  childTurn --> modelReplay: silence (ไม่นับเป็นครั้งที่พูด)
  childTurn --> hint: สัญญาณใช้ไม่ได้ (เบา ล้น หลุด) ไม่นับ ไม่ถามผู้ปกครอง
  awaitRating --> judge: rate หรือ noRating
  awaitRating --> awaitRating: attempt ใหม่ (ครั้งก่อนบันทึกแบบไม่มีคะแนนคำ)
  judge --> celebrate: ผ่าน
  judge --> valuesOnlyAck: ค่าอยู่ในเกณฑ์ แต่ไม่มีคนกดประเมิน
  judge --> hint: ยังไม่ผ่าน
  judge --> stepBack: ยังไม่ผ่านครั้งที่ 3 ติดกัน และมีคำที่ง่ายกว่า
  hint --> modelReplay: hintDone
  modelReplay --> childTurn: replayDone
  stepBack --> modelDemo: stepBackDone (เริ่มคำที่ง่ายกว่า)
  celebrate --> done: celebrateDone
  valuesOnlyAck --> done: ackDone
  done --> [*]
```
ทุกสถานะยกเว้น `done` รับ `skip` ได้เสมอ (ไปที่ `done` ผล `skipped`) ไม่ได้วาดลูกศรไว้เพื่อให้อ่านง่าย

| สถานะ | ความหมาย | ออกได้ด้วย |
|---|---|---|
| `modelDemo` | ตัวละครพูดคำให้ดูหนึ่งรอบ พร้อมภาพลมออกทางที่ถูก (`state.item.resonance`: oral = ปากอย่างเดียว, nasal = ปาก+จมูก) ไมค์ไม่ฟัง | `demoDone`, `skip` |
| `childTurn` | ถึงตาน้อง ภาพขยับตามค่าจริง (ค่าสดไม่ผ่าน reducer นี้ UI กับ #2 จัดการ) | `attempt`, `silence`, `skip` |
| `awaitRating` | ผู้ปกครองกด "เหมือนตัวอย่าง / ไม่เหมือนตัวอย่าง" หรือ "ไม่ได้ฟัง ข้ามไป" | `rate`, `noRating`, `attempt`, `skip` |
| `celebrate` | ฉลองสั้นๆ | `celebrateDone`, `skip` |
| `valuesOnlyAck` | ขอบคุณที่พูด ไม่ฉลอง (ยังไม่นับว่าผ่าน) | `ackDone`, `skip` |
| `hint` | บอกด้วยภาพว่าพลาดตรงไหน (`state.hint.primary` + `reasons` ทั้งหมด) | `hintDone`, `skip` |
| `modelReplay` | ตัวละครพูดให้ฟังอีกรอบ แล้วให้ลองใหม่ | `replayDone`, `skip` |
| `stepBack` | "ลองคำนี้ก่อนนะ" แล้วไปคำที่ง่ายกว่า (`state.stepBackTo`) | `stepBackDone`, `skip` |
| `done` | จบคำนี้ (`outcome`: passed / valuesOnly / skipped) ตัวจัดบทเรียนเลือกคำถัดไป | — |

ตาราง `ACCEPTED_EVENTS` ใน `wordFlow.ts` คือตารางนี้ในโค้ด เหตุการณ์ที่ไม่ตรงกับสถานะจะถูกเมิน (state เดิม ไม่มีผลข้างเคียง) เช่น น้องพูดระหว่างตัวละครกำลังพูด

## 2. กติกาการตัดสิน (4.4 ข้อ 3, 4.5)

**ผ่าน = ต้องได้ทั้งสองอย่าง** (`judgeAttempt`)
1. คำเหมือนตัวอย่าง: ผู้ปกครองกดปุ่ม "เหมือนตัวอย่าง" (หรือกด "ไม่เหมือนตัวอย่าง" แต่เลือกว่าน้องพูดรูปที่ไม่มี ล/ร เช่น "ปา" แทน "ปลา" ดูข้อ ล/ร ด้านล่าง) **ต้องมีการกดปุ่มเสมอ**
2. ค่าอยู่ในเกณฑ์ที่หมอตั้งของคำนั้น (`WordThreshold`)

ก่อนทั้งสองข้อ สัญญาณต้องใช้ได้: ดังพอ (`loudEnough`), ไม่ล้น (`clipped`), มีค่า nasalance ถ้าใช้ไม่ได้ ผลคือ `unusable`: บันทึกไว้ ให้คำใบ้ (`tooQuiet` / `tooLoud` / `noSignal`) แล้วพูดใหม่ **ไม่ถามผู้ปกครอง ไม่นับเป็นไม่ผ่าน** ตาม DECISIONS.md (เสียงเบา ล้น หลุด ไม่นับเป็นครั้งที่ลอง) และตาม brief 4.3 (ต้องดังถึงขั้นต่ำก่อนจึงนับเป็นการพูด)

**ถ้าไม่มีคนกดประเมิน** (ผู้ปกครองกด "ไม่ได้ฟัง ข้ามไป", หมดเวลา, หรือตั้งโหมด `parentRating: "absent"`)
- ค่าอยู่ในเกณฑ์ → ผล `valuesOnly`: บันทึก `rating: null`, `pass.word: null`, `pass.full: false`, `pass.valuesOnly: true` ไม่มีการฉลอง จบคำนี้ (ไม่ให้น้องต้องพูดซ้ำเพราะผู้ใหญ่ไม่ได้กด) **ไม่มีทางเป็นผ่านเต็ม** และไม่นับ/ไม่ล้างตัวนับ "ไม่ผ่านติดกัน"
- ค่าไม่อยู่ในเกณฑ์ → `notYet` ตามค่า (ค่าอย่างเดียวก็รู้แล้วว่าไม่ผ่าน) นับเป็นไม่ผ่านหนึ่งครั้ง
- เลือก "น้องพูดว่า…" โดยไม่กดปุ่ม ไม่นับเป็นการประเมิน (ยังเป็น values-only)
- เทสต์: `judge.test.ts` "no rating + good values = values-only, never a full pass (even with a heardAs)", `wordFlow.test.ts` กลุ่ม "no parent rating = values-only, never a full pass"

**เกณฑ์รายคำ** `{ maxNasalance, minNasalance?, maxAirflow? }` ขอบรวมค่าเท่ากับ (≤ max, ≥ min)
- คำปาก: ใช้ `maxNasalance` · คำที่มีเสียงนาสิก: ตั้ง `maxNasalance: 100` และ `minNasalance`
- เสียงเบาเกิน ล้น หรือไม่มีค่า nasalance → ไม่ตัดสินค่า nasalance/ลมเลย (พูดเบาลดลมออกจมูกได้ ห้ามให้ "พูดเบาแล้วผ่าน")
- ไม่มีเซนเซอร์ลม (`airflow` เป็น undefined) หรือหมอไม่ได้ตั้ง `maxAirflow` → ไม่เช็กลม (`pass.airflowChecked: false`) ไม่ทำให้น้องไม่ผ่านเพราะเครื่องไม่มีเซนเซอร์

**คำใบ้ (บอกว่าพลาดตรงไหน)** เรียงตาม `HINT_PRIORITY`: `tooQuiet` → `tooLoud` → `noSignal` → `parentNotLike` → `nasalAirLeak` → `nasalResonanceHigh` → `nasalResonanceLow` (สามตัวแรกคือสัญญาณใช้ไม่ได้ ซึ่ง brief ไม่ได้ระบุ เพิ่มเพื่อให้ตรงกับ DECISIONS.md)
UI แสดง `primary` ก่อน ส่วน `reasons` มีครบทุกข้อ เสียงขึ้นจมูกกับลมรั่วแยกกันเสมอ (4.3) ข้อความอยู่ใน `HINT_COPY` (ไม่มีคำว่า "ผิด" มีเทสต์กันไว้)

**ไม่ตัดสินว่าไม่ผ่านเพราะไม่มีเสียง ล/ร ควบกล้ำ** (`targets.ts`)
- `sameTarget("ปลา", "ปา")` เป็นจริง: เทียบด้วยคีย์ที่ตัด ล/ร ควบกล้ำออกทั้งสองฝั่ง (ปลา→ปา, ครู→คู, กล้วย→ก้วย, ประตู→ปะตู, ไกล→ไก, แปรง→แปง)
- ไม่ตัด: ล/ร ที่เป็นตัวสะกด (ผล, พร, ผลไม้), ตล (ตลาด), ทร (ทราย), ร ที่ไม่ออกเสียงอยู่แล้ว (จริง, สร้าง), รร, ร์ และไม่ตัด ว (ขวา ≠ ขา)
- ใช้กับปุ่มของผู้ปกครองสองทาง: (1) `clusterNote("ปลา")` = ข้อความข้างปุ่ม "ถ้าน้องพูด “ปา” แทน “ปลา” ก็นับว่าเหมือนตัวอย่าง" (2) ปุ่มเลือก "น้องพูดว่า…" จาก `parentHeardOptions("ปลา")` = ["ปลา", "ปา"]
- `heardAs` ใช้ปรับผลของปุ่มเท่านั้น ไม่ได้แทนปุ่ม: "ไม่เหมือนตัวอย่าง" + รูปที่ไม่มี ล/ร (ปา แทน ปลา) → เหมือนตัวอย่าง (ต่างกันแค่ ล/ร) · "ไม่เหมือนตัวอย่าง" + คำเต็ม หรือคำอื่น → ยังไม่เหมือน (ผู้ปกครองได้ยินอะไรผิดปกติ เช่น ใช้เสียงจากคอ) · "เหมือนตัวอย่าง" + คำอื่น (เช่น "อา" แทน "ปา") → ไม่เหมือน · ไม่กดปุ่ม → ไม่มีการประเมิน
- เป็น heuristic จากตัวสะกด มีพลาดแบบหลวมไป เช่น พลัง (/พะ-ลัง/) จะยอมรับ "พัง" คลังคำ (#7) แก้ได้ด้วย `LessonItemRef.clusterFreeForms` (มีค่า = ใช้รายการนี้แทน heuristic, `[]` = ไม่ยอมรับรูปอื่น)
- เทสต์: `targets.test.ts` ทั้งไฟล์, `judge.test.ts` "never fails ปลา said as ปา…" และ "heardAs only forgives a dropped cluster…", `wordFlow.test.ts` "never fails ปลา said as ปา…"

## 3. ไม่ผ่าน 3 ครั้งติด → ถอยไปคำที่ง่ายกว่า + แจ้งหมอ (4.4 ข้อ 5)
- นับ `notYet` ติดกันของคำเดียวกัน ผ่าน = ล้างเป็น 0 · `valuesOnly`, `unusable`, `silence`, ครั้งที่ปิดโดยไม่มีการประเมิน (skip หรือน้องพูดใหม่ก่อนผู้ปกครองกด) ไม่นับและไม่ล้าง
- ครบ `stepBackAfter` (ค่าตั้งต้น 3): ส่ง alert `{ kind: "stepBack", childId, itemId, toItemId, reason: "notPassedInARow", streak, at }` และติด `stepBack: true` ที่ record ครั้งนั้น แล้วไปสถานะ `stepBack` → คำจาก `easierItem(itemId)` เริ่มที่ `modelDemo` ใหม่ ตัวนับเป็น 0
- หน้า `#/lesson` บันทึก alert ผ่าน `toStepBack` → `raiseStepBack` (`data/alerts/`) และแดชบอร์ดแสดงจนกว่าหมอกด “ดูแล้ว” · จอบทเรียนบอกว่า “แจ้งหมอแล้ว” เฉพาะเมื่อบันทึกสำเร็จ
- ถ้าไม่มีคำที่ง่ายกว่า (null, ไม่รู้จัก หรือเป็นคำเดิม): ยังส่ง alert (`toItemId: null`) แล้วเล่นต่อแบบปกติ (hint → พูดให้ฟัง → ลองใหม่) ตัวนับเป็น 0 ถ้าไม่ผ่านอีก 3 ครั้งก็แจ้งอีก
- ทุก record มี `streakAfter` (ตัวนับหลังครั้งนั้น เป็น 0 หลังผ่าน หลังถอยด่าน และหลังแจ้งหมอกรณีไม่มีคำง่ายกว่า) จะนับต่อข้ามวันให้ใช้ `trailingNotPassed(records, itemId, source?)` = `streakAfter` ของ record ล่าสุดของคำนั้น แล้วส่งเป็น `initialStreak` ตอน `startWordFlow` กลับมาที่คำเดิมหลังถอยด่านจึงไม่ถอยทันทีที่พลาดครั้งแรก (จะนับข้ามวันหรือไม่ เป็นเรื่องที่หมอต้องตัดสิน)
- alert และ record มี `source` (`device` / `mock`) เพื่อแยกข้อมูลโหมดสาธิตออกจากข้อมูลเครื่องจริง ตาม DECISIONS.md

## 4. ไม่มีทางตัน (4.4 ข้อ 4)
- ทุกสถานะยกเว้น `done` มีทางไปต่ออย่างน้อยหนึ่งทาง + `skip` (เทสต์ "every phase but done accepts skip and at least one way forward" และ random walk 3,000 ก้าวด้วย seed)
- เสียงตัวอย่างเล่นไม่ได้ → UI ยังต้องส่ง `demoDone`/`replayDone` (ห้ามรอเสียงที่ไม่มีวันจบ เหมือน `playExample` ใน `src/lib/speech.ts` ที่มีตัวจับเวลากันค้าง)
- ที่เก็บข้อมูลพัง (throw หรือ promise reject) → `createWordFlow` แจ้ง `onSinkError` แล้วเล่นต่อ
- กด `skip` ตอนรอผู้ปกครองประเมิน → ครั้งที่พูดไปแล้วยังถูกบันทึก (`closedBy: "skip"`, ไม่มีคะแนนคำ) ไม่นับเป็นไม่ผ่าน
- น้องพูดอีกครั้งก่อนผู้ปกครองกด → ครั้งก่อนถูกบันทึก (`closedBy: "newAttempt"`) ไม่นับ แล้วรอประเมินครั้งใหม่ ไม่มีครั้งไหนหายไป

## 5. ด่านใหม่เปิดให้ซ้อมที่บ้านเมื่อหมอฟังแล้วอนุมัติ (4.5)

```mermaid
stateDiagram-v2
  [*] --> locked
  locked --> clinicOnly: openForClinic
  clinicOnly --> awaitingReview: submitForReview (คลิปแรกอย่างน้อย 3 คลิป)
  awaitingReview --> awaitingReview: markListened
  awaitingReview --> approvedHome: approveHome (ฟังครบทุกคลิปแล้ว)
  awaitingReview --> clinicOnly: requestMoreClinic
  approvedHome --> clinicOnly: revokeHome (ต้องใส่เหตุผล)
  clinicOnly --> locked: lock
  awaitingReview --> locked: lock
  approvedHome --> locked: lock
```
- `canPractiseAtHome` จริงเฉพาะ `approvedHome` · `canPractiseInClinic` จริงทุกสถานะยกเว้น `locked` · `homeLevelIds(gates, childId)` = ด่านที่ซ้อมที่บ้านได้
- อนุมัติไม่ได้จนกว่าจะ `markListened` ครบทุกคลิปที่ส่งมา (`notAllListened`) · คลิปที่ไม่ได้ส่งมาให้ฟัง mark ไม่ได้ (`unknownClip`)
- ทำผิดลำดับ → ได้ `rejected` เป็นรหัสเหตุผล state เดิม ไม่ throw · ทุกการเปลี่ยนเก็บใน `history` (ใคร เมื่อไร จากไหนไปไหน หมายเหตุ)
- ยังไม่มีระบบ login: `by` เป็นแค่การบันทึก ไม่ได้ยืนยันตัวตน หน้า dashboard ต้องจำกัดสิทธิ์เมื่อมีบัญชีผู้ใช้
- "คลิป" เป็น id ทึบ จะเป็นไฟล์เสียง หรือ id ของการพูดสดที่หมอฟังเองในคลินิกก็ได้ (ตอนนี้เครื่องยังไม่ส่งเสียง)

## 6. เสียงตัวอย่าง (4.5)
`createInMemoryVoiceRegistry(entries).choose(word, childId)` เลือกตามลำดับ:
1. `childClinic` — หมออัดเสียงที่ดีที่สุดของ **น้องคนนี้** ที่คลินิก (ใช้กับเด็กคนนั้นเท่านั้น)
2. `approvedHuman` — เสียงคนที่หมออนุมัติสำหรับคำนี้
3. `tts` — เสียงสังเคราะห์ของเครื่อง ติดคำเตือน `AI_VOICE_WARNING` = "เสียง AI อาจออกเสียงหรือวรรณยุกต์เพี้ยน" เสมอ

- เปลี่ยนได้ด้วยข้อมูลอย่างเดียว: เพิ่ม/ปลด (`active: false`) รายการ แล้ว `withEntries()` หรือโหลด JSON ผ่าน `parseVoiceEntries()` (รายการเสียหายถูกรายงาน ไม่ throw)
- รายการที่ไม่มี `approvedBy` ไม่ถูกใช้ · คำต้องตรงตัว (เสียงของ "ปา" ไม่ใช่ต้นแบบของ "ปลา")
- **เสียงผู้ใหญ่เท่านั้นตอนนี้**: รายการ `speaker: "child"` ถูกข้ามจนกว่าปาล์มเปิด `childVoicesAllowed` หลังได้ใบยินยอม ระหว่างนี้ผู้ใหญ่ในทีมอัดแทนในช่องของเด็กได้ (`speaker: "adult"`)
- record ทุกครั้งเก็บ `exampleKind` ไว้ หมอจะรู้ว่าน้องฟังเสียง AI หรือเสียงคน
- ไม่มีหน้าอัดเสียงในงานนี้ และยังไม่ได้แทนที่ `EXAMPLE_AUDIO` ใน `src/lib/speech.ts`

## 7. คัดคลิปให้หมอฟัง ไม่เกิน 5 คลิปต่อสัปดาห์ (4.5)
`pickWeeklyClips(records, { seed, childId, week, newlyOpened, includeMock })`
- ลำดับความสำคัญ: (1) ครั้งแรกๆ ของคำที่เพิ่งเปิดให้ซ้อมที่บ้าน (3 ครั้งแรกหลังเปิด) (2) ผู้ปกครองกด "ไม่เหมือนตัวอย่าง" (ไม่นับกรณีแค่ไม่มีเสียง ล/ร ที่ระบบยอมรับแล้ว) (3) ค่าใกล้เกณฑ์ (ห่างจากขอบไม่เกิน 5 จุด nasalance ไม่รวมครั้งที่สัญญาณใช้ไม่ได้) (4) ครั้งที่ทำให้ถอยด่าน (5) สุ่ม 1 คลิปไว้เทียบ (เลือกจากคลิปที่ไม่ติดเงื่อนไขไหนก่อน)
- 4 ช่องแรกเลือกวนตามลำดับ (แต่ละแบบได้คิวก่อนถ้ายังมีช่องเหลือ) และเลือกคำที่ยังไม่มีคลิปก่อน ช่องสุดท้ายคือคลิปสุ่ม รวมไม่เกิน 5 เสมอ (ขอมากกว่าก็ได้ 5 · ถ้าขอแค่ 1 จะไม่มีคลิปสุ่ม)
- "ครั้งแรกๆ" นับจาก record ทั้งหมดที่ส่งมา (ก่อนกรองสัปดาห์) ให้ส่ง record ของสัปดาห์ก่อนๆ มาด้วย ไม่อย่างนั้นคำที่เปิดมานานจะถูกนับว่า "ครั้งแรก" ซ้ำทุกสัปดาห์
- record จากโหมดสาธิต (`source: "mock"`) ไม่ถูกเลือก เว้นแต่ส่ง `includeMock: true`
- record ที่ไม่มีเสียงไม่ถูกเลือก ใช้คลิปถัดไปแทน และนับไว้ใน `flaggedWithoutAudio` (ตอนนี้เครื่องยังไม่ส่งเสียง จึงอาจได้ 0 คลิป)
- seed เดียวกัน + record ชุดเดียวกัน (ลำดับใดก็ได้) → ได้ผลเดิม · ป้ายภาษาไทยสำหรับ dashboard อยู่ใน `CLIP_REASON_LABEL`

## 8. Attempt record (ส่งผ่าน `AttemptSink`)
บันทึก **ทุกครั้ง** ที่ได้การพูดมา: ผ่าน, values-only, ยังไม่ผ่าน, สัญญาณใช้ไม่ได้, และครั้งที่ปิดโดยไม่มีการประเมิน ช่องข้อมูลดู `AttemptRecord` ใน `types.ts`:
`id` (คงที่: childId|itemId|เวลาเริ่ม|ครั้งที่) · `childId` · `deviceId` · `source` (device/mock) · `itemId` · `word` · `attemptNo` · `seq {first,last}` หรือ null · `nasalance` · `levels {oralDb, nasalDb}` · `loudEnough` · `airflow` (**ไม่มี key นี้เลย** เมื่อไม่มีเซนเซอร์) · `threshold` (สำเนา ณ ตอนตัดสิน) · `rating` (like/notLike/null) · `heardAs` · `pass {values, word, full, valuesOnly, clusterDropped, airflowChecked}` · `outcome` (pass / valuesOnly / notYet / unusable) · `reasons` · `cueShown {liveVisual, hint}` · `stepBack` · `streakAfter` · `closedBy` (judged / skip / newAttempt) · `exampleKind` · `startedAt` · `endedAt` · `ratedAt` · `audioRef` (null ได้)
ไม่มีเสียงดิบใน record มีแค่ `audioRef` ชี้ไปที่ไฟล์ส่วนตัว

## 9. ค่าตั้งต้นของต้นแบบ (ยังไม่ใช่ค่าที่หมอยืนยัน)
| ค่า | ค่าตั้งต้น | อยู่ที่ |
|---|---|---|
| ไม่ผ่านกี่ครั้งติดถึงถอยด่าน | 3 (ตาม brief) | `DEFAULT_FLOW_CONFIG.stepBackAfter` |
| รอผู้ปกครองประเมินทุกครั้ง | `"ask"` | `DEFAULT_FLOW_CONFIG.parentRating` |
| ลำดับคำใบ้ | สัญญาณใช้ไม่ได้ → ไม่เหมือนตัวอย่าง → ลมรั่ว → เสียงขึ้นจมูก | `HINT_PRIORITY` |
| values-only, unusable, ครั้งที่ปิดโดยไม่ประเมิน ไม่นับและไม่ล้างตัวนับไม่ผ่าน | — | `wordFlow.ts` |
| สัญญาณใช้ไม่ได้ ไม่ถามผู้ปกครอง | — | `wordFlow.ts` |
| คลิปรายสัปดาห์ไม่รวมข้อมูลโหมดสาธิต | `includeMock: false` | `weeklyClips.ts` |
| เจอถอยด่านแล้วข้ามคำใบ้ ไปหน้า "ลองคำนี้ก่อนนะ" เลย | — | `wordFlow.ts` |
| คลิปแรกขั้นต่ำก่อนขออนุมัติด่าน | 3 | `DEFAULT_GATE_RULES.minReviewClips` |
| "ครั้งแรกๆ" ของคำที่เพิ่งเปิด | 3 ครั้งแรก | `firstAttemptsPerItem` |
| "ใกล้เกณฑ์" | ±5 จุด nasalance | `nearMargin` |
| ลำดับความสำคัญของคลิป | ตามข้อ 7 | `CLIP_PRIORITY` |
| ข้อความทั้งหมดที่ส่งให้ UI | ร่างของต้นแบบ | `copy.ts` |
| กลุ่มพยัญชนะควบที่ตัด ล/ร ได้ | ร: ก ข ค ต ป พ บ ด ฟ · ล: ก ข ค ป พ ผ บ ฟ | `targets.ts` |

## 10. เรื่องที่หมอ (และปาล์ม) ต้องตัดสินใจ
1. ค่าเกณฑ์รายคำของเด็กแต่ละคน (เทียบกับเสียงที่ดีที่สุดของน้องที่คลินิก) และหน่วย/เกณฑ์ของค่าลมจมูก (รอ #2 กับเซนเซอร์)
2. ไม่ผ่านกี่ครั้งติดถึงถอยด่าน และนับข้ามวันหรือไม่ (`initialStreak`)
3. values-only ควรนับต่อเนื่องอย่างไร: ตอนนี้ไม่นับทั้งผ่านและไม่ผ่าน · และควรให้น้องเล่นต่อโดยไม่มีผู้ปกครองได้ไหม (`parentRating: "absent"`)
4. ลำดับคำใบ้เมื่อพลาดหลายอย่างพร้อมกัน · และถ้าน้องพูดเบาเกินซ้ำๆ (อาจเป็นการเลี่ยงลมออกจมูก) ควรแจ้งหมอไหม ตอนนี้ไม่นับและไม่แจ้ง มีแค่ record `unusable` ให้หมอดู
5. ต้องฟังกี่คลิปแรกก่อนอนุมัติด่าน และ "ฟังสดในคลินิก" นับแทนคลิปได้ไหม (ตอนนี้เครื่องยังไม่ส่งเสียง)
6. ถอดการอนุมัติด่านอัตโนมัติไหมเมื่อน้องถูกถอยด่านบ่อย (ตอนนี้ไม่ทำเอง หมอต้อง `revokeHome`)
7. ลำดับความสำคัญของคลิปรายสัปดาห์ และระยะ "ใกล้เกณฑ์"
8. คำที่ heuristic ล/ร ตัดสินพลาด (เช่น พลัง กรุณา) ให้คลังคำใส่ `clusterFreeForms` ให้ถูก
9. ปาล์ม: เมื่อไรเปิด `childVoicesAllowed` (ต้องมีใบยินยอมผู้ปกครองก่อน) และจะเก็บไฟล์เสียงแบบ private ที่ไหน

## 11. วิธีต่อกับงานของคนอื่น
- **#2 คณิตสัญญาณ** ส่ง `UtteranceValues` หนึ่งก้อนต่อการพูดหนึ่งครั้ง: `nasalance` (เฉลี่ยเฉพาะช่วงที่พูดจริง หรือ null), `levels`, `loudEnough` (ผลของ loudness gate), `clipped` (สัญญาณล้น ไม่ส่ง = ไม่ล้น), `airflow` (**ปล่อยเป็น undefined เมื่อไม่มีเซนเซอร์** ห้ามใส่ 0) แล้ว UI ห่อเป็น `CapturedAttempt` พร้อม `seq`, `startedAt/endedAt` (epoch ms), `audioRef`, `liveVisual`
- **#5 ตัวละคร 3D** อ่าน `state.phase` แล้วแสดง: `modelDemo`/`modelReplay` = ตัวละครพูด + ลมตาม `state.item.resonance`, `childTurn` = ภาพตามค่าสด, `hint` = ชี้ส่วนที่ `state.hint.primary` บอก, `celebrate` = ฉลองสั้นๆ, `stepBack` = ข้อความ `STEP_BACK_COPY` เมื่อเสียงหรือ animation จบให้ส่งเหตุการณ์ `*Done` กลับมาเสมอ (รวมกรณีเล่นเสียงไม่สำเร็จ) และแสดง `state.example.aiWarning` ให้ผู้ใหญ่เห็นเมื่อไม่ใช่ null
- **#7 คลังคำ/บทเรียน** ให้ adapter `item(id) → LessonItemRef` (word, resonance, threshold ของเด็กคนนี้, `clusterFreeForms` ถ้าต้องการ) และ `easierItem(id) → id | null` ตัวจัดบทเรียนเลือกคำถัดไปเมื่อ `phase === "done"` และใช้ `homeLevelIds()` กรองคำที่ซ้อมที่บ้านได้
- **#8 ที่เก็บข้อมูล** ทำ `AttemptSink.write(record)` และ `AlertSink.alert(alert)` (async ได้ flow ไม่รอ) เก็บ `LevelGate` ทั้งก้อนต่อ (childId, levelId) ใช้ `trailingNotPassed(records, itemId, source)` ถ้าจะนับต่อข้ามวัน และส่ง record ของเด็ก (รวมสัปดาห์ก่อนๆ) ให้ `pickWeeklyClips()` (`AttemptRecord` ใช้เป็น `ClipSource` ได้ตรงๆ) · แยกข้อมูลตาม `source` อย่าให้ alert จากโหมดสาธิตปนกับของจริงใน dashboard

## 12. ข้อจำกัดที่รู้อยู่ / ยังไม่ได้ทำ
- ไม่มี UI ใดๆ (ปุ่มผู้ปกครอง หน้าอนุมัติด่าน หน้าอัดเสียง หน้าฟังคลิป) และยังไม่ได้ต่อกับเกมเดิม เกมเดิมยังให้ผ่านด้วย "เสียงที่ดังพอ" เหมือนเดิมจนกว่าจะต่อ flow นี้
- heuristic ล/ร อ่านจากตัวสะกด ไม่ได้ฟังเสียง อาจหลวมไปในบางคำ (ดูข้อ 2)
- ตัวจับเวลา (รอผู้ปกครองกี่วินาที, เงียบกี่วินาทีถึงนับว่า `silence`) เป็นงานของ UI ไม่อยู่ใน reducer
- ยังไม่มีการลดภาพช่วยตามตาราง (4.7) flow แค่บันทึกว่า `liveVisual` เปิดอยู่หรือไม่
