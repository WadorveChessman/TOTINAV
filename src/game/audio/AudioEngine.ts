export class AudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private motorOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private waveNoiseGain: GainNode | null = null;
  private musicInterval: number | null = null;
  private musicVolume = 0.45;
  private sfxVolume = 0.7;
  private muted = false;
  private stepIdx = 0;

  public init(): void {
    if (this.ctx || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.musicGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain.connect(this.ctx.destination);
    this.sfxGain.connect(this.ctx.destination);
    this.applyVolumes();

    // Ambient sea wave surf buffer
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;

    this.waveNoiseGain = this.ctx.createGain();
    this.waveNoiseGain.gain.value = 0.0;
    noise.connect(filter);
    filter.connect(this.waveNoiseGain);
    this.waveNoiseGain.connect(this.sfxGain);
    noise.start();

    // Continuous outboard motor hum (gain 0 when idle/in menu)
    this.motorOsc = this.ctx.createOscillator();
    this.motorOsc.type = 'sawtooth';
    this.motorOsc.frequency.value = 54;
    const motorFilter = this.ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 180;
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorOsc.connect(motorFilter);
    motorFilter.connect(this.motorGain);
    this.motorGain.connect(this.sfxGain);
    this.motorOsc.start();
  }

  public resume(): void {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setVolumes(musicVol: number, sfxVol: number, muted: boolean): void {
    this.musicVolume = musicVol;
    this.sfxVolume = sfxVol;
    this.muted = muted;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(this.muted ? 0 : this.musicVolume * 0.28, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume * 0.45, now, 0.05);
  }

  public startAmbientMusic(): void {
    this.resume();
    if (this.musicInterval !== null || typeof window === 'undefined') return;
    // Original warm Caribbean marimba-style pentatonic motif (C4-E4-G4-A4-C5-D5)
    const scale = [261.63, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 293.66];
    this.musicInterval = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted || this.ctx.state !== 'running') return;
      const freq = scale[this.stepIdx % scale.length];
      this.stepIdx++;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const now = this.ctx.currentTime;
      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(0.18, now + 0.03);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
      osc.connect(env);
      env.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.7);
    }, 760);
  }

  public updateNavigationSound(throttle: number, isMotor: boolean, waveHeightM: number, active: boolean): void {
    if (!this.ctx || !this.motorGain || !this.motorOsc || !this.waveNoiseGain) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.motorGain.gain.setTargetAtTime(0, now, 0.08);
      this.waveNoiseGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const seaLevel = Math.min(0.32, 0.06 + waveHeightM * 0.08);
    this.waveNoiseGain.gain.setTargetAtTime(seaLevel, now, 0.15);

    if (isMotor) {
      const t = Math.abs(throttle);
      this.motorOsc.frequency.setTargetAtTime(48 + t * 68, now, 0.08);
      this.motorGain.gain.setTargetAtTime(0.02 + t * 0.14, now, 0.08);
    } else {
      this.motorGain.gain.setTargetAtTime(0, now, 0.08);
    }
  }

  public playCollision(): void {
    this.resume();
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.35);
    env.gain.setValueAtTime(0.45, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playAlert(): void {
    this.resume();
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [520, 680].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      const t0 = now + idx * 0.14;
      env.gain.setValueAtTime(0.22, t0);
      env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.14);
    });
  }

  public playThunder(): void {
    this.resume();
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(75, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 1.2);
    env.gain.setValueAtTime(0.4, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.3);
  }

  public playSuccess(): void {
    this.resume();
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [392, 493.88, 587.33, 783.99].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const t0 = now + idx * 0.1;
      env.gain.setValueAtTime(0.24, t0);
      env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.34);
    });
  }
}

export const audioEngine = new AudioEngine();
