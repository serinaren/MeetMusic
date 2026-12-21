import type { Instrument, ToneHandle } from "./SoundPlayer";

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
  private announcedIndex = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;
  private readonly lookaheadSeconds = 0.1;
  private readonly tickMs = 25;
  private tones: ToneHandle[] = [];
  private scheduled: {index: number; start: number; end: number}[] = [];

  constructor(
    private readonly steps: PlaybackStep[],
    private bpm: number,
    private readonly onStep: (index: number) => void,
    private instrument: Instrument,
    private onStop: () => void,
  ) {}

  async start(): Promise<void> {
    if (this.state === "playing" || this.steps.length === 0){
      return;
    }
    if (!this.audioContext){
      this.audioContext = new AudioContext();
    }
    this.state = "playing";
    try {
      await this.audioContext.resume();
      await this.instrument.initialize?.(this.audioContext);
    } catch (error) {
      this.state = "stopped";
      this.onStop();
      throw error;
    }
    if (this.state !== "playing"){
      return
    }
    this.nextNoteTime = this.audioContext.currentTime + 0.05;
    this.timerId = window.setInterval(() => this.scheduler(), this.tickMs);
    this.scheduler();
  }

  async resume(): Promise<void> {
    if (this.state !== "paused" || !this.audioContext){
      return;
    }
    this.state = "playing";
    try {
      await this.audioContext.resume();
      await this.instrument.initialize?.(this.audioContext);
    } catch (error) {
      this.state = "paused";
      throw error;
    }
    if (this.state !== "playing") {
      return;
    }
    this.nextNoteTime = this.audioContext.currentTime + 0.05;
    this.timerId = window.setInterval(() => this.scheduler(), this.tickMs);
  }

  setInstrument(instrument: Instrument): void {
    if (this.state === "playing") {
      this.pause();
    }
    this.instrument = instrument;
  }

  pause(): void {
    if (this.state !== "playing"){
      return;
    }
    if(this.audioContext){
      const now = this.audioContext.currentTime;
      const found = this.scheduled.find((step) => step.end > now);
      if (found){
        this.index = found.index;
      }
    }
    this.silence();
    this.state = "paused";
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  reset(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.silence();
    this.state = "stopped";
    this.index = 0;
    this.onStep(0);
    this.onStop();
  }

  seek(index: number): void {
    this.silence();
    this.index = Math.max(0, Math.min(index, this.steps.length - 1));
    if (this.state === "playing" && this.audioContext){
      this.nextNoteTime = this.audioContext.currentTime + 0.05;
    }
    this.onStep(this.index)
  }

  private silence(): void {
    for (const tone of this.tones){
      tone.stop();
    }
    this.tones = [];
    this.scheduled = [];
    this.announcedIndex = 0;
  }

  get currentBpm(): number {
    return this.bpm;
  }

  setBpm(newBpm: number): void {
    if (newBpm > 0){
      this.bpm = newBpm;
    }
  }
  // called by setInterval every 25ms to put notes in scheduled
  private scheduler(): void {
    if (this.state !== "playing" || !this.audioContext){
      return;
    }
    // make the cursor move only when the start time for the note is now. Moving it when putting in the notes in scheduled will be 0.1 sec early
    while (this.announcedIndex < this.scheduled.length && this.scheduled[this.announcedIndex].start <= this.audioContext.currentTime){
      this.onStep(this.scheduled[this.announcedIndex].index);
      this.announcedIndex++;
    }
    // if there's a note that's in the next 0.1 sec, put it in scheduled
    while (this.index < this.steps.length && this.nextNoteTime < this.audioContext.currentTime + this.lookaheadSeconds){
      const step = this.steps[this.index];
      const wholeNoteSeconds = 240 / this.bpm; // quarter note: 60/bpm, whole note = 4 quarter notes = 4 * 60 / bpm
      const durationSeconds = step.length * wholeNoteSeconds;
      // If the scheduler fell behind skip notes whose time has passed
      // instead of shifting the rest of the song later. The skipped step is still recorded so the cursor catches up.
      if (this.nextNoteTime >= this.audioContext.currentTime){
        for (const freq of step.frequencies){
          this.tones.push(this.instrument.play(this.audioContext, freq, this.nextNoteTime, durationSeconds));
        }
      }
      this.scheduled.push({index: this.index, start: this.nextNoteTime, end: this.nextNoteTime + durationSeconds});
      // calculate nextNoteTime
      if (this.index + 1 < this.steps.length){
        const stepInterval = (this.steps[this.index + 1].start - step.start) * wholeNoteSeconds; // if there's a rest after the note
        this.nextNoteTime += stepInterval;
      }
      else{
        this.nextNoteTime += durationSeconds;
      }
      this.index++;
    }
    // song finished
    if (this.index >= this.steps.length && this.audioContext.currentTime >= this.nextNoteTime){
      this.reset();
    }
  }
}
