/**
 * What went wrong with local storage, in words a therapist or parent can act on. A problem never crashes the app
 * and never wipes stored data: the app keeps working in memory and says what is and is not saved.
 */
export type StorageProblem =
  | { kind: "unavailable"; key: string; message: string }
  | { kind: "corrupt"; key: string; backupKey: string | null; recoveredFrom: string | null; message: string }
  | { kind: "newer-version"; key: string; found: number; message: string }
  | { kind: "legacy-unreadable"; key: string; message: string }
  | { kind: "write-failed"; key: string; message: string }
  | { kind: "invalid-entries"; key: string; count: number; message: string };

export const problem = {
  unavailable: (key: string): StorageProblem => ({
    kind: "unavailable",
    key,
    message: "เบราว์เซอร์นี้ไม่ให้บันทึกข้อมูล (เช่น โหมดส่วนตัว) ข้อมูลใหม่จะอยู่แค่ในหน้านี้และหายเมื่อปิดหน้า",
  }),
  corrupt: (key: string, backupKey: string | null, recoveredFrom: string | null): StorageProblem => ({
    kind: "corrupt",
    key,
    backupKey,
    recoveredFrom,
    message: backupKey
      ? `ข้อมูลที่บันทึกไว้อ่านไม่ได้ จึงเก็บสำเนาไว้ที่ “${backupKey}” โดยไม่ลบ แล้ว${recoveredFrom ? "ใช้ข้อมูลรุ่นก่อนหน้าที่ยังอ่านได้ (อาจขาดรอบหลัง ๆ)" : "เริ่มข้อมูลชุดใหม่"}`
      : "ข้อมูลที่บันทึกไว้อ่านไม่ได้ และทำสำเนาไม่ได้ จึงไม่บันทึกทับ ข้อมูลใหม่จะอยู่แค่ในหน้านี้",
  }),
  newerVersion: (key: string, found: number): StorageProblem => ({
    kind: "newer-version",
    key,
    found,
    message: `ข้อมูลในเบราว์เซอร์นี้บันทึกโดยแอปรุ่นใหม่กว่า (รุ่นข้อมูล ${found}) จึงไม่บันทึกทับ ให้เปิดแอปรุ่นล่าสุด`,
  }),
  legacyUnreadable: (key: string): StorageProblem => ({
    kind: "legacy-unreadable",
    key,
    message: `ข้อมูลรุ่นเก่า (“${key}”) อ่านไม่ได้ จึงปล่อยไว้ที่เดิมโดยไม่แตะ และเริ่มข้อมูลชุดใหม่`,
  }),
  writeFailed: (key: string): StorageProblem => ({
    kind: "write-failed",
    key,
    message: "บันทึกลงเบราว์เซอร์ไม่สำเร็จ (พื้นที่เต็มหรือถูกบล็อก) ข้อมูลล่าสุดอยู่แค่ในหน้านี้ จะลองบันทึกอีกครั้งในการบันทึกครั้งถัดไป",
  }),
  invalidEntries: (key: string, count: number): StorageProblem => ({
    kind: "invalid-entries",
    key,
    count,
    message: `มี ${count} รายการที่รูปแบบไม่ถูกต้อง เก็บแยกไว้โดยไม่ลบ และไม่นำมาคิดในสรุป`,
  }),
};
