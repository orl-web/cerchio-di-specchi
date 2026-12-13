// Cervello dei bot. Tre stili: "rusher" (si gira presto e spara subito), "camper" (si gira e aspetta un bersaglio),
// "reactor" (guarda lo specchio e colpisce chi ha già sparato). Tutti rispettano il tempo del round:
// chi non spara almeno una volta viene eliminato, quindi prima o poi tutti si girano.
import { rand, chance, clamp, pick } from './util.js';
import { DIFFICULTY } from './config.js';

export class BotBrain {
  constructor(fighter, game, diffKey = 'normale') {
    this.f = fighter;
    this.g = game;
    const d = (this.d = DIFFICULTY[diffKey] || DIFFICULTY.normale);
    const r = Math.random();
    this.style = r < d.camp * 0.7 ? 'camper' : r < d.camp * 0.7 + 0.3 ? 'rusher' : 'reactor';
    this.skill = clamp(d.acc + rand(-0.08, 0.08), 0.3, 0.97);
    this.aggr = rand(0.6, 1.4);
    this.seen = new Map();
    this.phase = 'watch';
    this.t = 0;
    this.turnAt = 1;
  }

  /** Durata del giro completo (inclusi riparo e uscita nelle modalità "dentro il guscio"). */
  get turnDuration() {
    const m = this.f.cfg;
    return m.autoHideTurn ? m.hideIn + m.turnTime + m.hideOut : m.turnTime + 0.05;
  }
  get needTime() { return this.turnDuration + this.d.aim[1] + 0.25; }

  newRound(T) {
    this.t = 0;
    this.phase = 'watch';
    this.seen.clear();
    this.target = null;
    const lo = this.style === 'rusher' ? 0.03 : this.style === 'camper' ? 0.05 : 0.3;
    const hi = this.style === 'rusher' ? 0.55 : this.style === 'camper' ? 0.4 : 0.85;
    this.turnAt = clamp(rand(lo, hi) * T, 0.05, Math.max(0.05, T - this.needTime));
    if (this.g.round > 8) { this.turnAt = 0.05; } // dopo il round 8 tutti attaccano subito: niente stallo
    this.campFor = this.style === 'camper' ? rand(1.4, 3.6) : rand(0.25, 1.0);
    if (this.g.round > 8) this.campFor = 2.0;
    if (this.f.alive) { this.f.setHide(false); this.f.setTurn(false); this.f.aimTarget = null; }
  }

  // ---------------------------------------------------------------- percezione
  canSee() {
    const m = this.f.cfg;
    return this.f.hide < 0.3 || m.blind < 0.5;
  }

  perceive() {
    const f = this.f;
    const seeing = this.canSee();
    for (const o of this.g.fighters) {
      if (o === f || !o.alive || !seeing || !o.visiblyTurned) { this.seen.delete(o.id); continue; }
      if (!this.seen.has(o.id)) this.seen.set(o.id, { o, at: this.t + (this.g.round > 8 ? rand(0.05, 0.12) : rand(this.d.react[0], this.d.react[1])) });
    }
  }
  noticed() {
    const out = [];
    for (const r of this.seen.values()) if (this.t >= r.at && r.o.alive && r.o.visiblyTurned) out.push(r.o);
    return out;
  }

  // ---------------------------------------------------------------- decisioni
  update(dt) {
    const f = this.f, g = this.g, d = this.d;
    if (!f.alive) return;
    this.t += dt;
    this.perceive();
    const left = g.timeLeft;
    const noticed = this.noticed();
    const targets = noticed.filter((o) => o.vulnerableTo(f));
    const safe = targets.filter((o) => !o.canShoot);
    const danger = targets.filter((o) => o.canShoot);

    switch (this.phase) {
      case 'watch': {
        if (f.hide > 0.3 && !f.hideHeld) break; // sta ancora uscendo dal riparo
        if (f.turn > 0.02) break;
        const done = f.firedRound > 0;
        let go = false;
        if (!done) {
          if (left <= this.needTime + 0.2) go = true;
          else if (this.t >= this.turnAt) go = true;
          else if (safe.length && chance(dt * (2.5 + 3 * d.camp) * this.aggr)) go = true;
          else if (danger.length && chance(dt * 0.35 * this.aggr)) go = true;
        } else if (safe.length && left > this.needTime && chance(dt * 1.3 * this.aggr)) go = true;
        if (go) this.engage();
        break;
      }
      case 'engage':
      case 'aim': {
        this.pickTarget(targets, safe);
        if (f.canFireNow) {
          if (this.phase === 'engage') { this.phase = 'aim'; this.aimStart = this.t; }
          if (this.target && this.t >= this.fireAt) this.shoot();
          else if (!this.target) {
            const waited = this.t - (this.aimStart ?? this.t);
            if (this.firedBefore) { if (waited >= this.campFor * 0.5 || left < 0.6) this.leave(); }
            else if (waited >= this.campFor || left <= 0.55 + d.aim[1] * 0.4) this.shoot(true);
          }
        } else if (this.phase === 'aim' && !f.canShoot) this.afterShot();
        else if (f.turnGoal === 0 && !f.turning && f.turn === 0) this.phase = 'watch';
        break;
      }
      case 'recover':
        if (this.t >= this.recoverAt) this.afterShot();
        break;
      case 'hiding':
        if (this.t >= this.hideUntil) { f.setHide(false); this.leave(); }
        break;
      case 'away':
        if (f.turn === 0 && f.hide < 0.25) this.phase = 'watch';
        break;
      default: break;
    }
  }

  engage() {
    const f = this.f;
    f.setHide(false);
    f.setTurn(true);
    this.phase = 'engage';
    this.firedBefore = f.firedRound > 0;
    this.aimStart = null;
    this.target = null;
    this.fireAt = 0;
  }

  pickTarget(targets, safe) {
    const f = this.f;
    if (this.target && !(this.target.alive && targets.includes(this.target))) { this.target = null; f.aimTarget = null; }
    if (this.target) return;
    // se c'è qualcuno che ha già sparato (non può rispondere) lo preferisce
    const pool = safe.length && chance(0.8) ? safe : targets;
    if (!pool.length) return;
    this.target = pick(pool);
    f.aimTarget = this.target;
    this.fireAt = this.t + (this.g.round > 8 ? rand(0.05, 0.12) : rand(this.d.aim[0], this.d.aim[1]));
  }

  shoot(air = false) {
    const f = this.f, g = this.g;
    if (air || !this.target) g.fire(f, null, null);
    else {
      const t = this.target;
      const hit = chance(clamp(this.skill + (t.canShoot ? 0 : 0.07), 0.2, 0.97)) && t.vulnerableTo(f);
      g.fire(f, hit ? t : null, t);
    }
    this.phase = 'recover';
    this.recoverAt = this.t + rand(0.08, 0.4);
    this.target = null;
  }

  afterShot() {
    const f = this.f, d = this.d;
    const m = f.cfg;
    const threats = this.noticed().filter((o) => o.canShoot && o.vulnerableTo(f));
    if (!m.autoHideTurn && threats.length && chance(d.hide)) {
      f.setHide(true);
      this.phase = 'hiding';
      this.hideUntil = this.t + rand(0.45, 1.1);
    } else this.leave();
  }

  leave() {
    const f = this.f;
    f.aimTarget = null;
    f.setTurn(false);
    this.phase = 'away';
    this.target = null;
  }
}
