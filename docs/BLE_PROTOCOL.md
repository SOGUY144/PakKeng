# BLE_PROTOCOL — ข้อมูลจาก ESP32 ถึงแอปผ่าน Bluetooth Low Energy (v1)

สถานะ: **ข้อกำหนดต้นแบบ ยังไม่เคยลองกับบอร์ดจริง**
ฝั่งแอปพร้อมแล้ว: ตัวถอด/สร้างแพ็กเก็ต `src/signal/ble/packet.ts`, ตัวเชื่อมต่อ `src/signal/ble/BleSignalSource.ts`,
การจับคู่ QR `src/signal/ble/pairing.ts` (ทุกไฟล์มีเทสต์ เทสต์ตรึงเลย์เอาต์ไบต์ไว้ ถ้าแก้เอกสารนี้ต้องแก้เทสต์ด้วย)
ยังไม่มี: หน้าจอจับคู่/สแกน QR ในแอป และเฟิร์มแวร์ฝั่ง BLE (เป็นงานของเพื่อนฝั่งฮาร์ดแวร์ — ดูรายการท้ายไฟล์)

ทำไมเปลี่ยนจาก WebSocket: เว็บจริงเป็น https จึงต่อ `ws://` ไม่ได้ (mixed content), iPhone ไม่มี Web Bluetooth,
บางบ้านไม่มี Wi-Fi และ ESP32 ใช้ Wi-Fi ได้แค่ 2.4 GHz → ปาล์มเลือก **BLE + ห่อเว็บเป็นแอปด้วย Capacitor + จับคู่ครั้งเดียวด้วย QR**
(วิธีสร้างแอป: [`APP_BUILD.md`](APP_BUILD.md)) · รูปแบบ WebSocket เดิมยังอยู่ที่ [`DEVICE_PROTOCOL.md`](DEVICE_PROTOCOL.md)

```
ESP32 ──BLE notify 40 ครั้ง/วินาที (20 ไบต์)──► แอป (Capacitor: Android / iOS · หรือ Chrome ผ่าน Web Bluetooth)
   ▲  ◄──read: ข้อมูลเครื่อง 16 ไบต์ ─────────────┘   └─► BleSignalSource ─► เกมเดิม (อ่านผ่าน SignalSource เหมือนเดิม)
   └──── write: คำสั่ง (เรียนรู้เสียงรบกวนใหม่, เริ่ม/หยุดส่ง, ตั้งอัตรา)
```

## 1. Service และ characteristic

| ชื่อ | UUID (128 บิต) | คุณสมบัติ | ขนาด |
|---|---|---|---|
| PakKeng service | `0c9d1000-7fe5-4802-b78c-f2e920a53bf8` | primary service | — |
| data | `0c9d1001-7fe5-4802-b78c-f2e920a53bf8` | **notify** (มี CCCD 0x2902) | 20 ไบต์ต่อครั้ง |
| info | `0c9d1002-7fe5-4802-b78c-f2e920a53bf8` | **read** | 16 ไบต์ |
| command | `0c9d1003-7fe5-4802-b78c-f2e920a53bf8` | **write** (with response) | 1–3 ไบต์ |

- UUID ทั้งหมดเป็นตัวพิมพ์เล็ก (ปลั๊กอิน BLE ของแอปรับเฉพาะแบบนี้) ห้ามใช้ UUID 16 บิตของ SIG
- ตัวเลขทุกช่อง **little-endian** (ไบต์ต่ำมาก่อน — ESP32 เก็บแบบนี้อยู่แล้ว)
- รับการเชื่อมต่อทีละ 1 เครื่องเท่านั้น ไม่ต้องทำ bonding/PIN (ดูหัวข้อ 9)

## 2. การโฆษณา (advertising) และชื่อเครื่อง

- **ชื่อที่โฆษณา = device ID** รูปแบบ `PK-XXXXXX` โดย `XXXXXX` = 3 ไบต์สุดท้ายของ MAC Bluetooth เป็นเลขฐาน 16 ตัวพิมพ์ใหญ่
  เช่น MAC `24:6F:28:1A:2B:3C` → `PK-1A2B3C` (ชื่อเดียวกันนี้พิมพ์บนสติกเกอร์ QR และอยู่ใน info characteristic)
- แพ็กเก็ตโฆษณามีที่ 31 ไบต์: flags (3) + **service UUID 128 บิต** (18) = 21 ไบต์ ส่วนชื่อ (2 + 9 = 11 ไบต์) ใส่ไม่พอ
  → **ใส่ service UUID ในแพ็กเก็ตโฆษณา และใส่ชื่อเต็ม (Complete Local Name) ใน scan response**
- โฆษณาแบบ connectable ทุก **100 ms** (ให้แอปหาเจอเร็วตอนต่อใหม่)
- แอปหาเครื่องโดย: สแกนกรองด้วย service UUID → ต้องได้ชื่อ **ตรงทุกตัวอักษร** กับ ID จาก QR → เชื่อมต่อ → อ่าน info
  แล้ว **ID ในเครื่องต้องตรงกับ ID จาก QR** ไม่งั้นแอปตัดการเชื่อมต่อทันทีและไม่ลองซ้ำ (กันต่อผิดเครื่องของบ้านข้าง ๆ)

## 3. แพ็กเก็ตข้อมูล (data, notify) — v1 ยาว 20 ไบต์พอดี

หนึ่งแพ็กเก็ต = หนึ่งหน้าต่างเวลา (40 Hz → หน้าต่าง 25 ms) ส่งหลังคำนวณแต่ละหน้าต่างเสร็จ

| ไบต์ | ชนิด | ช่อง | ความหมาย / การเข้ารหัส |
|---|---|---|---|
| 0 | u8 | version | `1` (แอปทิ้งแพ็กเก็ตเวอร์ชันอื่นทั้งหมด) |
| 1 | u8 | flags | ดูตารางถัดไป |
| 2–5 | u32 | seq | +1 ทุกหน้าต่างตั้งแต่บูต (เริ่ม 0) วนกลับเป็น 0 หลัง `0xFFFFFFFF` · **ห้ามรีเซ็ตตอนต่อใหม่** |
| 6–9 | u32 | deviceMs | `millis()` ตอนจบหน้าต่าง (วนเองทุก ~49.7 วัน) |
| 10–11 | f16 | nasalRms | RMS ย่าน 350–650 Hz ของไมค์จมูก หาร full scale (ดูข้อ 3.2) |
| 12–13 | f16 | oralRms | เหมือนกันสำหรับไมค์ปาก |
| 14–15 | i16 | nasalDb | dBFS ทั้งย่านของไมค์จมูก × 100 (0.01 dB) · `-32768` (`0x8000`) = −∞ |
| 16–17 | i16 | oralDb | เหมือนกันสำหรับไมค์ปาก |
| 18–19 | u16 | airflow | ค่าลมจมูก หน่วยตาม info (ดูข้อ 3.4) |

flags (ไบต์ 1):

| บิต | ชื่อ | ตั้งเมื่อ |
|---|---|---|
| 0 (`0x01`) | speech | อุปกรณ์ตัดสินว่ามีเสียงพูด **รวมช่วง hangover** (ความหมายเดียวกับ `speechDetected` เดิม) |
| 1 (`0x02`) | clip | มีตัวอย่างเสียงแตะ full scale ในหน้าต่างนี้ |
| 2 (`0x04`) | hangover | หน้าต่างนี้อยู่ในช่วงค้าง 150 ms หลังพูดจบ (speech ยังเป็น 1 แต่ไม่ใช่เสียงพูดจริง) — แอปจะไม่เอาไปเฉลี่ย |
| 3 (`0x08`) | airflow-present | ไบต์ 18–19 เป็นค่าลมจริง · **ไม่มีเซนเซอร์ให้ปล่อยบิตนี้เป็น 0** (แอปจะถือว่า "ไม่มีค่า" ไม่ใช่ 0) |
| 4 (`0x10`) | rms-present | ไบต์ 10–13 ใช้ได้ · ถ้าเป็น 0 = แพ็กเก็ต "heartbeat" ไม่มีค่า nasalance ในหน้าต่างนี้ (เช่น ระหว่างเรียนรู้เสียงรบกวน) แอปจะไม่แสดงค่าแต่รู้ว่าลิงก์ยังอยู่ |
| 5–7 | — | สงวนไว้ ส่ง 0 (แอปไม่สนใจ) |

### 3.1 nasalance คำนวณที่แอป
แอปคำนวณ `nasalPercent = 100 × nasalRms / (nasalRms + oralRms)` — สูตรเดียวกับ `nasal_dsp.h` (A = RMS หลังตัวกรองย่านเดียวกัน)
ทั้งสองเป็น 0 → 0 (เหมือนเฟิร์มแวร์เดิม และ dB −∞ จะทำให้เฟรมนั้นถูกตัดสินว่าใช้ไม่ได้อยู่แล้ว) จึงไม่ต้องส่ง nasalPercent ในแพ็กเก็ต

### 3.2 การเข้ารหัส RMS: IEEE 754 half float (binary16)
- ค่า = RMS ของตัวอย่างหลังกรองย่าน **หารด้วย full scale** ของ ADC: 24 บิต → หาร `8388608.0f` (= 2²³) คลื่นสี่เหลี่ยมเต็มสเกล = 1.0
- ทำไม half float: มีเลขนัยสำคัญ 11 บิต → ความคลาดเคลื่อนจากการปัด **≤ 0.05 % ของค่า** ตั้งแต่ 6·10⁻⁸ ถึง 1.0
  (เสียงเบา −75 dBFS กับเสียงดังแม่นเท่ากัน) ทำให้ nasalPercent ที่แอปคำนวณคลาดจากที่เฟิร์มแวร์คำนวณไม่เกินราว ±0.03 จุด
  (ถ้าใช้ u16 แบบเส้นตรง เสียง −75 dBFS จะเหลือแค่ ~12 ระดับ)
- ค่าที่แอปไม่รับ (ทิ้งทั้งแพ็กเก็ต): ติดลบ, NaN, อนันต์, หรือ > 2.0 (มักแปลว่าลืมหาร full scale แล้วส่งค่าดิบมา)
- ตัวอย่าง: `0.0125` → `0x2266`, `0.05` → `0x2A66`, `0.3` → `0x34CD`, `1.0` → `0x3C00`, `0.0` → `0x0000`

### 3.3 dB: i16 × 100
- `round(dB × 100)` ช่วงที่รับ −200.00 ถึง +10.00 dBFS (นอกช่วงนี้แอปทิ้งแพ็กเก็ต — ตัวอย่าง C ด้านล่างตัดให้อยู่ในช่วงให้แล้ว)
- ช่องที่อ่านได้ศูนย์ล้วน (ไมค์หลุด/ขา SD ลอย) = −∞ → ส่ง `-32768`

### 3.4 ลมจมูก (airflow)
- หน่วยบอกครั้งเดียวใน info (ไบต์ 11): `1` = ค่าดิบ ADC (0–65535 ตามที่อ่านได้) · `2` = ml/s โดยส่งเป็น **ทศนิยม 1 ตำแหน่ง × 10** (0–6553.5 ml/s)
- ตอนนี้ยังไม่ได้ต่อเซนเซอร์: ตั้ง info ไบต์ 11 = `0` และไม่ตั้งบิต airflow-present

### 3.5 ตัวอย่างไบต์จริง (สร้างจาก `encodePacket()` ของแอป และจากโค้ด C ข้อ 8 ได้ผลตรงกันทุกไบต์)
| กรณี | ไบต์ (hex) | แอปอ่านได้ |
|---|---|---|
| พูด, ไม่มีลม | `01 11 d2 04 00 00 d5 dd 00 00 66 22 66 2a 33 f4 68 f7 00 00` | seq 1234, deviceMs 56789, nasalRms ≈ 0.0125, oralRms ≈ 0.05 → **nasalPercent 20**, −30.21 / −22.00 dB, ไม่มี airflow |
| ทุกบิต, ไมค์ปากหลุด, seq สุดท้ายก่อนวน | `01 1f ff ff ff ff 00 28 6b ee 1f 25 00 00 ce ff 00 80 d2 04` | seq 4294967295, nasalDb −0.50, **oralDb −∞**, clip, hangover, airflow 1234 (= 123.4 ml/s ถ้า info บอกหน่วย ml/s) |
| heartbeat (ไม่มี RMS) | `01 00 07 00 00 00 af 00 00 00 00 00 00 00 26 e4 bc e4 00 00` | seq 7 — ลิงก์ยังอยู่ แต่ไม่มีค่า nasalance |

### 3.6 MTU — ทำไม 20 ไบต์
- ATT MTU ค่าเริ่มต้น = 23 ไบต์ → notify หนึ่งครั้งใส่ข้อมูลได้ 23 − 3 (opcode 1 + handle 2) = **20 ไบต์**
- แพ็กเก็ต v1 = 20 ไบต์พอดี จึง **ไม่ต้องขอเพิ่ม MTU** ถ้าโทรศัพท์ขอ MTU ใหญ่ขึ้น (ปลั๊กอิน Android ขอ 512 เอง, iPhone ได้ ~185)
  ก็ยังส่ง 20 ไบต์ต่อครั้งเหมือนเดิม **ห้ามรวมหลายหน้าต่างในแพ็กเก็ตเดียว** ถ้าการขอ MTU ถูกปฏิเสธ ก็ไม่มีผลอะไร
- แอปทิ้งแพ็กเก็ตที่ยาวไม่เท่า 20 ไบต์ (ถูกตัด หรือติดกันสองอัน)
- ปริมาณ: 40 × 20 = 800 ไบต์/วินาที — น้อยมากสำหรับ BLE (ส่งหลาย notify ต่อหนึ่ง connection event ได้)

## 4. info (read) — 16 ไบต์

| ไบต์ | ชนิด | ช่อง | ค่า |
|---|---|---|---|
| 0 | u8 | infoVersion | `1` (เวอร์ชันอื่น → แอปถือว่าใช้ด้วยกันไม่ได้) |
| 1 | u8 | packetVersion | `1` = เวอร์ชันแพ็กเก็ตข้อมูลที่เครื่องส่ง |
| 2–4 | 3×u8 | deviceId | 3 ไบต์ท้ายของ MAC → แอปแสดงเป็น `PK-` + hex ตัวใหญ่ |
| 5–7 | 3×u8 | fw | major, minor, patch → `"0.5.0"` |
| 8–9 | u16 | micSampleRateHz | เช่น 16000 |
| 10 | u8 | frameRateHz | อัตราส่งแพ็กเก็ตปัจจุบัน เช่น 40 |
| 11 | u8 | airflowUnit | `0` = ไม่มีเซนเซอร์ · `1` = raw · `2` = ml/s (×10) |
| 12–13 | i16 | noiseFloorDb | ระดับเสียงรบกวนที่เรียนรู้ได้ (dBFS ของย่านกรอง) × 100 · `-32768` = ยังไม่ได้เรียนรู้ |
| 14–15 | — | สงวน | ส่ง 0 |

ตัวอย่าง `PK-1A2B3C`, fw 0.5.0, 16 kHz, 40 Hz, ไม่มีเซนเซอร์ลม, noise floor −68.5 dB:
`01 01 1a 2b 3c 00 05 00 80 3e 28 00 3e e5 00 00` · ถ้าวันหน้ายาวกว่า 16 ไบต์ แอปเวอร์ชันนี้จะอ่าน 16 ไบต์แรกและไม่สนใจที่เหลือ

## 5. command (write with response)

| opcode | คำสั่ง | ไบต์ที่ส่ง | เครื่องต้องทำ |
|---|---|---|---|
| `0x01` | เรียนรู้เสียงรบกวนใหม่ | `01 lo hi` (u16 ms, ค่าเริ่ม 3000 = `01 b8 0b`, รับ 500–10000) | วัดระดับเงียบตามเวลาที่ให้ (แอปจะบอกเด็กให้เงียบ) ระหว่างนั้นส่ง speech = 0 แล้วอัปเดต noiseFloorDb ใน info |
| `0x02` | เริ่มส่ง | `02` | เริ่ม notify (ถ้าส่งอยู่แล้วไม่ต้องทำอะไร) |
| `0x03` | หยุดส่ง | `03` | หยุด notify แต่ยังเชื่อมต่อไว้ (seq ยังนับต่อ) |
| `0x04` | ตั้งอัตรา | `04 hz` (20–50 เช่น `04 28` = 40 Hz) | เปลี่ยนความยาวหน้าต่างเป็น 1000/hz ms และอัปเดต frameRateHz ใน info |

- **เริ่มส่งเองทันทีเมื่อแอปเปิด notify (เขียน CCCD)** ไม่ต้องรอคำสั่ง `0x02`
- คำสั่งที่ไม่รู้จักหรือค่าผิดช่วง: ไม่ทำอะไร ห้ามค้างหรือรีบูต แอปจะอ่าน info ซ้ำเพื่อตรวจผล

## 6. การเชื่อมต่อ
- Connection interval ที่แนะนำ: **15–30 ms** (min 12, max 24 หน่วย 1.25 ms), slave latency 0, supervision timeout **2 s** (200 หน่วย 10 ms)
  แอป Android ขอ `CONNECTION_PRIORITY_HIGH` (11.25–15 ms) ให้เองอีกชั้น ถ้าโทรศัพท์ให้ช่วงห่างกว่านี้ (เช่น 45 ms)
  40 Hz ก็ยังผ่านเพราะส่งได้หลาย notify ต่อ event แค่ภาพอาจช้าลงไม่เกินหนึ่งช่วง
- **เมื่อหลุด (disconnect):** หยุด notify, **เริ่มโฆษณาใหม่ทันที** (ภายใน ~100 ms), seq นับต่อไม่รีเซ็ต, ไม่ลืม noise floor, รอแอปต่อกลับ
- ฝั่งแอปเมื่อหลุด: ลบค่าล่าสุดทิ้งทันที (เกมจะไม่เห็นค่าค้าง) แล้วลองใหม่เอง รอ 1, 2, 4, 8 แล้วทุก 10 วินาที
  ถ้าต่ออยู่แต่ไม่มีแพ็กเก็ตที่ถูกต้องเกิน **1.5 วินาที** แอปถือว่าหลุด ตัดแล้วต่อใหม่ (watchdog)
- แอปนับแพ็กเก็ตหายจากช่องว่างของ seq (รองรับการวนผ่าน `0xFFFFFFFF`) และทิ้งแพ็กเก็ตซ้ำ/มาช้า

## 7. แปลงเป็นค่าที่ทั้งแอปใช้ (canonical fields)
| ช่องในแอป | มาจาก |
|---|---|
| `nasalPercent` | คำนวณจาก nasalRms, oralRms (ข้อ 3.1) |
| `speechDetected` | flags บิต 0 |
| `nasalDb`, `oralDb` | ไบต์ 14–17 (−∞ ได้) |
| `clip` | flags บิต 1 |
| `nasalRms`, `oralRms` | ไบต์ 10–13 (ไม่มีเมื่อ rms-present = 0 → ทั้งแพ็กเก็ตไม่ให้ค่า) |
| `airflow` (+ `airflowUnit` `"raw"` / `"ml/s"`) | ไบต์ 18–19 + info ไบต์ 11 · **ไม่มีบิต → undefined ไม่ใช่ 0** |
| `seq`, `deviceMs` | ไบต์ 2–9 |
| `deviceId`, `fw` | info |
| (`hangover`) | flags บิต 2 — อยู่ใน `latestPacket()` ของ BleSignalSource |

## 8. โค้ดอ้างอิงภาษา C สำหรับสร้างแพ็กเก็ต
คอมไพล์และทดสอบแล้วบน Mac (clang): สร้างตัวอย่างในข้อ 3.5 ได้ตรงทุกไบต์ และฟังก์ชัน half float ให้ผลตรงกับตัวถอดของแอป
4,390 ค่า (ไม่ตรง 0 ค่า) · **ยังไม่ได้คอมไพล์บน ESP32** (ใช้แค่ C มาตรฐาน + `math.h` ไม่มีอะไรเฉพาะ Arduino)

```c
// PakKeng BLE packet v1 — reference packer (docs/BLE_PROTOCOL.md). Plain C, no Arduino dependency.
#pragma once
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

// float -> IEEE 754 binary16, round-to-nearest-even (public-domain method by F. Giesen, "float_to_half_fast3_rtne").
static inline uint16_t pk_float_to_half(float value) {
  const uint32_t f32infty = 255u << 23, f16max = (127u + 16u) << 23;
  const uint32_t denorm_magic_u = ((127u - 15u) + (23u - 10u) + 1u) << 23;
  float denorm_magic;
  memcpy(&denorm_magic, &denorm_magic_u, 4);
  uint32_t u;
  memcpy(&u, &value, 4);
  const uint32_t sign = u & 0x80000000u;
  u ^= sign;
  uint16_t o;
  if (u >= f16max) {
    o = (u > f32infty) ? 0x7e00 : 0x7c00;  // NaN -> NaN, too big -> +inf
  } else if (u < (113u << 23)) {           // result is subnormal or zero
    float f;
    memcpy(&f, &u, 4);
    f += denorm_magic;
    uint32_t r;
    memcpy(&r, &f, 4);
    o = (uint16_t)(r - denorm_magic_u);
  } else {
    const uint32_t mant_odd = (u >> 13) & 1u;
    u += ((uint32_t)(15 - 127) << 23) + 0xfffu;
    u += mant_odd;
    o = (uint16_t)(u >> 13);
  }
  return (uint16_t)(o | (sign >> 16));
}

// dBFS -> i16 x100, clamped to -200.00 ... +10.00; -infinity (dead channel) -> -32768.
static inline int16_t pk_db_code(float db) {
  if (isnan(db) || (isinf(db) && db < 0)) return INT16_MIN;
  if (db < -200.0f) db = -200.0f;
  if (db > 10.0f) db = 10.0f;
  return (int16_t)lroundf(db * 100.0f);
}

static inline void pk_put16(uint8_t* p, uint16_t v) { p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8); }
static inline void pk_put32(uint8_t* p, uint32_t v) { for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i)); }

enum { PK_SPEECH = 0x01, PK_CLIP = 0x02, PK_HANGOVER = 0x04, PK_AIRFLOW = 0x08, PK_RMS = 0x10 };

// nasal_rms / oral_rms: band RMS divided by full scale (24-bit: / 8388608.0f), so a full-scale square wave = 1.0.
// has_rms = false sends a heartbeat (no nasalance this window). has_airflow = false -> the app sees "no airflow" (not 0).
static inline void pk_pack_v1(uint8_t out[20], uint32_t seq, uint32_t device_ms, bool speech, bool clip, bool hangover,
                              bool has_rms, float nasal_rms, float oral_rms, float nasal_db, float oral_db,
                              bool has_airflow, uint16_t airflow) {
  uint8_t flags = (speech ? PK_SPEECH : 0) | (clip ? PK_CLIP : 0) | (hangover ? PK_HANGOVER : 0) |
                  (has_airflow ? PK_AIRFLOW : 0) | (has_rms ? PK_RMS : 0);
  out[0] = 1;  // packet version
  out[1] = flags;
  pk_put32(out + 2, seq);
  pk_put32(out + 6, device_ms);
  pk_put16(out + 10, has_rms ? pk_float_to_half(nasal_rms) : 0);
  pk_put16(out + 12, has_rms ? pk_float_to_half(oral_rms) : 0);
  pk_put16(out + 14, (uint16_t)pk_db_code(nasal_db));
  pk_put16(out + 16, (uint16_t)pk_db_code(oral_db));
  pk_put16(out + 18, has_airflow ? airflow : 0);
}
```

โครงฝั่ง BLE ของ Arduino-ESP32 (**แนวทางเท่านั้น ยังไม่ได้คอมไพล์** — ชื่อฟังก์ชันของไลบรารี `BLEDevice` ใน esp32 core 3.x):
`BLEDevice::init("PK-1A2B3C")` → `createServer()` + ตั้ง callbacks (onConnect: ขอ conn params, onDisconnect: `BLEDevice::startAdvertising()`)
→ `createService(SERVICE_UUID)` → data: `PROPERTY_NOTIFY` + `BLE2902` · info: `PROPERTY_READ` + `setValue(info, 16)` ·
command: `PROPERTY_WRITE` + `setCallbacks(onWrite)` → `getAdvertising()->addServiceUUID(...)`, `setScanResponse(true)` →
ทุกหน้าต่าง: `data->setValue(pkt, 20); data->notify();`

## 9. ความเป็นส่วนตัวและความปลอดภัย (ระดับต้นแบบ)
- ส่งแค่ตัวเลขสรุปต่อหน้าต่าง ไม่มีเสียงดิบ
- ไม่มี bonding/PIN (BLE "Just Works" ไม่เข้ารหัส): คนที่อยู่ใกล้และตั้งใจดักฟังอาจอ่านตัวเลขเหล่านี้ได้ ยอมรับได้สำหรับต้นแบบ
  ถ้าจะใช้จริงในวงกว้างควรเพิ่ม LE Secure Connections
- การจับคู่ด้วย QR เป็นการจับคู่ "ระดับแอป" (แอปจำ ID แล้วยอมต่อเฉพาะเครื่องนั้น) ไม่ใช่ bonding ของระบบ

## 10. QR และการจับคู่
- ข้อความใน QR: `pakkeng://pair?v=1&id=PK-1A2B3C` (ถ้าชื่อที่โฆษณาไม่ใช่ ID ให้เพิ่ม `&n=<ชื่อ>` — ASCII ไม่มีเว้นวรรค ≤ 29 ตัว)
- แอปรับ: ตัวพิมพ์เล็ก/ใหญ่, ช่องว่างหน้าหลัง, `/` ท้าย `pair`, พารามิเตอร์ที่ไม่รู้จัก · ไม่รับ: `v` ไม่ใช่ 1, `id` ผิดรูปหรือซ้ำ, scheme อื่น
- QR ที่มีแค่ `PK-1A2B3C` หรือพ่อแม่พิมพ์ ID เอง (`pk 1a2b3c`, `1A2B3C`) ก็จับคู่ได้
- แอปจำแค่ device ID ใน localStorage key `nasal-trainer-demo:ble-paired-device` (ไม่มีข้อมูลส่วนตัว) จับคู่ใหม่ = แทนที่เครื่องเดิม
- สร้าง QR แบบออฟไลน์ได้ เช่น `qrencode -o PK-1A2B3C.png 'pakkeng://pair?v=1&id=PK-1A2B3C'` แล้ว **พิมพ์ข้อความ ID ตัวใหญ่ใต้ QR ด้วย**

## สิ่งที่ฝั่งฮาร์ดแวร์ต้องทำ
- [ ] **เลือกไลบรารี BLE**: `BLEDevice` ที่มากับ esp32 core 3.x หรือ NimBLE-Arduino ถ้า RAM ไม่พอ (ฝั่งแอปไม่สนว่าใช้ตัวไหน) —
      ในโหมด BLE **ปิด Wi-Fi** (Wi-Fi กับ BLE ใช้วิทยุตัวเดียวกัน เปิดพร้อมกันทำให้จังหวะส่งกระตุก) ถ้าอยากเก็บโหมด WebSocket ไว้ ให้เลือกตอนคอมไพล์
- [ ] **ตั้งชื่อเครื่อง = device ID** `PK-XXXXXX` จาก `esp_read_mac(mac, ESP_MAC_BT)` ไบต์ 3–5 ตัวพิมพ์ใหญ่ และ **พิมพ์ ID + ข้อความ QR ออก Serial Monitor ตอนบูต**
- [ ] โฆษณา: service UUID ในแพ็กเก็ตโฆษณา, ชื่อใน scan response, ทุก 100 ms, connectable, รับทีละ 1 เครื่อง
- [ ] สร้าง service + 3 characteristic ตามข้อ 1 (data ต้องมี descriptor 0x2902 ให้แอปเปิด notify ได้)
- [ ] **คงอัตรา 40 Hz** (หน้าต่าง 25 ms เหมือนตอนนี้ ขั้นต่ำ 20 Hz): notify จาก loop หลังคำนวณแต่ละหน้าต่าง ห้าม `delay()` ใน callback ของ BLE
      ถ้า notify ไม่สำเร็จ (buffer เต็ม) ให้ทิ้งแพ็กเก็ตนั้นไป แต่ **seq ยังต้องนับ** แอปจะนับเป็น "หาย" เอง
- [ ] **seq** u32 +1 ทุกหน้าต่าง เริ่ม 0 ตอนบูต ไม่รีเซ็ตตอนต่อใหม่ · **deviceMs** = `millis()`
- [ ] ส่ง **RMS ย่าน 350–650 Hz แยกสองช่อง** เป็น half float หาร full scale (ใช้ `pk_pack_v1` ข้อ 8 แล้วเทียบไบต์กับตัวอย่างข้อ 3.5)
- [ ] dB × 100 และ `-32768` สำหรับช่องที่อ่านได้ศูนย์ล้วน · ตั้งบิต clip, speech, **hangover แยกจาก speech**
- [ ] ลมจมูก: จนกว่าจะต่อเซนเซอร์ ให้ **airflow-present = 0** และ info ไบต์ 11 = 0 (ห้ามส่ง 0 แทน "ไม่มีค่า") · ต่อแล้วบอกรุ่นเซนเซอร์และหน่วย
- [ ] info 16 ไบต์ (ข้อ 4) และอัปเดต noiseFloorDb หลังเรียนรู้เสียงรบกวน
- [ ] คำสั่ง 4 อย่าง (ข้อ 5) — โดยเฉพาะ "เงียบ 3 วินาทีแล้วเรียนรู้เสียงรบกวนใหม่" ที่แอปจะใช้ก่อนเล่นทุกวัน
- [ ] ขอ connection interval 15–30 ms, latency 0, timeout 2 s ตอนมีคนต่อ · หลุดแล้ว **โฆษณาใหม่ทันที**
- [ ] ทดสอบเองได้โดยไม่ต้องรอแอป: แอป **nRF Connect** บนมือถือ → เห็นชื่อ `PK-…` → อ่าน info ได้ 16 ไบต์ → เปิด notify เห็น 20 ไบต์ ~40 ครั้ง/วินาที → seq ขึ้นทีละ 1
- [ ] **พิมพ์สติกเกอร์ QR** หนึ่งดวงต่อหนึ่งบอร์ด: QR ของ `pakkeng://pair?v=1&id=PK-XXXXXX` + ข้อความ ID ตัวใหญ่ใต้ QR (เผื่อพิมพ์เอง) แปะที่ตัวเครื่อง
- [ ] บอกปาล์มเมื่อเปลี่ยนอะไรในเอกสารนี้ (UUID, เลย์เอาต์, ความหมายบิต) — ต้องแก้ `packet.ts` และเทสต์พร้อมกัน
