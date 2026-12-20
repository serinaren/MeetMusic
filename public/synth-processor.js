class ManualSynthProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.vibratoPhase = 0;
    this.lastSample = 0;
    this.elapsed = 0;
    this.note = null;

    this.port.onmessage = (event) => {
      this.note = event.data;
      this.phase = 0;
      this.vibratoPhase = 0;
      this.lastSample = 0;
      this.elapsed = 0;
    };
  }

  process(inputs, outputs) {
    const output = outputs[0][0];
    if (!this.note) return true;
    const { frequency, duration, partials, cutoff, attack, release, vibratoSpeed, vibratoDepth } = this.note;
    const dt = 1 / sampleRate; // delta time, about 0.0000226 sec per sample

    // sum up the harmonics and calculate a peak gain to avoid sound cracks
    const totalAmp = partials.reduce((sum, a) => sum + Math.max(0, a), 0) || 1;
    const peakGain = 0.25 / totalAmp;

    // convert cutoff to alpha (0 ~ 1)
    const rc = 1 / (2 * Math.PI * cutoff);
    const alpha = dt / (rc + dt);

    for (let i = 0; i < output.length; i++) {
      // if finished the note, be silent
      if (this.elapsed >= duration) {
        output[i] = 0;
        continue;
      }

      // 1. 计算揉弦后的实时频率（前 0.25 秒揉弦慢慢介入）
      const vibratoFade = Math.min(1, this.elapsed / 0.25);
      const lfo = Math.sin(2 * Math.PI * this.vibratoPhase);
      const currentFreq = frequency * (1 + lfo * vibratoDepth * vibratoFade);

      // 2. 叠加所有泛音，算出原始波浪高度
      let rawSample = 0;
      for (let k = 0; k < partials.length; k++) {
        const amp = partials[k];
        if (amp <= 0) continue;

        // 第 (k + 1) 倍频的当前相位（取小数部分，保持在 0 ~ 1 之间）
        const partialPhase = (this.phase * (k + 1)) % 1;

        // 基频用锯齿波（模拟拉弦），其余用正弦波
        const wave = k === 0
          ? 2 * partialPhase - 1
          : Math.sin(2 * Math.PI * partialPhase);

        rawSample += wave * amp;
      }

      // 3. 低通滤波器平滑处理（消除锯齿波刺耳高频）
      this.lastSample = this.lastSample + alpha * (rawSample - this.lastSample);

      // 4. 计算音量包络（起音淡入 + 释音淡出）
      let env = 1;
      if (this.elapsed < attack) {
        env = this.elapsed / Math.max(attack, 0.001);
      } else if (this.elapsed > duration - release) {
        env = Math.max(0, (duration - this.elapsed) / Math.max(release, 0.001));
      }

      // 5. 写入最终波浪点！
      output[i] = this.lastSample * peakGain * env;

      // 6. 推进时间和相位，准备算下一个点
      this.elapsed += dt;
      this.phase = (this.phase + currentFreq * dt) % 1;
      this.vibratoPhase = (this.vibratoPhase + vibratoSpeed * dt) % 1;
    }

    return true;
  }
}

registerProcessor("manual-synth", ManualSynthProcessor);
      // calculate wave height, * 0.2 to control volume

      // if gets to 1 then restart
