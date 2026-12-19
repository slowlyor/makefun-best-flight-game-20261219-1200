// Generated sound only: a puttering engine, wind rush, and UI chimes built
// from oscillators and filtered noise. No audio files, no network.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
  }

  // Browsers require a gesture; main.js calls this on first input.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, plus exhaust putter LFO.
    const engGain = ctx.createGain(); engGain.gain.value = 0.0;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass'; engFilter.frequency.value = 420; engFilter.Q.value = 2;
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = 62;
    const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 31;
    const putter = ctx.createOscillator(); putter.type = 'sine'; putter.frequency.value = 24;
    const putterGain = ctx.createGain(); putterGain.gain.value = 0.35;
    putter.connect(putterGain); putterGain.connect(engGain.gain);
    osc1.connect(engFilter); osc2.connect(engFilter);
    engFilter.connect(engGain); engGain.connect(this.master);
    osc1.start(); osc2.start(); putter.start();
    this.engine = { osc1, osc2, putter, engGain, engFilter };

    // Wind: looping noise buffer through a bandpass that opens with speed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 0.6;
    const windGain = ctx.createGain(); windGain.gain.value = 0;
    src.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.master);
    src.start();
    this.wind = { windFilter, windGain };
  }

  update(plane, airborne) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = 0.25 + plane.throttle * 0.75;
    this.engine.osc1.frequency.setTargetAtTime(48 + rpm * 95, t, 0.08);
    this.engine.osc2.frequency.setTargetAtTime(24 + rpm * 47, t, 0.08);
    this.engine.putter.frequency.setTargetAtTime(14 + rpm * 30, t, 0.08);
    this.engine.engFilter.frequency.setTargetAtTime(320 + rpm * 700, t, 0.1);
    this.engine.engGain.gain.setTargetAtTime(plane.fuel > 0 ? 0.05 + plane.throttle * 0.075 : 0.012, t, 0.1);
    const windAmt = airborne ? Math.min(0.16, plane.speed / 900) : plane.speed / 1600;
    this.wind.windGain.gain.setTargetAtTime(windAmt, t, 0.15);
    this.wind.windFilter.frequency.setTargetAtTime(380 + plane.speed * 7, t, 0.15);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ringChime(combo) {
    const base = 660 + Math.min(combo, 8) * 55;
    this.tone(base, 0.35, 'sine', 0.2);
    this.tone(base * 1.5, 0.45, 'sine', 0.16, 0.07);
  }
  cargoHit(quality) {
    this.tone(520, 0.2, 'triangle', 0.2);
    this.tone(quality > 0.7 ? 1040 : 780, 0.4, 'triangle', 0.18, 0.1);
  }
  thud(hard) { this.tone(hard ? 70 : 95, 0.3, 'sine', 0.3, 0, 40); }
  scrape() { this.tone(180, 0.18, 'sawtooth', 0.06, 0, 90); }
  stallBeep() { this.tone(1180, 0.12, 'square', 0.05); }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.18, i * 0.13));
  }
  crash() {
    this.tone(120, 0.9, 'sawtooth', 0.25, 0, 34);
    this.tone(60, 1.1, 'sine', 0.32, 0, 28);
  }
  click() { this.tone(880, 0.06, 'sine', 0.08); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
