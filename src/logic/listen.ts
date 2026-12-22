import { CALL_WORDS, type FriendId } from "../data/callWords";

/**
 * "ฟังแล้วแตะ" — the bunny says a word, the child taps the picture heard. It listens to nothing and judges no speech:
 * it is the game for days when the device cannot measure (decision 9). Another picture just plays the word again,
 * and after two of them the right picture is pointed out, so every word ends well. No count of other taps is kept.
 */
export interface ListenWord {
  id: FriendId;
  word: string;
}

export const LISTEN_WORDS: readonly ListenWord[] = CALL_WORDS.map(({ id, word }) => ({ id, word }));
export const LISTEN_ROUNDS = 6;
export const LISTEN_CHOICES = 3;
/** The found picture stays this long before the next word. */
export const FOUND_MS = 1800;
const HELP_AFTER = 2;

/** say = the word is playing (tapping is already fine) · pick = waiting for a tap · found = the right picture. */
export type ListenPhase = "say" | "pick" | "found" | "done";

export interface ListenView {
  phase: ListenPhase;
  word: ListenWord;
  choices: readonly ListenWord[];
  /** 0-based word number, words in all, and words found. */
  index: number;
  total: number;
  found: number;
  /** The word is playing again because another picture was tapped. */
  again: boolean;
  /** Point at the right picture. */
  help: boolean;
  /** Changes every time the word should be said. */
  sayId: number;
  practiceMs: number;
  done: boolean;
}

export class ListenGame {
  private phase: ListenPhase = "say";
  private index = 0;
  private word!: ListenWord;
  private choices: ListenWord[] = [];
  private others = 0;
  private sayId = 0;
  private foundFor = 0;
  private practiceMs = 0;
  private readonly rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
    this.deal();
  }

  /** The voice (or, without one, the mouth) has finished saying the word. */
  spoken(sayId: number): void {
    if (this.phase === "say" && sayId === this.sayId) this.phase = "pick";
  }

  sayAgain(): void {
    if (this.phase === "pick" || this.phase === "say") this.say();
  }

  tap(id: FriendId): void {
    if (this.phase !== "say" && this.phase !== "pick") return;
    if (id === this.word.id) {
      this.phase = "found";
      this.foundFor = 0;
      return;
    }
    this.others += 1;
    this.say();
  }

  tick(dtMs: number): void {
    if (this.phase === "done") return;
    this.practiceMs += dtMs;
    if (this.phase !== "found") return;
    this.foundFor += dtMs;
    if (this.foundFor < FOUND_MS) return;
    this.index += 1;
    if (this.index >= LISTEN_ROUNDS) this.phase = "done";
    else this.deal();
  }

  /** Pause: the word is said again when play goes on. */
  interrupt(): void {
    if (this.phase === "say" || this.phase === "pick") this.say();
  }

  view(): ListenView {
    const done = this.phase === "done";
    return {
      phase: this.phase,
      word: this.word,
      choices: this.choices,
      index: Math.min(this.index, LISTEN_ROUNDS - 1),
      total: LISTEN_ROUNDS,
      found: this.index + (this.phase === "found" ? 1 : 0),
      again: this.others > 0,
      help: this.others >= HELP_AFTER,
      sayId: this.sayId,
      practiceMs: this.practiceMs,
      done,
    };
  }

  private say(): void {
    this.phase = "say";
    this.sayId += 1;
  }

  private shuffled(list: readonly ListenWord[]): ListenWord[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  private deal(): void {
    const before = this.word;
    this.word = this.shuffled(LISTEN_WORDS.filter((w) => w !== before))[0];
    const rest = this.shuffled(LISTEN_WORDS.filter((w) => w !== this.word)).slice(0, LISTEN_CHOICES - 1);
    this.choices = this.shuffled([this.word, ...rest]);
    this.others = 0;
    this.say();
  }
}
