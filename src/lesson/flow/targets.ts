/**
 * Target matching for Thai words: a dropped ล/ร in a consonant cluster is the SAME target (brief 4.5).
 * Everyday Thai says ปลา as ปา, ครู as คู, กล้วย as ก้วย — a child is never failed for that.
 *
 * This is text matching on what an adult reports the child said ("heard as"), never speech recognition.
 * The cluster rule is a heuristic over Thai spelling (prototype default). Known limits:
 * - Words like พลัง (/pha.lang/) or กรุณา (/ka.ru.naa/) look like clusters in writing but are not. The heuristic is
 *   lenient there (it accepts พัง for พลัง); the word bank (#7) can list the accepted forms per item
 *   (LessonItemRef.clusterFreeForms) and that list then replaces the heuristic.
 * - Only ล and ร are dropped. ว clusters (ขวา → ขา) are not covered: that makes another word.
 */

/** Consonants that form a true cluster with ร: ก ข ค ต ป พ + loanword บ ด ฟ. (ทร reads as ซ; จร ศร สร ซร have a silent ร.) */
const R_BASES = new Set(["ก", "ข", "ค", "ต", "ป", "พ", "บ", "ด", "ฟ"]);
/** Consonants that form a true cluster with ล: ก ข ค ป พ ผ + loanword บ ฟ. (ตล is never a cluster: ตลาด = /ta.laat/.) */
const L_BASES = new Set(["ก", "ข", "ค", "ป", "พ", "ผ", "บ", "ฟ"]);

const LEADING_VOWELS = new Set(["เ", "แ", "โ", "ใ", "ไ"]);
/** Thai code points by number: combining marks and zero-width characters are invisible in source. */
const code = (ch: string): number => ch.codePointAt(0) ?? 0;
const THANTHAKHAT = String.fromCodePoint(0x0e4c); // the letter under it is silent
const NIKHAHIT = String.fromCodePoint(0x0e4d);
const SARA_AA = String.fromCodePoint(0x0e32);
const SARA_AM = String.fromCodePoint(0x0e33);
const ZERO_WIDTH = new Set([0x200b, 0x200c, 0x200d, 0xfeff]);
const RO = "ร";
const LO = "ล";

/** ก (U+0E01) to ฮ (U+0E2E). */
const isThaiConsonant = (ch: string): boolean => code(ch) >= 0x0e01 && code(ch) <= 0x0e2e;
/** Vowel signs after/above/below the consonant (U+0E30–0E3A, U+0E45), mai taikhu and tone marks (U+0E47–0E4B): the syllable continues. */
const isFollowingMark = (ch: string): boolean => {
  const c = code(ch);
  return (c >= 0x0e30 && c <= 0x0e3a) || (c >= 0x0e47 && c <= 0x0e4b) || c === 0x0e45;
};

/** Drop spaces and zero-width characters, unify the split sara am (nikhahit + sara aa → sara am), NFC. */
export function normalizeThai(text: string): string {
  const kept = [...text.normalize("NFC")].filter((ch) => ch.trim().length > 0 && !ZERO_WIDTH.has(code(ch)));
  return kept.join("").split(NIKHAHIT + SARA_AA).join(SARA_AM);
}

/** Index of every liquid (ร/ล) that is the second consonant of a droppable cluster. */
function droppableLiquids(word: string): number[] {
  const chars = [...word];
  const out: number[] = [];
  for (let i = 0; i + 1 < chars.length; i++) {
    const base = chars[i];
    const liquid = chars[i + 1];
    const bases = liquid === RO ? R_BASES : liquid === LO ? L_BASES : null;
    if (!bases || !bases.has(base)) continue;
    const after = chars[i + 2];
    if (after === THANTHAKHAT) continue; // silent letter, nothing is said
    if (liquid === RO && after === RO) continue; // รร (ร หัน) is a vowel
    const ledByVowel = i > 0 && LEADING_VOWELS.has(chars[i - 1]);
    if (ledByVowel) {
      // เปล่า, ไกล, แปรง: the vowel was written before the cluster, so the liquid cannot be a final consonant
      out.push(i + 1);
      i += 1;
      continue;
    }
    if (after === undefined) continue; // ผล, พร: the liquid is the final consonant (/n/)
    if (isFollowingMark(after) || isThaiConsonant(after)) {
      // ปลา, กล้วย, ประตู (vowel/tone after the liquid) · ตรง, กลม, ปลอม (closed syllable with an inherent vowel or อ)
      out.push(i + 1);
      i += 1;
    }
    // anything else (a leading vowel of the next syllable, as in ผลไม้): the liquid closes the syllable
  }
  return out;
}

/** True when the written word has at least one ล/ร cluster that everyday speech may drop. */
export function hasDroppableCluster(word: string): boolean {
  return droppableLiquids(normalizeThai(word)).length > 0;
}

/** The word with every droppable ล/ร removed: ปลา → ปา, ประแปรง → ปะแปง. Other words are returned unchanged. */
export function clusterFreeForm(word: string): string {
  const norm = normalizeThai(word);
  const drop = new Set(droppableLiquids(norm));
  if (drop.size === 0) return norm;
  const chars = [...norm];
  // a dropped ร after ป in ประ leaves ปะ: the written vowel stays, only the liquid goes
  return chars.filter((_, i) => !drop.has(i)).join("");
}

/** Comparison key: two spellings with the same key are the same target. */
export function targetKey(word: string): string {
  return clusterFreeForm(word);
}

/**
 * Is what the child said (as reported by an adult) the same target as the word?
 * `explicitForms` (from the word bank) replaces the heuristic: then only the word itself and those forms match.
 * Without it the match is symmetric (both sides lose their droppable ล/ร), so a target ปา also accepts ปลา — lenient
 * on purpose: the rule only ever forgives a cluster, it never fails one.
 */
export function sameTarget(target: string, heard: string, explicitForms?: readonly string[]): boolean {
  const h = normalizeThai(heard);
  if (h.length === 0) return false;
  const t = normalizeThai(target);
  if (explicitForms) return h === t || explicitForms.some((f) => normalizeThai(f) === h);
  return targetKey(t) === targetKey(h);
}

/**
 * Choices a parent can tap for "น้องพูดว่า…": the word and its cluster-less form (both count as like the example).
 * Partial drops of two-cluster words are still accepted by sameTarget(); they are not offered as extra buttons.
 */
export function parentHeardOptions(word: string, explicitForms?: readonly string[]): string[] {
  const w = normalizeThai(word);
  const forms = explicitForms ? explicitForms.map(normalizeThai) : [clusterFreeForm(w)];
  return [...new Set([w, ...forms.filter((f) => f.length > 0)])];
}
