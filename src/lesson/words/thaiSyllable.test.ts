import { describe, expect, it } from "vitest";
import { consonantInfo, labelSyllable, labelWord, splitSyllables, ThaiSyllableError } from "./thaiSyllable";

/** Compact view of one syllable: initial sound(s) . vowel . final class. */
function shape(s: string): string {
  const l = labelSyllable(s);
  const init = l.cluster ? `${l.initial.sound}${l.cluster}` : l.initial.sound;
  return `${init}.${l.vowel}.${l.final}`;
}

describe("brief 4.6: whole-syllable nasal labels (required words)", () => {
  const nasal = ["บ้าน", "ตาม", "น้ำ", "คำ", "ส้ม", "หมา", "นก", "มา"];
  const oral = ["ปา", "ตา", "กา", "ปู", "ปลา", "ไก่", "เต่า", "ตะ-ลาด", "ตะ-หลาด", "เป็ด", "ฟัก"];

  it.each(nasal)("%s is nasal", (w) => {
    expect(labelWord(w).nasal).toBe(true);
  });

  it.each(oral)("%s is oral", (w) => {
    expect(labelWord(w).nasal).toBe(false);
  });

  it("says where the nasal sound is: final (บ้าน ตาม ส้ม), vowel อำ (น้ำ คำ), initial (หมา นก มา)", () => {
    expect(labelWord("บ้าน")).toMatchObject({ nasalFinal: true, nasalInitial: false, nasalVowel: false });
    expect(labelWord("ตาม")).toMatchObject({ nasalFinal: true, nasalInitial: false, nasalVowel: false });
    expect(labelWord("ส้ม")).toMatchObject({ nasalFinal: true, nasalInitial: false, nasalVowel: false });
    expect(labelWord("คำ")).toMatchObject({ nasalVowel: true, nasalInitial: false });
    expect(labelWord("น้ำ")).toMatchObject({ nasalVowel: true, nasalInitial: true });
    expect(labelWord("หมา")).toMatchObject({ nasalInitial: true, nasalFinal: false, nasalVowel: false });
    expect(labelWord("นก")).toMatchObject({ nasalInitial: true, nasalFinal: false });
    expect(labelWord("มา")).toMatchObject({ nasalInitial: true });
  });
});

describe("syllable structure", () => {
  it("reads the required words phonologically (tone ignored)", () => {
    expect(shape("บ้าน")).toBe("b.อา.n");
    expect(shape("ตาม")).toBe("t.อา.m");
    expect(shape("น้ำ")).toBe("n.อำ.none");
    expect(shape("คำ")).toBe("kʰ.อำ.none");
    expect(shape("ส้ม")).toBe("s.โอะ.m"); // implicit โอะ between two consonants
    expect(shape("หมา")).toBe("m.อา.none"); // ห นำ: the sound of ม
    expect(shape("นก")).toBe("n.โอะ.k");
    expect(shape("ปลา")).toBe("pl.อา.none"); // true cluster ปล
    expect(shape("ไก่")).toBe("k.ไอ.none");
    expect(shape("เต่า")).toBe("t.เอา.none");
    expect(shape("เป็ด")).toBe("p.เอะ.t"); // ็ shortens เอ, final ด → t
    expect(shape("ฟัก")).toBe("f.อะ.k");
    expect(shape("หลาด")).toBe("l.อา.t");
    expect(shape("ลาด")).toBe("l.อา.t");
  });

  it("tone marks never change the label", () => {
    for (const [a, b] of [["ปา", "ป้า"], ["ปู", "ปู่"], ["ตา", "ต๋า"], ["กา", "ก๊า"], ["ไก", "ไก่"]]) {
      expect(labelSyllable(a)).toMatchObject({ vowel: labelSyllable(b).vowel, final: labelSyllable(b).final, initial: labelSyllable(b).initial });
    }
  });

  it("final consonant classes follow Thai rules: ม→m; น ญ ณ ร ล ฬ→n; ง→ng are nasal", () => {
    expect(labelSyllable("ทอง").final).toBe("ng");
    expect(labelSyllable("บอล").final).toBe("n"); // ล final sounds n
    expect(labelSyllable("การ").final).toBe("n"); // ร final sounds n
    expect(labelSyllable("คุณ").final).toBe("n");
    expect(labelSyllable("กาฬ").final).toBe("n");
    expect(labelSyllable("ชาญ").final).toBe("n");
    for (const s of ["ทอง", "บอล", "การ", "คุณ", "กาฬ", "ชาญ"]) expect(labelSyllable(s).nasalFinal).toBe(true);
  });

  it("stop finals: k / t / p classes are oral", () => {
    expect(labelSyllable("เมฆ").final).toBe("k");
    expect(labelSyllable("ลาภ").final).toBe("p");
    expect(labelSyllable("กาฟ").final).toBe("p");
    expect(labelSyllable("รส").final).toBe("t");
    expect(labelSyllable("กาช").final).toBe("t");
    expect(labelSyllable("ซอส").final).toBe("t");
    expect(labelSyllable("ชีส").nasalFinal).toBe(false);
  });

  it("glide finals ย ว are oral", () => {
    expect(shape("ข้าว")).toBe("kʰ.อา.w");
    expect(shape("แก้ว")).toBe("k.แอ.w");
    expect(shape("ลอย")).toBe("l.ออ.j");
    expect(labelWord("ข้าว").nasal).toBe(false);
  });

  it("closed อัว is written with ว only: ขวด, ช่วย, กล้วย, ก๊วย (never a ว-cluster)", () => {
    expect(shape("ขวด")).toBe("kʰ.อัว.t");
    expect(shape("ช่วย")).toBe("tɕʰ.อัว.j");
    expect(shape("กล้วย")).toBe("kl.อัว.j");
    expect(shape("ก๊วย")).toBe("k.อัว.j");
    expect(shape("ตัว")).toBe("t.อัว.none");
    expect(shape("ห่วง")).toBe("h.อัว.ng");
  });

  it("true clusters with ร ล ว, and ว-clusters before a written vowel", () => {
    expect(shape("กว่า")).toBe("kw.อา.none");
    expect(shape("ขวา")).toBe("kʰw.อา.none");
    expect(shape("ความ")).toBe("kʰw.อา.m");
    expect(shape("กร้า")).toBe("kr.อา.none");
    expect(shape("ประ")).toBe("pr.อะ.none");
    expect(shape("กรด")).toBe("kr.โอะ.t");
    expect(shape("เปล่า")).toBe("pl.เอา.none");
    expect(shape("เกลือ")).toBe("kl.เอือ.none");
    expect(shape("แปล")).toBe("pl.แอ.none");
    expect(shape("ตรวจ")).toBe("tr.อัว.t");
    expect(shape("ฟรี")).toBe("fr.อี.none"); // loanword cluster
  });

  it("false clusters: ร is silent after จ ซ ศ ส, and ทร sounds ซ", () => {
    expect(shape("จริง")).toBe("tɕ.อิ.ng");
    expect(shape("สร้าง")).toBe("s.อา.ng");
    expect(shape("ศรี")).toBe("s.อี.none");
    expect(shape("ทราย")).toBe("s.อา.j");
    expect(labelWord("ทราย").nasal).toBe(false);
  });

  it("leading ห and อ give the sound of the second consonant", () => {
    expect(shape("หนู")).toBe("n.อู.none");
    expect(shape("หงาย")).toBe("ŋ.อา.j");
    expect(shape("หลับ")).toBe("l.อะ.p");
    expect(shape("หวาน")).toBe("w.อา.n");
    expect(shape("หรือ")).toBe("r.อือ.none");
    expect(shape("หยด")).toBe("j.โอะ.t");
    expect(shape("อยู่")).toBe("j.อู.none");
    expect(shape("เหล้า")).toBe("l.เอา.none");
    expect(shape("หมด")).toBe("m.โอะ.t");
    // ห as a real initial (no leading reading possible)
    expect(shape("ห่ม")).toBe("h.โอะ.m");
    expect(shape("หอย")).toBe("h.ออ.j");
    expect(shape("ให้")).toBe("h.ใอ.none");
  });

  it("ญ: /j/ in Standard Thai but nasal /ɲ/ in Isan and Northern Thai → flagged nasal (conservative)", () => {
    const l = labelSyllable("หญ้า");
    expect(l.initial.sound).toBe("j");
    expect(l.nasalInitial).toBe(false);
    expect(l.dialectNasal).toBe(true);
    expect(l.nasal).toBe(true);
    expect(labelWord("ใหญ่").nasal).toBe(true);
    expect(labelWord("หญ้า").dialectNasal).toBe(true);
  });

  it("อ as initial is a glottal stop (not a pressure consonant); อ after a consonant is the vowel ออ", () => {
    expect(labelSyllable("อา").initial).toMatchObject({ sound: "ʔ", pressure: "glottal" });
    expect(shape("ออ")).toBe("ʔ.ออ.none");
    expect(shape("พ่อ")).toBe("pʰ.ออ.none");
    expect(shape("ชอบ")).toBe("tɕʰ.ออ.p");
  });

  it("the other vowel spellings", () => {
    expect(shape("เกาะ")).toBe("k.เอาะ.none");
    expect(shape("โต๊ะ")).toBe("t.โอะ.none");
    expect(shape("โต")).toBe("t.โอ.none");
    expect(shape("เสือ")).toBe("s.เอือ.none");
    expect(shape("เชือก")).toBe("tɕʰ.เอือ.k");
    expect(shape("เสีย")).toBe("s.เอีย.none");
    expect(shape("เขียว")).toBe("kʰ.เอีย.w");
    expect(shape("เดิน")).toBe("d.เออ.n");
    expect(shape("เธอ")).toBe("tʰ.เออ.none");
    expect(shape("เลย")).toBe("l.เออ.j");
    expect(shape("เล็ก")).toBe("l.เอะ.k");
    expect(shape("เลข")).toBe("l.เอ.k");
    expect(shape("แข็ง")).toBe("kʰ.แอะ.ng");
    expect(shape("แพะ")).toBe("pʰ.แอะ.none");
    expect(shape("ซื้อ")).toBe("s.อือ.none");
    expect(shape("ปีก")).toBe("p.อี.k");
    expect(shape("ซุป")).toBe("s.อุ.p");
    expect(shape("ใส่")).toBe("s.ใอ.none");
    expect(shape("ก็")).toBe("k.เอาะ.none");
    expect(shape("ล็อก")).toBe("l.เอาะ.k");
    expect(shape("ตะ")).toBe("t.อะ.none");
  });

  it("ร with no vowel reads ออน (พร, ละคร); รร reads อัน or อะ + final (ธรรม)", () => {
    expect(shape("พร")).toBe("pʰ.ออ.n");
    expect(labelWord("ละ-คร").nasal).toBe(true);
    expect(shape("สรร")).toBe("s.อะ.n");
    expect(shape("ธรรม")).toBe("tʰ.อะ.m");
  });

  it("a lone consonant has the implicit vowel อะ (orthographic split ต-ลาด)", () => {
    const l = labelSyllable("ต");
    expect(l.vowel).toBe("อะ");
    expect(l.implicitVowel).toBe(true);
    expect(labelWord("ต-ลาด").nasal).toBe(false);
  });

  it("phinthu ฺ marks an isolated consonant sound with no vowel", () => {
    const l = labelSyllable("ปฺ");
    expect(l.vowel).toBe("none");
    expect(l.vowelClass).toBe("none");
    expect(l.nasal).toBe(false);
    expect(labelWord("สฺ-สฺ-สฺ").syllables).toHaveLength(3);
  });

  it("decomposed อำ (ํ + า) is read like ำ", () => {
    expect(labelSyllable("คํา").vowel).toBe("อำ");
    expect(labelSyllable("น้ํา").nasalVowel).toBe(true);
  });
});

describe("การันต์ ์ silences its consonant", () => {
  it("ชอล์ก reads ชอก (oral), ฟิล์ม reads ฟิม (nasal ม stays)", () => {
    expect(shape("ชอล์ก")).toBe("tɕʰ.ออ.k");
    expect(labelWord("ชอล์ก").nasal).toBe(false);
    expect(shape("ฟิล์ม")).toBe("f.อิ.m");
    expect(labelWord("ฟิล์ม").nasal).toBe(true);
  });

  it("a silenced ร or ล after a final also silences the letter before it (จันทร์, ศาสตร์, ลักษณ์)", () => {
    expect(shape("จันทร์")).toBe("tɕ.อะ.n");
    expect(shape("ศาสตร์")).toBe("s.อา.t");
    expect(shape("ลักษณ์")).toBe("l.อะ.k");
  });

  it("a vowel under the silenced letter goes with it (ศักดิ์, พันธุ์, สิทธิ์)", () => {
    expect(shape("ศักดิ์")).toBe("s.อะ.k");
    expect(shape("พันธุ์")).toBe("pʰ.อะ.n");
    expect(shape("สิทธิ์")).toBe("s.อิ.t");
  });

  it("silenced nasal letters do not count: ไมล์ keeps ม but drops ล", () => {
    expect(shape("ไมล์")).toBe("m.ไอ.none");
    expect(shape("เสาร์")).toBe("s.เอา.none");
  });
});

describe("pressure classes of initial consonants", () => {
  it("brief core ป ต ก ส ช ฟ are high-pressure obstruents", () => {
    for (const c of ["ป", "ต", "ก", "ส", "ช", "ฟ"]) expect(consonantInfo(c).pressure).toBe("high");
  });

  it("aspirated and voiced plosives, affricates and the other fricatives are also oral pressure consonants", () => {
    for (const c of ["พ", "ผ", "ภ", "ท", "ถ", "ธ", "ค", "ข", "ฆ", "บ", "ด", "จ", "ฉ", "ซ", "ศ", "ษ", "ฝ"]) {
      expect(consonantInfo(c).pressure).toBe("high");
    }
    expect(consonantInfo("บ")).toMatchObject({ voiced: true, aspirated: false, manner: "plosive" });
    expect(consonantInfo("พ")).toMatchObject({ voiced: false, aspirated: true, manner: "plosive" });
    expect(consonantInfo("ช")).toMatchObject({ manner: "affricate", aspirated: true });
    expect(consonantInfo("ฝ")).toMatchObject({ manner: "fricative", sound: "f" });
  });

  it("ย ว ล ร ห are low pressure; ม น ง ณ are nasal; อ is glottal", () => {
    for (const c of ["ย", "ว", "ล", "ร", "ห", "ฬ", "ฮ"]) expect(consonantInfo(c).pressure).toBe("low");
    for (const c of ["ม", "น", "ง", "ณ"]) expect(consonantInfo(c).pressure).toBe("nasal");
    expect(consonantInfo("อ").pressure).toBe("glottal");
  });

  it("the syllable's pressure class comes from the sounding initial (ห นำ → second consonant)", () => {
    expect(labelSyllable("หมา").initial.pressure).toBe("nasal");
    expect(labelSyllable("หลาด").initial.pressure).toBe("low");
    expect(labelSyllable("ปลา").initial.pressure).toBe("high");
  });
});

describe("splitting and errors", () => {
  it("splits on hyphens and keeps the order", () => {
    expect(splitSyllables("ตะ-หลาด")).toEqual(["ตะ", "หลาด"]);
    expect(splitSyllables(" ปู - ไป ")).toEqual(["ปู", "ไป"]);
    expect(labelWord(["ปลา", "ทอง"]).nasal).toBe(true);
  });

  it("does not guess general word segmentation: an unsplit two-syllable spelling is rejected", () => {
    expect(() => labelSyllable("ตลาด")).toThrow(ThaiSyllableError);
    expect(() => labelSyllable("")).toThrow(ThaiSyllableError);
    expect(() => labelSyllable("pa")).toThrow(ThaiSyllableError);
    expect(() => labelSyllable("ฤดู")).toThrow(ThaiSyllableError);
    expect(() => labelWord("ปา--ปา")).toThrow(ThaiSyllableError);
  });

  it("error messages name the syllable and how to fix it (therapist-facing Thai)", () => {
    try {
      labelSyllable("ตลาด");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ThaiSyllableError);
      expect((e as Error).message).toContain("ตลาด");
      expect((e as Error).message).toContain("ตะ-หลาด");
    }
  });
});
