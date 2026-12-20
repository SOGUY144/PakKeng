import { describe, expect, it } from "vitest";
import doc from "../../../docs/WORDS.md?raw";
import { wordBankTableMarkdown } from "./table";
import { WORD_BANK } from "./wordBank";

describe("docs/WORDS.md review table", () => {
  const start = "<!-- WORD_TABLE:START -->";
  const end = "<!-- WORD_TABLE:END -->";

  it("is exactly the table generated from the bank (the document cannot drift from the code)", () => {
    const a = doc.indexOf(start);
    const b = doc.indexOf(end);
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    expect(doc.slice(a + start.length, b).trim()).toBe(wordBankTableMarkdown().trim());
  });

  it("lists every item once", () => {
    const table = wordBankTableMarkdown();
    for (const w of WORD_BANK) expect(table.split(`\`${w.id}\``).length - 1, w.id).toBe(1);
  });

  it("says it is a prototype that the therapist must review", () => {
    expect(doc).toContain("ต้นแบบเพื่อการวิจัย ไม่ใช่เพื่อการวินิจฉัยหรือรักษา");
    expect(doc).toContain("นักแก้ไขการพูดต้องตรวจทาน");
  });
});
