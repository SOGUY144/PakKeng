import { SampleReader } from "./sampleBuffer";
import { PROCESSOR_DEFAULTS, SignalProcessor, type SignalFrame } from "./SignalProcessor";
import type { SignalSource } from "./types";

/**
 * What a game loop does with the signal each animation frame: take every sample that arrived since the previous
 * frame (exactly once), then build the frame. The frame's `samples` carry them to the segmenter.
 * One per game screen; reset() on pause / restart so a backlog never counts.
 */
export class LivePipeline {
  private reader = new SampleReader();
  private processor: SignalProcessor;

  constructor(opts: Partial<typeof PROCESSOR_DEFAULTS> = {}) {
    this.processor = new SignalProcessor(opts);
  }

  step(src: SignalSource, now: number): SignalFrame {
    const fresh = this.reader.read(src);
    return this.processor.step(src.latest(), src.connection(), now, fresh);
  }

  /** Samples lost because the loop fell more than a ring behind (diagnostics; stays 0 in normal play). */
  missed(): number {
    return this.reader.missed;
  }

  reset(): void {
    this.processor.reset();
    this.reader.reset();
  }
}
