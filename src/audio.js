// Procedural Web Audio SFX for Momonga & Anvil — zero external audio files needed.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.lastSquishTime = 0;
    this.lastBounceTime = 0;
    this.lastAnvilTime = 0;
    this.lastHammerTime = 0;
    this.lastShakeTime = 0;
    this.lastSplashTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this._createNoiseBuffer(1.0);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  _createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _rand(min, max) {
    return min + Math.random() * (max - min);
  }

  // Cute surprised chirp when picking Momonga up
  playGrab() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const base = this._rand(520, 620);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.65, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.14);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(base * 2.0, now);
    osc2.frequency.exponentialRampToValueAtTime(base * 2.9, now + 0.09);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.value = 1.6;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.17);
    osc2.stop(now + 0.17);
  }

  // Excited squeal when thrown fast
  playThrow(speed) {
    this.unlock();
    const now = this.ctx.currentTime;
    const intensity = Math.min(1, Math.max(0.2, speed / 22));
    const dur = 0.18 + intensity * 0.22;

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const startF = 580 + intensity * 260;
    const peakF = startF * (1.35 + intensity * 0.4);

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(peakF, now + dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.85, now + dur);

    lfo.frequency.value = 26;
    lfoGain.gain.value = 28;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16 * intensity + 0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  // Bouncy bonk/squeak when Momonga hits a wall/floor
  playBounce(impactSpeed) {
    this.unlock();
    const now = this.ctx.currentTime;
    if (now - this.lastBounceTime < 0.07) return;
    this.lastBounceTime = now;

    const intensity = Math.min(1, Math.max(0.15, impactSpeed / 16));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const f0 = this._rand(340, 460) + intensity * 180;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.45, now + 0.045);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.72, now + 0.13);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * intensity, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc.stop(now + 0.15);
  }

  // Rubbery squish + strained squeak when pushed into a surface or crushed
  playSquish(amount = 0.5, heavy = false) {
    this.unlock();
    const now = this.ctx.currentTime;
    const minInterval = heavy ? 0.12 : 0.14;
    if (now - this.lastSquishTime < minInterval) return;
    this.lastSquishTime = now;

    const clamped = Math.min(1, Math.max(0.15, amount));
    const dur = heavy ? 0.28 : 0.18 + clamped * 0.1;

    // 1. Strained vocal squeak
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const fStart = heavy ? this._rand(720, 860) : this._rand(480, 620);
    const fEnd = heavy ? 220 : 300;
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fStart * 1.18, now + 0.03);
    osc.frequency.exponentialRampToValueAtTime(fEnd, now + dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(550, now + dur);
    filter.Q.value = 3.5;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18 * clamped + (heavy ? 0.12 : 0.04), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    osc.stop(now + dur + 0.02);

    // 2. Soft rubbery puff/squelch
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nFilter = this.ctx.createBiquadFilter();
    const nGain = this.ctx.createGain();

    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(600, now);
    nFilter.frequency.exponentialRampToValueAtTime(240, now + 0.11);
    nFilter.Q.value = 2.4;

    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.16 * clamped, now + 0.012);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.master);
    noise.start(now);
    noise.stop(now + 0.13);
  }

  // Playful warble when shaken rapidly in the air
  playShake() {
    this.unlock();
    const now = this.ctx.currentTime;
    if (now - this.lastShakeTime < 0.16) return;
    this.lastShakeTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const f = this._rand(580, 780);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.32, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(f * 0.9, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  // Heavy iron anvil clank/thud
  playAnvilHit(impactSpeed) {
    this.unlock();
    const now = this.ctx.currentTime;
    if (now - this.lastAnvilTime < 0.07) return;
    this.lastAnvilTime = now;

    const intensity = Math.min(1, Math.max(0.15, impactSpeed / 14));

    // Deep sub thud
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.22);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.55 * intensity, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    sub.connect(subGain);
    subGain.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.25);

    // Metallic ring partials
    const partials = [412, 685, 1090, 1620];
    partials.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * this._rand(0.98, 1.02), now);
      const decay = 0.18 + (partials.length - idx) * 0.06;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime((0.14 / (idx + 1)) * intensity, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, now + decay);

      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + decay + 0.02);
    });
  }

  playAnvilGrab() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  // Cute short squeak when pinching Momonga's cheek/ear/tail
  playPinch() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const f = this._rand(640, 760);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.28, now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  // Rubbery twang when releasing a stretched cheek/ear/tail
  playSnap() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const f = this._rand(380, 480);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f * 1.6, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.85, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(f * 1.15, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  // Punchy steel-and-hickory hammer thwack
  playHammerHit(impactSpeed) {
    this.unlock();
    const now = this.ctx.currentTime;
    if (now - this.lastHammerTime < 0.065) return;
    this.lastHammerTime = now;

    const intensity = Math.min(1, Math.max(0.15, impactSpeed / 15));

    // Wooden handle knock
    const knock = this.ctx.createOscillator();
    const knockGain = this.ctx.createGain();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(240, now);
    knock.frequency.exponentialRampToValueAtTime(85, now + 0.09);
    knockGain.gain.setValueAtTime(0.001, now);
    knockGain.gain.linearRampToValueAtTime(0.38 * intensity, now + 0.005);
    knockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    knock.connect(knockGain);
    knockGain.connect(this.master);
    knock.start(now);
    knock.stop(now + 0.11);

    // Steel head ping
    const ping = this.ctx.createOscillator();
    const pingGain = this.ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(this._rand(980, 1120), now);
    ping.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    pingGain.gain.setValueAtTime(0.001, now);
    pingGain.gain.linearRampToValueAtTime(0.16 * intensity, now + 0.004);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    ping.connect(pingGain);
    pingGain.connect(this.master);
    ping.start(now);
    ping.stop(now + 0.16);
  }

  playHammerGrab() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.045);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playLidPop() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.05);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playButtonClick() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.setValueAtTime(1480, now + 0.03);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playBlenderRun(duration = 1.8) {
    this.unlock();
    const now = this.ctx.currentTime;

    const motor = this.ctx.createOscillator();
    const motorGain = this.ctx.createGain();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(95, now);
    motor.frequency.exponentialRampToValueAtTime(290, now + 0.25);
    motor.frequency.setValueAtTime(290, now + duration - 0.25);
    motor.frequency.exponentialRampToValueAtTime(75, now + duration);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);

    motorGain.gain.setValueAtTime(0.001, now);
    motorGain.gain.linearRampToValueAtTime(0.24, now + 0.12);
    motorGain.gain.setValueAtTime(0.22, now + duration - 0.25);
    motorGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    motor.connect(filter);
    filter.connect(motorGain);
    motorGain.connect(this.master);
    motor.start(now);
    motor.stop(now + duration + 0.02);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(1350, now);
    nFilter.Q.value = 1.8;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.16, now + 0.15);
    nGain.gain.setValueAtTime(0.14, now + duration - 0.25);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.master);
    noise.start(now);
    noise.stop(now + duration + 0.02);
  }

  playLiquidSplash(intensity = 0.5) {
    this.unlock();
    const now = this.ctx.currentTime;
    if (now - this.lastSplashTime < 0.08) return;
    this.lastSplashTime = now;

    const clamped = Math.min(1, Math.max(0.15, intensity));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const f = this._rand(280, 520);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 2.1, now + 0.065);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14 * clamped, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playReform() {
    this.unlock();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.28);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.32);
  }
}
