declare module "soundfont-player" {
  export interface SamplePlayerNode {
    stop(when?: number): void;
  }

  export interface SamplePlayer {
    play(
      note: number | string,
      when?: number,
      options?: {
        duration?: number;
        gain?: number;
      },
    ): SamplePlayerNode;
    stop(when?: number): void;
  }

  export interface InstrumentOptions {
    soundfont?: "MusyngKite" | "FluidR3_GM";
    gain?: number;
  }

  interface Soundfont {
    instrument(
      audioContext: AudioContext,
      name: string,
      options?: InstrumentOptions,
    ): Promise<SamplePlayer>;
  }

  const soundfont: Soundfont;
  export default soundfont;
}
