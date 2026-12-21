// Anything that can be silenced, e.g. an OscillatorNode or an AudioBufferSourceNode
export interface ToneHandle {
  stop(when?: number): void;
}

// One way of making a note sound. PlaybackEngine only needs play()
export interface Instrument {
  initialize?(audioContext: AudioContext): Promise<void>;
  play(audioContext: AudioContext, frequency: number, startTime: number, duration: number): ToneHandle;
}

export interface SynthOptions {
  partials: number[]; // gain of each harmonic, partials[0] is the fundamental
  cutoff: number; // low-pass filter cutoff in Hz
  attack: number; // seconds
  release: number; // seconds
  waveform: OscillatorType;
  vibratoEnabled: boolean;
  vibratoSpeed: number; // cycles per second
  vibratoDepth: number; // relative frequency depth
  vibratoDelay: number; // seconds before vibrato starts
}

// Additive synthesis: one oscillator per harmonic, mixed, then shaped by a filter and an envelope
export class SynthInstrument implements Instrument {
  constructor(private readonly optionsSource: SynthOptions | (() => SynthOptions)) {}

  play(audioContext: AudioContext, frequency: number, startTime: number, duration: number): ToneHandle {
    const options = typeof this.optionsSource === "function"
      ? this.optionsSource()
      : this.optionsSource;
    const masterGain = audioContext.createGain();
    const filter = audioContext.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(options.cutoff, startTime);
    filter.connect(masterGain);
    masterGain.connect(audioContext.destination);
    const stopTime = startTime + duration;
    // sum up the harmonics and calculate a peak gain to avoid sound cracks
    const totalAmp = options.partials.reduce((sum, amp) => sum + Math.max(0, amp), 0) || 1;
    const safePeakGain = 0.25 / totalAmp;
    // attack: cut short if the note is shorter than the attack
    const attackEnd = Math.min(startTime + options.attack, stopTime);
    masterGain.gain.setValueAtTime(0.0001, startTime);
    masterGain.gain.exponentialRampToValueAtTime(safePeakGain, attackEnd);
    // manage notes that's shorter than attack + release
    const releaseStart = Math.max(attackEnd, stopTime - options.release);
    // release
    masterGain.gain.setValueAtTime(safePeakGain, releaseStart);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, stopTime);
    const oscillators: OscillatorNode[] = [];
    const vibratoOsc = options.vibratoEnabled ? audioContext.createOscillator() : null;
    if (vibratoOsc) {
      // vibrato: one LFO shared by all partials, started and stopped once
      vibratoOsc.type = "sine";
      vibratoOsc.frequency.setValueAtTime(options.vibratoSpeed, startTime);
      vibratoOsc.start(startTime);
      vibratoOsc.stop(stopTime);
      oscillators.push(vibratoOsc);
    }
    // add layers of harmonics
    for (let i = 0; i < options.partials.length; i++) {
      const partialAmp = options.partials[i];
      if (partialAmp <= 0) {
        continue;
      }
      // make the oscillator
      const osc = audioContext.createOscillator();
      osc.type = options.waveform;
      osc.frequency.setValueAtTime(frequency * (i + 1), startTime); // different octaves
      // control the volume
      const partialGain = audioContext.createGain();
      partialGain.gain.setValueAtTime(partialAmp, startTime);
      osc.connect(partialGain);
      partialGain.connect(filter);
      osc.start(startTime);
      osc.stop(stopTime);
      if (vibratoOsc) {
        // vibrato depth is relative to each partial's pitch and fades in after the delay
        const vibratoDepth = audioContext.createGain();
        const vibratoStart = Math.min(startTime + options.vibratoDelay, stopTime);
        const vibratoReady = Math.min(vibratoStart + 0.25, stopTime);
        vibratoDepth.gain.setValueAtTime(0, startTime);
        vibratoDepth.gain.setValueAtTime(0, vibratoStart);
        vibratoDepth.gain.linearRampToValueAtTime(
          frequency * (i + 1) * options.vibratoDepth,
          vibratoReady,
        );
        vibratoOsc.connect(vibratoDepth);
        vibratoDepth.connect(osc.frequency);
      }
      // disconnect the note's nodes when it ends, otherwise they stay connected to the destination forever
      osc.onended = () => {
        filter.disconnect();
        masterGain.disconnect();
      };
      oscillators.push(osc);
    }
    return {
      stop: (when = audioContext.currentTime) => {
        for (const osc of oscillators) {
          osc.stop(when);
        }
      },
    };
  }
}

export interface SampleSpec {
  frequency: number; // the pitch the recording was made at
  url: string;
}

// Sampled instrument: load recordings, then pitch-shift the nearest one to the requested frequency
export class SampleInstrument implements Instrument {
  private readonly buffers: AudioBuffer[] = [];

  constructor(private readonly samples: SampleSpec[]) {}

  async load(audioContext: AudioContext): Promise<void> {
    throw new Error("SampleInstrument.load is not implemented yet");
  }

  play(audioContext: AudioContext, frequency: number, startTime: number, duration: number): ToneHandle {
    throw new Error("SampleInstrument.play is not implemented yet");
  }
}
