import Soundfont from "soundfont-player";
import type { Instrument, ToneHandle } from "../core/SoundPlayer";

export interface SampleInstrumentOption {
  name: string;
  label: string;
}

export const SAMPLE_INSTRUMENTS: SampleInstrumentOption[] = [
  { name: "acoustic_grand_piano", label: "Piano" },
  { name: "violin", label: "Violin" },
  { name: "cello", label: "Cello" },
  { name: "flute", label: "Flute" },
  { name: "clarinet", label: "Clarinet" },
  { name: "oboe", label: "Oboe" },
  { name: "trumpet", label: "Trumpet" },
  { name: "acoustic_bass", label: "Bass" },
  { name: "acoustic_guitar_nylon", label: "Guitar" },
];

type LoadedInstrument = Awaited<ReturnType<typeof Soundfont.instrument>>;

const loadedInstruments = new WeakMap<
  AudioContext,
  Map<string, Promise<LoadedInstrument>>
>();

export class SampleInstrument implements Instrument {
  private player: LoadedInstrument | null = null;

  constructor(private readonly name: string) {}

  initialize(audioContext: AudioContext): Promise<void> {
    let contextInstruments = loadedInstruments.get(audioContext);
    if (!contextInstruments) {
      contextInstruments = new Map();
      loadedInstruments.set(audioContext, contextInstruments);
    }

    let loading = contextInstruments.get(this.name);
    if (!loading) {
      loading = Soundfont.instrument(audioContext, this.name, {
        soundfont: "MusyngKite",
        gain: 1.8,
      });
      contextInstruments.set(this.name, loading);
    }

    return loading.then((player) => {
      this.player = player;
    });
  }

  play(audioContext: AudioContext, frequency: number, startTime: number, duration: number): ToneHandle {
    if (!this.player) {
      throw new Error(`Sample instrument "${this.name}" has not finished loading.`);
    }

    const midi = 69 + 12 * Math.log2(frequency / 440);
    const note = this.player.play(midi, startTime, {
      duration,
      gain: 1,
    });

    return {
      stop: (when = audioContext.currentTime) => note.stop(when),
    };
  }
}
