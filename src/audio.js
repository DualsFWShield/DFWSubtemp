const PENTA_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

const BIOME_GROOVES = {
  jungle_metro: {
    bass: [110, 0, 110, 130.81, 146.83, 0, 110, 0, 164.81, 0, 146.83, 130.81, 110, 0, 98, 130.81],
    arp: [440, 523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25],
    wave: 'triangle'
  },
  catacomb_tunnel: {
    bass: [82.41, 0, 82.41, 98.0, 110.0, 0, 82.41, 0, 123.47, 0, 110.0, 98.0, 82.41, 0, 73.42, 98.0],
    arp: [329.63, 392.0, 440.0, 493.88, 440.0, 392.0, 329.63, 293.66],
    wave: 'sawtooth'
  },
  sky_viaduct: {
    bass: [130.81, 0, 146.83, 164.81, 196.0, 0, 164.81, 0, 220.0, 0, 196.0, 164.81, 146.83, 0, 130.81, 164.81],
    arp: [523.25, 659.25, 783.99, 987.77, 1046.5, 987.77, 783.99, 659.25],
    wave: 'sine'
  },
  cyber_sanctum: {
    bass: [98.0, 98.0, 0, 116.54, 130.81, 0, 146.83, 130.81, 98.0, 98.0, 0, 146.83, 174.61, 0, 146.83, 130.81],
    arp: [392.0, 466.16, 523.25, 587.33, 698.46, 587.33, 523.25, 466.16],
    wave: 'square'
  }
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.sfxEnabled = true;
    this.musicEnabled = true;
    this.masterGain = null;
    this.compressor = null;
    this.arpDelay = null;
    this.ambientGain = null;
    this.ambientFilter = null;
    this.nextStepTime = 0;
    this.musicStep = 0;
  }

  setPrefs({ sfxEnabled, musicEnabled }) {
    if (typeof sfxEnabled === 'boolean') this.sfxEnabled = sfxEnabled;
    if (typeof musicEnabled === 'boolean') this.musicEnabled = musicEnabled;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.88;
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -14;
        this.compressor.knee.value = 12;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.14;
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
        this.arpDelay = this.ctx.createDelay(0.5);
        this.arpDelay.delayTime.value = 0.19;
        const fb = this.ctx.createGain();
        fb.gain.value = 0.24;
        this.arpDelay.connect(fb);
        fb.connect(this.arpDelay);
        this.arpDelay.connect(this.masterGain);
        this._buildNoiseBuffer();
        if (this.noiseBuffer) {
          const ambSrc = this.ctx.createBufferSource();
          ambSrc.buffer = this.noiseBuffer;
          ambSrc.loop = true;
          this.ambientFilter = this.ctx.createBiquadFilter();
          this.ambientFilter.type = 'bandpass';
          this.ambientFilter.frequency.value = 320;
          this.ambientFilter.Q.value = 0.9;
          this.ambientGain = this.ctx.createGain();
          this.ambientGain.gain.value = 0.0;
          ambSrc.connect(this.ambientFilter);
          this.ambientFilter.connect(this.ambientGain);
          this.ambientGain.connect(this.masterGain);
          ambSrc.start();
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 0.6;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  _connectOut(node, pan = 0) {
    const dest = this.masterGain || this.ctx.destination;
    if (pan !== 0 && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(panner);
      panner.connect(dest);
    } else {
      node.connect(dest);
    }
  }

  _tone(freq, dur = 0.1, type = 'sine', gainVal = 0.12, endFreq = null, delaySec = 0, pan = 0) {
    if (!this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const start = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + dur);
    }
    gain.gain.setValueAtTime(gainVal, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    this._connectOut(gain, pan);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }

  _noise(dur = 0.12, filterType = 'bandpass', freqStart = 800, freqEnd = 2200, gainVal = 0.08, delaySec = 0, pan = 0) {
    if (!this.sfxEnabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const start = this.ctx.currentTime + delaySec;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + dur);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(gain);
    this._connectOut(gain, pan);
    src.start(start);
    src.stop(start + dur + 0.01);
  }

  playCoin(streak = 0, pan = 0) {
    const base = PENTA_HZ[streak % PENTA_HZ.length];
    this._tone(base, 0.09, 'triangle', 0.11, base * 1.38, 0, pan);
  }

  playGem() {
    this._tone(880, 0.12, 'sine', 0.14, 1320, 0);
    this._tone(1320, 0.16, 'triangle', 0.11, 1760, 0.045);
  }

  playLaneSwitch() {
    this._noise(0.07, 'bandpass', 600, 1800, 0.06);
    this._tone(240, 0.06, 'sine', 0.06, 360);
  }

  playJump(superJump = false) {
    this._noise(0.12, 'bandpass', 400, superJump ? 2600 : 1800, 0.07);
    this._tone(superJump ? 340 : 260, 0.14, 'triangle', 0.11, superJump ? 760 : 540);
  }

  playRoll() {
    this._noise(0.13, 'lowpass', 1400, 320, 0.08);
    this._tone(190, 0.11, 'sawtooth', 0.05, 85);
  }

  playFootstep(onTrain = false) {
    if (onTrain) {
      this._noise(0.04, 'bandpass', 900, 400, 0.035);
      this._tone(145, 0.045, 'triangle', 0.04, 80);
    } else {
      this._noise(0.035, 'lowpass', 700, 260, 0.025);
    }
  }

  playTrainLand() {
    this._noise(0.1, 'lowpass', 900, 220, 0.09);
    this._tone(135, 0.09, 'triangle', 0.12, 70);
  }

  playExpressHorn(pan = 0) {
    // Doppler pitch drop as express train rushes past
    this._tone(246.94, 0.28, 'sawtooth', 0.07, 196.0, 0, pan);
    this._tone(311.13, 0.28, 'sawtooth', 0.06, 246.94, 0, pan);
    this._noise(0.30, 'bandpass', 1400, 340, 0.075, 0.08, pan);
  }

  playRailClack(pan = 0) {
    this._noise(0.04, 'bandpass', 1800, 900, 0.05, 0, pan);
    this._tone(160, 0.045, 'triangle', 0.05, 95, 0, pan);
    this._noise(0.04, 'bandpass', 1900, 950, 0.045, 0.09, pan);
    this._tone(150, 0.045, 'triangle', 0.045, 90, 0.09, pan);
  }

  playTurn(isPerfect = false) {
    this._noise(0.16, 'bandpass', 500, 1900, 0.07);
    this._tone(220, 0.18, 'sawtooth', 0.075, 330);
    if (isPerfect) {
      this._tone(659.25, 0.16, 'triangle', 0.12, 987.77, 0.035);
    }
  }

  playNearMiss(combo = 1) {
    const pitch = Math.min(1200, 440 + combo * 75);
    this._noise(0.09, 'highpass', 1800, 3600, 0.06);
    this._tone(pitch, 0.1, 'sine', 0.1, pitch * 1.28);
  }

  playStumble() {
    this._noise(0.16, 'lowpass', 1100, 200, 0.1);
    this._tone(170, 0.18, 'sawtooth', 0.14, 75);
  }

  playCrash() {
    this._noise(0.32, 'lowpass', 1800, 140, 0.16, 0);
    this._tone(140, 0.34, 'sawtooth', 0.18, 42, 0);
    this._tone(92, 0.3, 'square', 0.11, 36, 0.04);
  }

  playPowerup() {
    this._tone(440, 0.1, 'triangle', 0.12, 660, 0);
    this._tone(660, 0.14, 'triangle', 0.12, 990, 0.07);
  }

  playHoverboardDeploy() {
    this._noise(0.15, 'bandpass', 600, 2400, 0.08);
    this._tone(280, 0.16, 'sine', 0.13, 620);
  }

  playShieldBreak() {
    this._noise(0.22, 'bandpass', 2400, 420, 0.14);
    this._tone(520, 0.22, 'sawtooth', 0.14, 150);
  }

  playMissionComplete() {
    this._tone(523.25, 0.12, 'triangle', 0.13, null, 0);
    this._tone(659.25, 0.12, 'triangle', 0.13, null, 0.085);
    this._tone(783.99, 0.2, 'triangle', 0.15, null, 0.17);
  }

  playUiClick() {
    this._tone(640, 0.04, 'triangle', 0.055, 960);
  }

  playWardenGrowl() {
    if (!this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const start = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, start);
    osc.frequency.exponentialRampToValueAtTime(58, start + 0.36);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, start);
    gain.gain.setValueAtTime(0.11, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
    osc.connect(filter);
    filter.connect(gain);
    this._connectOut(gain, 0);
    osc.start(start);
    osc.stop(start + 0.4);
    this._noise(0.32, 'lowpass', 360, 140, 0.07);
  }

  playWardenStep() {
    this._tone(88, 0.08, 'sine', 0.055, 38);
    this._noise(0.06, 'lowpass', 280, 120, 0.035);
  }

  playReviveTick() {
    this._tone(520, 0.09, 'triangle', 0.07, 460);
  }

  playRecordChase() {
    // Short rising "record in sight" motif
    this._tone(659.25, 0.1, 'triangle', 0.09, null, 0);
    this._tone(783.99, 0.1, 'triangle', 0.1, null, 0.08);
    this._tone(987.77, 0.16, 'triangle', 0.11, null, 0.16);
  }

  playRecordBeaten() {
    // Bright fanfare when the live record is overtaken
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this._tone(n, i === 3 ? 0.36 : 0.12, 'triangle', 0.14, null, i * 0.08));
    this._tone(261.63, 0.32, 'sine', 0.1, null, 0.24);
    this._tone(392.0, 0.32, 'sine', 0.08, null, 0.24);
    this._noise(0.26, 'highpass', 2400, 5200, 0.05, 0.24);
  }

  playChestOpen() {
    this._noise(0.16, 'bandpass', 500, 1900, 0.06, 0);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => this._tone(n, 0.18, 'triangle', 0.11, null, 0.06 + i * 0.065));
    this._tone(261.63, 0.34, 'sine', 0.09, null, 0.3);
  }

  updateAmbient(speedRatio, isJetpack, isBoard, isPlaying) {
    if (!this.ctx || !this.ambientGain || !this.ambientFilter || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const active = isPlaying && this.sfxEnabled;
    const targetGain = active ? (isJetpack ? 0.055 : isBoard ? 0.04 : 0.014 + speedRatio * 0.022) : 0;
    const targetFreq = isJetpack ? 680 : isBoard ? 520 : 280 + speedRatio * 360;
    this.ambientGain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.ambientFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
  }

  updateMusic(_dt, speedRatio, isPlaying, feverActive = false, biomeId = 'jungle_metro') {
    if (!isPlaying || !this.musicEnabled || !this.ctx || this.ctx.state !== 'running') {
      this.nextStepTime = 0;
      return;
    }
    const stepDur = Math.max(0.105, 0.16 - speedRatio * 0.045);
    const now = this.ctx.currentTime;
    if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.01;
    }

    while (this.nextStepTime < now + 0.08) {
      this._scheduleMusicStep(this.nextStepTime, stepDur, speedRatio, feverActive, biomeId);
      this.nextStepTime += stepDur;
    }
  }

  _scheduleMusicStep(t, stepDur, speedRatio, feverActive, biomeId) {
    const groove = BIOME_GROOVES[biomeId] || BIOME_GROOVES.jungle_metro;
    const step = this.musicStep % 16;
    const dest = this.masterGain || this.ctx.destination;

    if (step % 4 === 0 || step === 10) {
      const k = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      k.type = 'sine';
      k.frequency.setValueAtTime(145, t);
      k.frequency.exponentialRampToValueAtTime(42, t + 0.09);
      kg.gain.setValueAtTime(0.062, t);
      kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      k.connect(kg);
      kg.connect(dest);
      k.start(t);
      k.stop(t + 0.11);
    }

    if ((step === 4 || step === 12) && this.noiseBuffer) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = biomeId === 'catacomb_tunnel' ? 1200 : 1850;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.03, t);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      s.connect(f);
      f.connect(sg);
      sg.connect(dest);
      s.start(t);
      s.stop(t + 0.09);
    }

    if (step % 2 === 1 && this.noiseBuffer) {
      const h = this.ctx.createBufferSource();
      h.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 6500;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.015, t);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      h.connect(f);
      f.connect(hg);
      hg.connect(dest);
      h.start(t);
      h.stop(t + 0.04);
    }

    const bFreq = groove.bass[step];
    if (bFreq > 0) {
      const b = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      b.type = groove.wave;
      b.frequency.setValueAtTime(bFreq, t);
      bg.gain.setValueAtTime(groove.wave === 'square' ? 0.022 : 0.032, t);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.9);
      if (groove.wave === 'square' || groove.wave === 'sawtooth') {
        const bf = this.ctx.createBiquadFilter();
        bf.type = 'lowpass';
        bf.frequency.setValueAtTime(950, t);
        bf.Q.value = 1.2;
        b.connect(bf);
        bf.connect(bg);
      } else {
        b.connect(bg);
      }
      bg.connect(dest);
      b.start(t);
      b.stop(t + stepDur * 0.95);
    }

    if (step % 4 === 0) {
      const pf = groove.arp[(step >> 2) % groove.arp.length] * 0.5;
      const p = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      p.type = 'triangle';
      p.frequency.setValueAtTime(pf, t);
      pg.gain.setValueAtTime(0.016, t);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 1.8);
      p.connect(pg);
      pg.connect(dest);
      p.start(t);
      p.stop(t + stepDur * 1.85);
    }

    if ((speedRatio > 0.22 || feverActive || biomeId === 'cyber_sanctum') && step % 2 === 0) {
      const af = groove.arp[(step >> 1) % groove.arp.length];
      const a = this.ctx.createOscillator();
      const ag = this.ctx.createGain();
      a.type = 'sine';
      a.frequency.setValueAtTime(af, t);
      ag.gain.setValueAtTime(0.014, t);
      ag.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.8);
      a.connect(ag);
      ag.connect(dest);
      if (this.arpDelay) ag.connect(this.arpDelay);
      a.start(t);
      a.stop(t + stepDur * 0.85);
    }

    this.musicStep += 1;
  }
}
