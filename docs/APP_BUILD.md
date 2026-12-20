# APP_BUILD — สร้างแอป Android ของปากเก่ง (Capacitor + Bluetooth LE)

สำหรับปาล์ม · เว็บ https://pak-keng.vercel.app ยังเหมือนเดิมทุกอย่าง แอปคือ "เว็บเดิมที่ห่อเป็นแอป" เพื่อให้คุยกับเครื่อง ESP32 ทาง Bluetooth ได้
(เว็บ https ต่อ `ws://` ไม่ได้, iPhone ไม่มี Web Bluetooth, บางบ้านไม่มี Wi-Fi) · โปรโตคอล BLE: [`BLE_PROTOCOL.md`](BLE_PROTOCOL.md)

## สถานะตอนนี้ (ตรงไปตรงมา)
| เรื่อง | สถานะ |
|---|---|
| โค้ดเชื่อมต่อ BLE (`src/signal/ble/`) | เสร็จ มีเทสต์กับ Bluetooth จำลอง ยังไม่เคยต่อกับบอร์ดจริง (เฟิร์มแวร์ BLE ยังไม่มี) |
| โปรเจกต์ Android (`android/`) | สร้างด้วย `npx cap add android` และ `npx cap sync android` แล้ว ทั้งสองคำสั่งผ่านบนเครื่องที่ไม่มี Android SDK |
| สร้าง APK | **ยังไม่ได้ลอง** เครื่องที่ทำงานนี้ไม่มี JDK/Android SDK (ตั้งใจไม่ติดตั้งเอง) → ปาล์มต้องลองตามขั้นตอนข้างล่างเป็นครั้งแรก |
| หน้าจอจับคู่ (สแกน QR / พิมพ์ ID) และปุ่มเลือกแหล่งสัญญาณ "Bluetooth" | ยังไม่มี (ไม่อยู่ในงานรอบนี้) ดู "ต่อเข้ากับหน้าจอ" ท้ายไฟล์ |
| iPhone | ยังไม่ได้เพิ่ม รอปาล์มตัดสินใจ (หัวข้อ 4) |

## 1. ติดตั้งครั้งเดียว (ปาล์มทำเอง)
1. **Android Studio** จาก https://developer.android.com/studio (ฟรี ไม่ต้องล็อกอิน) ลากไปไว้ใน Applications
   - มี JDK 21 มาในตัว (Capacitor 9 คอมไพล์ด้วย Java 21) ไม่ต้องลง JDK แยก
   - เปิดครั้งแรกให้ Setup Wizard ติดตั้ง Android SDK (ใช้พื้นที่หลาย GB) และกดยอมรับ license เอง
   - เปิด **Settings → Languages & Frameworks → Android SDK** ติ๊ก **Android SDK Platform 37** (โปรเจกต์ใช้ `compileSdk 37`) และ **Android SDK Platform-Tools**
2. ให้ Terminal หาเครื่องมือเจอ — เพิ่มใน `~/.zshrc` แล้วเปิด Terminal ใหม่:
   ```sh
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
   export PATH="$ANDROID_HOME/platform-tools:$PATH"
   ```
   ตรวจ: `java -version` ต้องเป็น 21 ขึ้นไป · `adb version` ต้องตอบ
3. ในโฟลเดอร์โปรเจกต์: `npm install` (มี dependency ใหม่: `@capacitor/core`, `@capacitor/android`, `@capacitor-community/bluetooth-le`, `@capacitor/cli`)

## 2. สร้าง APK และลงมือถือ
```sh
cd ~/Projects/pakkeng
npm run build                 # สร้างเว็บลง dist/
npx cap sync android          # คัดลอก dist/ เข้าแอป + อัปเดตปลั๊กอิน
cd android
./gradlew assembleDebug       # ครั้งแรกจะดาวน์โหลด Gradle 9.8 และไลบรารี ใช้เวลาหลายนาที
# ได้ไฟล์: android/app/build/outputs/apk/debug/app-debug.apk
```
ลงมือถือ (เลือกทางใดทางหนึ่ง):
- **สาย USB:** มือถือ → ตั้งค่า → เกี่ยวกับโทรศัพท์ → แตะ "หมายเลขบิลด์" 7 ครั้ง → ตัวเลือกสำหรับนักพัฒนา → เปิด "การแก้ไขข้อบกพร่อง USB"
  ต่อสาย กดอนุญาตบนมือถือ แล้ว `adb devices` (ต้องเห็นเครื่อง) → `adb install -r app/build/outputs/apk/debug/app-debug.apk`
  (`-r` = ติดตั้งทับ ข้อมูลในแอปยังอยู่)
- **ส่งไฟล์:** ส่ง `app-debug.apk` ให้มือถือ (LINE/Drive/สาย) เปิดไฟล์ แล้วอนุญาต "ติดตั้งแอปที่ไม่รู้จัก" ให้แอปที่ใช้เปิด
- **ผ่าน Android Studio:** `npx cap open android` → รอ Gradle sync → เลือกมือถือ → ปุ่ม ▶ Run

แก้เว็บแล้วอยากได้แอปใหม่: `npm run build && npx cap sync android` แล้ว `./gradlew assembleDebug` + ติดตั้งทับอีกครั้ง

> APK แบบ debug ใช้ทดสอบในทีมได้ ถ้าจะให้ครอบครัวเด็กใช้จริง ต้องสร้าง **release keystore** ของโปรเจกต์ (เก็บไฟล์และรหัสไว้ให้ดี
> **ห้าม commit** ถ้าทำหาย แอปที่ลงไปแล้วจะอัปเดตทับไม่ได้) — ยังไม่ได้ทำในรอบนี้

## 3. แอปหาเครื่องยังไง
1. **จับคู่ครั้งเดียว:** สแกน QR บนสติกเกอร์ของเครื่อง (`pakkeng://pair?v=1&id=PK-1A2B3C`) หรือพิมพ์ ID ใต้ QR
   → แอปตรวจรูปแบบ (`parsePairingPayload`) แล้วจำ **แค่ device ID** ไว้ในเครื่อง (localStorage `nasal-trainer-demo:ble-paired-device`)
2. **ทุกครั้งที่เล่น:** ขอสิทธิ์ครั้งแรก (Android 12+: "อุปกรณ์ที่อยู่ใกล้เคียง" ไม่ขอตำแหน่ง · Android 8–11: ขอ "ตำแหน่ง" และต้องเปิด Location)
   → สแกนเฉพาะเครื่องที่โฆษณา service ของปากเก่ง → ชื่อต้องตรงกับ ID ที่จับคู่ทุกตัวอักษร → เชื่อมต่อ → อ่าน ID จากตัวเครื่องซ้ำ
   ถ้าไม่ตรงจะตัดทันที → เปิดรับข้อมูล 40 ครั้ง/วินาที → เกมอ่านค่าผ่าน `signalSource()` เหมือนเดิม
3. **หลุด:** ลบค่าล่าสุดทันที (จอไม่ค้างค่าเก่า) แล้วต่อใหม่เอง รอ 1, 2, 4, 8 แล้วทุก 10 วินาที · ต่ออยู่แต่ข้อมูลเงียบเกิน 1.5 วินาทีถือว่าหลุด

สิ่งที่มุมผู้ดูแลควรบอกผู้ปกครอง ตาม `problem()` ของ `BleSignalSource` (ข้อความแนะนำ ยังไม่ได้ใส่ในแอป):

| problem | ความหมาย | บอกผู้ปกครองว่า | แอปลองใหม่เองไหม |
|---|---|---|---|
| `unavailable` | มือถือนี้ใช้ BLE ไม่ได้ หรือไม่ได้ให้สิทธิ์ | อนุญาต "อุปกรณ์ที่อยู่ใกล้เคียง" ในการตั้งค่าแอป แล้วกดเชื่อมต่ออีกครั้ง | ไม่ (รอกดใหม่) |
| `bluetooth-off` | ปิด Bluetooth อยู่ | เปิด Bluetooth | ใช่ |
| `location-off` | Android 11 หรือเก่ากว่า ปิดตำแหน่งอยู่ (มือถือรุ่นนี้สแกนไม่เจออะไรเลยถ้าไม่เปิด) | เปิด "ตำแหน่ง" | ใช่ |
| `not-found` | ไม่เห็นเครื่องที่จับคู่ไว้ | เปิดเครื่อง/ชาร์จ วางใกล้มือถือ | ใช่ (บนเว็บ: ไม่ ต้องกดใหม่) |
| `link`, `lost`, `stalled` | ต่อไม่สำเร็จ / หลุด / ข้อมูลหยุด | วางเครื่องใกล้มือถือ รอสักครู่ | ใช่ |
| `wrong-device` | เครื่องที่ตอบไม่ใช่เครื่องที่จับคู่ | สแกน QR ของเครื่องนี้ใหม่ | ไม่ |
| `incompatible` | เฟิร์มแวร์คนละเวอร์ชันกับแอป | ติดต่อทีม (อัปเดตแอปหรือเฟิร์มแวร์) | ไม่ |

**Chrome บนคอม/Android (ไม่ใช้แอป):** ใช้ Web Bluetooth ได้ แต่ Chrome จะเปิดหน้าต่างเลือกอุปกรณ์ และต้องเริ่มจากการกดปุ่มเท่านั้น
ถ้าหลุดระหว่างเปิดหน้าเว็บ แอปต่อกลับเองได้ แต่ถ้ารีเฟรชหน้าต้องกดเลือกใหม่ · Safari/iPhone ไม่มี Web Bluetooth → `unavailable`

## 4. iPhone (ปาล์มตัดสินใจทีหลัง)
- ต้องมี **Mac + Xcode** (ฟรีจาก App Store) และ iPhone จริง (Bluetooth ใช้ใน Simulator ไม่ได้)
- ลงเครื่องตัวเองด้วย Apple ID ฟรีได้ แต่ **แอปหมดอายุทุก 7 วัน** ต้องเสียบสายลงใหม่
- แจกให้ครอบครัวอื่น (TestFlight / App Store) ต้องสมัคร **Apple Developer Program 99 USD ต่อปี**
- ขั้นตอนเมื่อพร้อม: `npm install @capacitor/ios` → `npx cap add ios` → ใส่ `NSBluetoothAlwaysUsageDescription`
  (ข้อความภาษาไทยว่าใช้ Bluetooth ต่อกับเครื่องฝึกพูด) ใน `ios/App/App/Info.plist` → `npx cap open ios` → เลือก Team → Run
- โค้ด BLE ฝั่งแอปใช้ร่วมกันได้ทั้ง Android และ iOS ไม่ต้องเขียนใหม่

## 5. ออฟไลน์
- ไฟล์เว็บทั้งหมดถูกคัดลอกเข้าไปใน APK (`npx cap sync`) แอปจึงเปิดได้โดยไม่มีอินเทอร์เน็ต ไฟล์ที่ build แล้วไม่ได้โหลดอะไรจากเว็บอื่น
  (ตรวจจากไฟล์ใน `dist/` แล้ว ฟอนต์อยู่ในตัว) — **แต่ยังไม่ได้ลองเปิดแอปจริงแบบปิดเน็ต** ควรลองครั้งแรกที่ติดตั้ง
- Bluetooth ไม่ใช้ Wi-Fi และไม่ใช้เน็ต → ใช้ได้ในบ้านที่ไม่มี Wi-Fi และไม่ติดเรื่อง Wi-Fi 2.4 GHz ของ ESP32
- **ข้อมูลในแอปแยกจากข้อมูลในเว็บ** (แอปเปิดหน้าเว็บจาก `https://localhost` ภายในตัวเอง) ดาวหรือประวัติที่เล่นบนเว็บจะไม่ขึ้นในแอป และกลับกัน
  ลบแอป = ข้อมูลในแอปหายด้วย · ยังไม่มีระบบซิงก์ (ยังไม่มี backend)

## 6. ต่อเข้ากับหน้าจอ (งานรอบถัดไป ไม่อยู่ในงานนี้)
- เพิ่มฟังก์ชันใน `src/signal/mock.ts` (ข้าง `connectDevice`) แล้วเรียกจากการกดปุ่มในมุมผู้ดูแล:
  ```ts
  import { BleSignalSource } from "./ble/BleSignalSource";
  import type { Pairing } from "./ble/pairing";
  export function connectBleDevice(pairing: Pairing): void {
    setActive(new BleSignalSource({ pairing }));
  }
  ```
  ปลั๊กอินถูกโหลดตอนเริ่มเชื่อมต่อเท่านั้น (dynamic import) เว็บจึงไม่หนักขึ้นจนกว่าจะกดใช้ Bluetooth
- หน้าจับคู่: ช่องพิมพ์ ID + ปุ่มสแกน → `parsePairingPayload(text)` → `savePairedDevice(...)` · ตอนเปิดแอปใช้ `loadPairedDevice()`
- **ตัวสแกน QR ยังไม่ได้ติดตั้ง (ตั้งใจ):**
  - ตัวเลือก A `@capacitor-mlkit/barcode-scanning`: บน Android ใช้ Google code scanner (ไม่ต้องขอสิทธิ์กล้อง) แต่ต้องมี Google Play services
    และดาวน์โหลดโมดูลสแกนครั้งแรก (ต้องมีเน็ตหนึ่งครั้ง) หรือใช้โหมดโมเดลในตัว + CameraX (ออฟไลน์ได้ แต่แอปใหญ่ขึ้นหลาย MB ต้องขอสิทธิ์กล้อง
    และต้องเพิ่มตัวแปร Gradle)
  - ตัวเลือก B พิมพ์ ID ที่พิมพ์ไว้ใต้ QR: ใช้ได้เสมอ ออฟไลน์ ไม่ต้องเพิ่มอะไร (ตัวอ่านรองรับแล้ว)
  - ตัวเลือก C ให้กล้องของมือถือเปิดลิงก์ `pakkeng://` แล้วเด้งเข้าแอป: ต้องเพิ่ม `@capacitor/app` + intent filter และแอปกล้อง Android แต่ละยี่ห้อทำไม่เหมือนกัน
  - ที่ไม่เพิ่มตอนนี้: เครื่องนี้ build ฝั่ง Android ไม่ได้ จึงตรวจไม่ได้ว่าปลั๊กอินที่มีโค้ด native เพิ่ม (CameraX/ML Kit) จะไม่ทำให้ build แรกของปาล์มพัง
    แนะนำ: ทำหน้าจับคู่ด้วย B ก่อน แล้วเพิ่ม A ตอนทำหน้าจอนั้นและลองบนมือถือจริงได้ (`npm install @capacitor-mlkit/barcode-scanning && npx cap sync android`)

## สิ่งที่ตรวจแล้วบนเครื่องนี้
- `npm run typecheck`, `npm test`, `npm run lint`, `npm run build` ผ่าน และไฟล์ใน `dist/` หลังเพิ่มงานนี้ **เหมือนเดิมทุกไบต์** (เทียบ SHA-256 ทั้ง 213 ไฟล์)
- `npx cap add android` และ `npx cap sync android` ผ่าน · `AndroidManifest.xml` เป็น XML ที่ถูกต้อง (`xmllint`)
- ยังไม่ได้ตรวจ: Gradle build, การรวม manifest ของ Android (`tools:node="replace"` สำหรับสิทธิ์ Bluetooth/ตำแหน่ง), มือถือจริง, บอร์ดจริง
