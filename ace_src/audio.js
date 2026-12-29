/* ============ Web Audio API 升級版音效與動態合成配樂 ============ */
const AudioSys = {
  ctx: null, muted: false,
  engGain: null, engOsc: null, engFilter: null,
  bgmTimer: null, bgmStep: 0, seekerTimer: 0,

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      // 噴射引擎底噪 (濾波白噪聲 + 低頻渦輪音)
      const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      this.engFilter = this.ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 320;
      this.engGain = this.ctx.createGain();
      this.engGain.gain.value = 0;
      noise.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.ctx.destination);
      noise.start();
    } catch (e) {}
  },

  setEngine(speedRatio, active) {
    if (!this.ctx || !this.engGain) return;
    const t = this.ctx.currentTime;
    const targetVol = (this.muted || !active) ? 0 : 0.025 + speedRatio * 0.045;
    this.engGain.gain.setTargetAtTime(targetVol, t, 0.08);
    this.engFilter.frequency.setTargetAtTime(220 + speedRatio * 750, t, 0.08);
  },

  beep(freq, dur, type = 'sine', vol = 0.07) {
    if (this.muted || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) {}
  },

  playCannon() { this.beep(580 + Math.random() * 60, 0.04, 'square', 0.025); },
  playMissile() { this.beep(260, 0.2, 'sawtooth', 0.08); this.beep(140, 0.25, 'triangle', 0.06); },
  playRocket() { this.beep(210 + Math.random() * 40, 0.14, 'sawtooth', 0.06); },
  playFlare() { this.beep(980, 0.12, 'triangle', 0.07); },
  playHitCannon() { this.beep(1480, 0.03, 'triangle', 0.055); },
  playHitMsl() { this.beep(170, 0.18, 'sawtooth', 0.10); this.beep(920, 0.07, 'sine', 0.06); },
  playExplosion() { this.beep(95, 0.34, 'sawtooth', 0.13); this.beep(58, 0.42, 'sine', 0.12); },
  playSonicBoom() { this.beep(80, 0.45, 'sawtooth', 0.16); this.beep(130, 0.30, 'sine', 0.12); },
  playSwitch() { this.beep(780, 0.05, 'triangle', 0.05); },
  playMultiLockBeep(n) { this.beep(980 + n * 160, 0.07, 'sine', 0.06); },
  playAlert() { this.beep(1560, 0.05, 'square', 0.04); },
  playStall() { this.beep(420, 0.14, 'sawtooth', 0.05); },

  // 經典紅外線尋標音效: 搜尋低鳴 -> 鎖定高音
  updateSeeker(hasTarget, locked, dt) {
    if (this.muted || !this.ctx || !hasTarget) return;
    this.seekerTimer -= dt;
    if (this.seekerTimer > 0) return;
    if (locked) {
      this.beep(1320, 0.075, 'triangle', 0.035);
      this.seekerTimer = 0.12;
    } else {
      this.beep(420, 0.12, 'sine', 0.018);
      this.seekerTimer = 0.32;
    }
  },

  // 簡化電子/弦樂節奏背景配樂 (Ace Combat 感)
  startBGM() {
    this.stopBGM();
    const bass = [73.4, 73.4, 87.3, 73.4, 65.4, 65.4, 82.4, 69.3]; // D minor tension
    const arp  = [293.7, 349.2, 440, 523.3, 440, 349.2, 329.6, 440];
    this.bgmStep = 0;
    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const i = this.bgmStep++;
      this.beep(bass[i % bass.length], 0.22, 'sawtooth', 0.022);
      if (i % 2 === 0) this.beep(arp[(i >> 1) % arp.length], 0.14, 'triangle', 0.014);
      if (i % 4 === 0) this.beep(110, 0.09, 'sine', 0.045); // kick
    }, 185);
  },

  stopBGM() {
    if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; }
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.setEngine(0, false);
    return this.muted;
  }
};
