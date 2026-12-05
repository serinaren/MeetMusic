export interface PlaybackStep {
  start: number;
  length: number;
  frequencies: number[];
}

export type EngineState = "stopped" | "playing" | "paused";

export class PlaybackEngine {
  private audioContext: AudioContext | null = null;
  private state: EngineState = "stopped";
  private index = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;
  private readonly lookaheadSeconds = 0.1;
  private readonly tickMs = 25;

  constructor(
    private readonly steps: PlaybackStep[],
    private bpm: number,
    private readonly onStep: (index: number) => void,
  ) {}

  start(): void {
    throw new Error("TODO: start");
  }

  resume(): void {
    throw new Error("TODO: resume");
  }

  pause(): void {
    throw new Error("TODO: pause");
  }

  stop(): void {
    throw new Error("TODO: stop");
  }

  setBpm(newBpm: number): void {
    throw new Error("TODO: setBpm");
  }

  private scheduler(): void {
    throw new Error("TODO: scheduler");
  }
}
