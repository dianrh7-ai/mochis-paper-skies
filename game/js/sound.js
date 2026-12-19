// Tiny WebAudio synth: wind, rings, pickups, bumps. No audio files.
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.windGain = null; }

  ensure() {
    if (this.ctx) { try { this.ctx.resume(); } catch { /* silent env */ } return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // Looping filtered noise = slipstream wind.
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; data[i] = last * 3; }
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const filt = this.ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 620;
      this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0;
      src.connect(filt).connect(this.windGain).connect(this.ctx.destination);
      src.start();
    } catch { this.ctx = null; }
  }

  setWind(speed01) {
    if (!this.ctx || !this.windGain) return;
    try {
      this.windGain.gain.setTargetAtTime(this.muted ? 0 : 0.015 + speed01 * 0.05,
        this.ctx.currentTime, 0.2);
    } catch { /* ignore */ }
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch { /* ignore */ }
  }

  ring(combo) { const base = 660 + Math.min(10, combo) * 45; this.tone(base, 0.22, 'sine', 0.18); this.tone(base * 1.5, 0.3, 'sine', 0.12, null, 0.07); }
  miss() { this.tone(220, 0.18, 'triangle', 0.08, 160); }
  fish() { this.tone(520, 0.12, 'triangle', 0.14, 780); }
  star() { [880, 1174, 1568].forEach((f, i) => this.tone(f, 0.16, 'sine', 0.12, null, i * 0.06)); }
  upgrade() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.13, null, i * 0.07)); }
  roll() { this.tone(300, 0.4, 'sawtooth', 0.05, 900); }
  dodge() { this.tone(990, 0.14, 'square', 0.07, 1320); }
  bump() { this.tone(140, 0.2, 'square', 0.12, 90); }
  hit() { this.tone(110, 0.35, 'sawtooth', 0.16, 55); this.tone(70, 0.4, 'square', 0.12, 40, 0.03); }
  zone() { [392, 523, 659].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.11, null, i * 0.1)); }
  land() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.13, null, i * 0.11)); }
  click() { this.tone(740, 0.07, 'triangle', 0.1); }
}
