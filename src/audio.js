// Audio procedurale (WebAudio): nessun file esterno. Ogni errore è silenzioso: il gioco non dipende dall'audio.
import { rand, clamp } from './util.js';

export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.bus = null;
    this.master = null;
    this.lp = null;
    this.noiseBuf = null;
    this.amb = null;
    this._muffle = 0;
  }

  /** Va chiamato dentro un gesto utente (click/tasto). */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain();
      this.master.gain.value = this.enabled ? 0.8 : 0;
      this.lp = c.createBiquadFilter();
      this.lp.type = 'lowpass';
      this.lp.frequency.value = 20000;
      this.bus = c.createGain();
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
      this.bus.connect(this.lp); this.lp.connect(comp); comp.connect(this.master); this.master.connect(c.destination);
      const len = c.sampleRate * 2;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch (e) { this.ctx = null; }
  }

  get ok() { return !!this.ctx && this.enabled; }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.03);
    if (!on) this.stopAmbient();
  }

  /** 0 = suono pieno, 1 = ovattato (sottoterra). */
  setMuffle(x) {
    if (!this.ctx) return;
    x = clamp(x);
    if (Math.abs(x - this._muffle) < 0.02) return;
    this._muffle = x;
    const f = 20000 * Math.pow(380 / 20000, x);
    this.lp.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.06);
  }

  tone({ f = 440, f2 = null, dur = 0.2, type = 'sine', vol = 0.25, delay = 0, attack = 0.004, pan = 0 }) {
    if (!this.ok) return;
    const c = this.ctx, t0 = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    this._out(g, pan);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.2, f0 = 1000, f1 = null, q = 1, type = 'bandpass', vol = 0.25, delay = 0, attack = 0.004, pan = 0 }) {
    if (!this.ok || !this.noiseBuf) return;
    const c = this.ctx, t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const bq = c.createBiquadFilter();
    bq.type = type;
    bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t0);
    if (f1) bq.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(bq); bq.connect(g);
    this._out(g, pan);
    src.start(t0, Math.random() * 1.2);
    src.stop(t0 + dur + 0.05);
  }

  _out(node, pan) {
    const c = this.ctx;
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      node.connect(p); p.connect(this.bus);
    } else node.connect(this.bus);
  }

  // ------------------------------------------------------------------ effetti
  click() { this.tone({ f: 880, f2: 660, dur: 0.07, type: 'square', vol: 0.07 }); }
  hover() { this.tone({ f: 1200, dur: 0.03, type: 'sine', vol: 0.03 }); }
  start() { [440, 554, 659, 880].forEach((f, i) => this.tone({ f, dur: 0.18, type: 'triangle', vol: 0.12, delay: i * 0.07 })); }

  shot(pan = 0, mine = false) {
    const v = mine ? 1 : 0.7;
    this.noise({ dur: 0.2, f0: 7000, f1: 260, type: 'lowpass', q: 0.7, vol: 0.55 * v, pan });
    this.tone({ f: 240, f2: 42, dur: 0.17, type: 'triangle', vol: 0.45 * v, pan });
    this.noise({ dur: 0.05, f0: 3500, type: 'highpass', vol: 0.18 * v, pan });
  }
  dryFire() { this.tone({ f: 1400, f2: 900, dur: 0.04, type: 'square', vol: 0.05 }); }
  ricochet(pan = 0) {
    this.tone({ f: 2600, f2: 1500, dur: 0.38, type: 'sine', vol: 0.13, pan });
    this.tone({ f: 3900, f2: 2300, dur: 0.3, type: 'sine', vol: 0.07, delay: 0.012, pan });
    this.noise({ dur: 0.09, f0: 6000, type: 'highpass', vol: 0.1, pan });
  }
  turn(kind = 'human', pan = 0) {
    const base = { turtle: 260, mole: 160, ostrich: 220, bat: 420, ghost: 520 }[kind] || 340;
    this.noise({ dur: 0.3, f0: base, f1: base * 4.5, q: 0.9, vol: 0.2, pan });
  }
  hide(kind = 'human', pan = 0) {
    switch (kind) {
      case 'turtle': this.noise({ dur: 0.09, f0: 900, type: 'bandpass', q: 3, vol: 0.28, pan }); this.tone({ f: 150, f2: 90, dur: 0.12, type: 'triangle', vol: 0.2, pan }); break;
      case 'mole': this.noise({ dur: 0.45, f0: 500, f1: 90, type: 'lowpass', q: 0.8, vol: 0.38, pan }); break;
      case 'ostrich': this.noise({ dur: 0.3, f0: 1500, f1: 300, type: 'bandpass', q: 0.8, vol: 0.2, pan }); this.tone({ f: 110, f2: 60, dur: 0.18, vol: 0.2, pan }); break;
      case 'bat': for (let i = 0; i < 4; i++) this.noise({ dur: 0.06, f0: 1200, f1: 400, vol: 0.15, delay: i * 0.05, pan }); break;
      case 'ghost': this.tone({ f: 1500, f2: 3500, dur: 0.35, type: 'sine', vol: 0.07, pan }); this.tone({ f: 1503, f2: 3520, dur: 0.35, type: 'sine', vol: 0.05, pan }); break;
      default: this.tone({ f: 130, f2: 70, dur: 0.14, type: 'triangle', vol: 0.22, pan }); this.noise({ dur: 0.12, f0: 700, f1: 200, vol: 0.12, pan });
    }
  }
  unhide(kind = 'human', pan = 0) {
    switch (kind) {
      case 'turtle': this.noise({ dur: 0.08, f0: 1200, q: 3, vol: 0.2, pan }); break;
      case 'mole': this.noise({ dur: 0.3, f0: 120, f1: 700, type: 'lowpass', vol: 0.3, pan }); break;
      case 'ghost': this.tone({ f: 3500, f2: 1500, dur: 0.28, type: 'sine', vol: 0.06, pan }); break;
      default: this.noise({ dur: 0.12, f0: 300, f1: 900, vol: 0.12, pan });
    }
  }
  tick(urgent = false) { this.tone({ f: urgent ? 1500 : 980, dur: 0.045, type: 'square', vol: urgent ? 0.1 : 0.06 }); }
  roundStart() { this.tone({ f: 330, dur: 0.22, type: 'sawtooth', vol: 0.09 }); this.tone({ f: 495, dur: 0.4, type: 'sawtooth', vol: 0.09, delay: 0.15 }); }
  timeUp() { this.tone({ f: 120, f2: 80, dur: 0.6, type: 'sawtooth', vol: 0.16 }); this.noise({ dur: 0.5, f0: 400, f1: 80, vol: 0.2 }); }
  hit(pan = 0) { this.tone({ f: 160, f2: 50, dur: 0.3, type: 'sawtooth', vol: 0.22, pan }); this.noise({ dur: 0.25, f0: 2500, f1: 200, type: 'lowpass', vol: 0.3, pan }); }
  eliminated() { this.tone({ f: 520, f2: 90, dur: 0.7, type: 'sawtooth', vol: 0.12 }); this.tone({ f: 260, f2: 45, dur: 0.8, type: 'square', vol: 0.07 }); }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone({ f, dur: 0.3, type: 'triangle', vol: 0.14, delay: i * 0.11 })); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone({ f, dur: 0.4, type: 'sawtooth', vol: 0.09, delay: i * 0.18 })); }
  kill() { this.tone({ f: 880, dur: 0.1, type: 'square', vol: 0.08 }); this.tone({ f: 1320, dur: 0.16, type: 'square', vol: 0.08, delay: 0.08 }); }

  // ------------------------------------------------------------------ ambiente
  stopAmbient() {
    if (!this.amb) return;
    const a = this.amb;
    this.amb = null;
    clearTimeout(a.timer);
    try {
      a.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      a.nodes.forEach((n) => { try { n.stop && n.stop(this.ctx.currentTime + 0.8); } catch (e) { /* già fermo */ } });
    } catch (e) { /* niente */ }
  }

  startAmbient(modeId) {
    if (!this.ok) return;
    this.stopAmbient();
    const c = this.ctx;
    const g = c.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, c.currentTime, 0.8);
    g.connect(this.bus);
    const nodes = [];
    const osc = (type, f, vol) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f;
      const gg = c.createGain(); gg.gain.value = vol;
      o.connect(gg); gg.connect(g); o.start(); nodes.push(o); return o;
    };
    const lfo = (target, f, depth) => {
      const o = c.createOscillator(); o.frequency.value = f;
      const gg = c.createGain(); gg.gain.value = depth;
      o.connect(gg); gg.connect(target); o.start(); nodes.push(o);
    };
    const noiseLoop = (type, f, q, vol) => {
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const bq = c.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = q;
      const gg = c.createGain(); gg.gain.value = vol;
      s.connect(bq); bq.connect(gg); gg.connect(g); s.start(); nodes.push(s);
      return { bq, gg };
    };
    let event = null; // evento casuale ricorrente
    switch (modeId) {
      case 'arcade':
        osc('sawtooth', 55, 0.018); osc('sine', 110.4, 0.02);
        event = () => this.tone({ f: rand(600, 1800), f2: rand(300, 2400), dur: 0.09, type: 'square', vol: 0.025 });
        break;
      case 'ghost': {
        const n = noiseLoop('bandpass', 420, 0.6, 0.05); lfo(n.bq.frequency, 0.07, 220);
        osc('sine', 62, 0.03);
        event = () => this.noise({ dur: 1.2, f0: 900, f1: 3000, q: 4, vol: 0.02, attack: 0.5 });
        break;
      }
      case 'turtle': {
        noiseLoop('lowpass', 500, 0.5, 0.05);
        event = () => { const b = rand(2800, 3600); for (let i = 0; i < 4; i++) this.tone({ f: b, dur: 0.05, type: 'sine', vol: 0.02, delay: i * 0.09 }); };
        break;
      }
      case 'mole':
        noiseLoop('lowpass', 140, 0.7, 0.14); osc('sine', 48, 0.04);
        event = () => { this.tone({ f: 90, f2: 60, dur: 0.2, vol: 0.05 }); this.noise({ dur: 0.3, f0: 400, f1: 100, type: 'lowpass', vol: 0.05 }); };
        break;
      case 'ostrich': {
        const n = noiseLoop('bandpass', 520, 0.45, 0.07); lfo(n.bq.frequency, 0.09, 260);
        event = () => this.tone({ f: rand(900, 1500), f2: rand(500, 900), dur: 0.5, type: 'triangle', vol: 0.02 });
        break;
      }
      case 'bat':
        osc('sine', 46, 0.035); noiseLoop('lowpass', 300, 0.4, 0.04);
        event = () => { const f = rand(1500, 2800); this.tone({ f, f2: f * 0.9, dur: 0.18, vol: 0.04 }); this.tone({ f, f2: f * 0.9, dur: 0.18, vol: 0.02, delay: 0.22 }); };
        break;
      case 'mirror':
        osc('sine', 392, 0.012); osc('sine', 587, 0.01); osc('sine', 783.9, 0.008);
        event = () => { const f = rand(1200, 2400); this.tone({ f, dur: 0.9, vol: 0.02, attack: 0.2 }); };
        break;
      default: osc('sine', 80, 0.02);
    }
    const a = { gain: g, nodes, timer: 0 };
    const loop = () => {
      if (this.amb !== a) return;
      if (event) event();
      a.timer = setTimeout(loop, rand(1500, 5200));
    };
    a.timer = setTimeout(loop, 1200);
    this.amb = a;
  }
}
