/**
 * ข้อมูลที่เกมต้องใช้จากอุปกรณ์: สองค่าหลักตาม brief + ค่าคุณภาพสัญญาณที่ไม่บังคับ
 * nasalPercent = ค่าประมาณจากสัญญาณอุปกรณ์ ไม่ใช่เปอร์เซ็นต์การไหลของอากาศ
 * oralPercent = 100 - nasalPercent เป็นค่าคำนวณเพื่อแสดงผล ไม่ใช่การวัดอีกช่อง
 * ช่องเสียง: ไมค์บน (เหนือแผ่นกั้น) = จมูก, ไมค์ล่าง = ปาก — รูปแบบข้อความดู docs/DEVICE_PROTOCOL.md
 * ช่องของ protocol v2 ทุกช่องไม่บังคับ อุปกรณ์รุ่นเดิม (v1) ส่งแค่สองช่องหลัก + ระดับเสียง ก็ยังใช้ได้เหมือนเดิม
 */
export interface DeviceReading {
  /**
   * 100 · A_nasal / (A_nasal + A_oral). When the device sends `nasalRms` + `oralRms` the web computes this itself
   * from them (protocol.ts nasalanceFromRms); otherwise it is the device's own value.
   */
  nasalPercent: number;
  speechDetected: boolean;
  /**
   * ระดับเสียงช่องจมูก (ไมค์บน) เป็น dBFS ในหน้าต่างเดียวกับ nasalPercent — ไม่บังคับ
   * -Infinity = ช่องเงียบสนิทแบบดิจิทัล (มักแปลว่าไมค์หลุด)
   */
  nasalDb?: number;
  /** ระดับเสียงช่องปาก (ไมค์ล่าง) เป็น dBFS — ไม่บังคับ */
  oralDb?: number;
  /** มีตัวอย่างเสียงชนค่าสูงสุดของ ADC ในหน้าต่างนี้ (สัญญาณล้น) — ไม่บังคับ */
  clip?: boolean;
  /** v2: RMS ของย่าน 350–650 Hz ช่องจมูก แบบเชิงเส้น (full scale = 1.0) — มาเป็นคู่กับ oralRms เท่านั้น */
  nasalRms?: number;
  /** v2: RMS ของย่าน 350–650 Hz ช่องปาก แบบเชิงเส้น (full scale = 1.0) */
  oralRms?: number;
  /** v2: ลมออกจมูก ≥ 0 ในหน่วยที่อุปกรณ์แจ้ง (`airflowUnit`) */
  airflow?: number;
  /** v2: หน่วยของ airflow ที่อุปกรณ์แจ้ง — "raw" = ค่าดิบของเซนเซอร์ยังไม่ได้เทียบหน่วย */
  airflowUnit?: AirflowUnit;
  /** v2: ลำดับข้อความ uint32 (วนกลับเป็น 0) — ใช้นับข้อความที่หายระหว่างทาง */
  seq?: number;
  /** v2: รหัสอุปกรณ์ เช่น "PK-1A2B3C" */
  deviceId?: string;
  /** v2: เวอร์ชันเฟิร์มแวร์ */
  fw?: string;
  /** v2: นาฬิกาของอุปกรณ์ (ms, uint32 วนกลับ) ตอนปิดหน้าต่างนี้ */
  deviceMs?: number;
}

export type AirflowUnit = "raw" | "ml/s";

/** Reading plus receipt time (performance.now()) so the game can detect stale data. */
export interface SignalSample extends DeviceReading {
  t: number;
}

export type ConnectionState = "connected" | "connecting" | "disconnected";

/** Samples a reader has not taken yet, oldest first (see SampleRing). */
export interface SampleBatch {
  samples: SignalSample[];
  /** Cursor for the next call: every sample is handed out exactly once. */
  next: number;
  /** Samples that were overwritten before this reader took them (the reader fell more than a ring behind). */
  missed: number;
}

/** Who sent the data: what a record should be stamped with. null = not known (v1 firmware sends neither). */
export interface DeviceIdentity {
  deviceId: string | null;
  fw: string | null;
}

/**
 * Transport-agnostic source. Game logic only reads `latest()` + `connection()`,
 * so a WebSocket or Web Serial source can replace the mock without touching games.
 */
export interface SignalSource {
  readonly kind: "mock" | "websocket" | "serial" | "ble";
  latest(): SignalSample | null;
  connection(): ConnectionState;
  /** Notified on connection/parameter changes (not on every sample). */
  subscribe(listener: () => void): () => void;
  start(): void;
  stop(): void;
  /**
   * Every sample received after `cursor`, each exactly once (pass `Infinity` to start from now). Optional: a source
   * without it is read through `latest()` only, which can skip or repeat packets when the frame rate is not the packet rate.
   */
  samplesSince?(cursor: number): SampleBatch;
  /** The device behind this source, as last announced in its packets. Optional. */
  identity?(): DeviceIdentity;
}
