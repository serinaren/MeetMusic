class ManualSynthProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.vibratoPhase = 0;
    this.lastSample = 0;
    this.note = null;
    this.stopped = false;

    this.port.onmessage = (event) => {
      if (event.data?.type === "stop") {
        this.note = null;
        this.stopped = true;
        return;
      }

      this.note = event.data.note;
      this.phase = 0;
      this.vibratoPhase = 0;
      this.lastSample = 0;
      this.stopped = false;
    };
  }

  process(inputs, outputs) {
    const output = outputs[0][0];
    if (this.stopped || !this.note) {
      output.fill(0);
      return !this.stopped;
    }

    const {
      frequency,
      startTime,
      duration,
      partials,
      cutoff,
      attack,
      release,
      waveform,
      vibratoEnabled,
      vibratoSpeed,
      vibratoDepth,
      vibratoDelay,
    } = this.note;

    const dt = 1 / sampleRate; // delta time, about 0.0000226 sec per sample

    // sum up the harmonics and calculate a peak gain to avoid sound cracks
    const totalAmp = partials.reduce((sum, amp) => sum + Math.max(0, amp), 0) || 1;
    const peakGain = 0.25 / totalAmp;

    // convert cutoff to alpha (0 ~ 1)
    const rc = 1 / (2 * Math.PI * cutoff);
    const alpha = dt / (rc + dt);
    let finished = false;

    for (let i = 0; i < output.length; i++) {
      const sampleTime = currentTime + i * dt;
      if (sampleTime < startTime) {
        output[i] = 0;
        continue;
      }

      const elapsed = sampleTime - startTime;
      // if finished the note, be silent
      if (elapsed >= duration) {
        output[i] = 0;
        finished = true;
        continue;
      }

      // calculate frequency with vibrato, faded in after the selected delay
      const vibratoFade = vibratoEnabled
        ? Math.max(0, Math.min(1, (elapsed - vibratoDelay) / 0.25))
        : 0;
      const lfo = Math.sin(2 * Math.PI * this.vibratoPhase);
      const currentFreq = frequency * (1 + lfo * vibratoDepth * vibratoFade);

      // add all the harmonics, find the wave height
      let rawSample = 0;
      for (let k = 0; k < partials.length; k++) {
        const amp = partials[k];
        if (amp <= 0) continue;

        // the current phase of the (k + 1)th harmonic (0 ~ 1)
        const partialPhase = (this.phase * (k + 1)) % 1;

        let wave;
        if (waveform === "triangle") {
          wave = 2 * Math.abs(2 * partialPhase - 1) - 1;
        } else if (waveform === "square") {
          wave = partialPhase < 0.5 ? 1 : -1;
        } else if (waveform === "sawtooth") {
          wave = 2 * partialPhase - 1;
        } else {
          wave = Math.sin(2 * Math.PI * partialPhase);
        }
        rawSample += wave * amp;
      }

      // smoothing using low-pass filter (removing harsh high frequencies from the sawtooth wave)
      this.lastSample += alpha * (rawSample - this.lastSample);
      
      // calculate volume envelope, fade in attack, fade out release
      let envelope = 1;
      if (elapsed < attack) {
        envelope = elapsed / Math.max(attack, 0.001);
      } else if (elapsed > duration - release) {
        envelope = Math.max(0, (duration - elapsed) / Math.max(release, 0.001));
      }

      // final wave point
      output[i] = this.lastSample * peakGain * envelope;

      // update time and phase, prepare for the next one
      this.phase = (this.phase + currentFreq * dt) % 1;
      this.vibratoPhase = (this.vibratoPhase + vibratoSpeed * dt) % 1;
    }

    if (finished) {
      this.note = null;
      this.port.postMessage({ type: "finished" });
      return false;
    }

    return true;
  }
}

registerProcessor("manual-synth", ManualSynthProcessor);