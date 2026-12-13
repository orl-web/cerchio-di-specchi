// Un combattente: macchina a stati (giro, riparo, colpo) + modello 3D + animazione.
// Regole base: si guarda lo specchio (di spalle); ci si può girare verso il centro; un colpo per ogni giro;
// ci si può ripararsi (abbassarsi / sparire / testa dentro / sottoterra...) ma allora non si può sparare.
import * as THREE from 'three';
import { createCreature, buildHat, buildDeadMarker } from './models.js';
import { clamp, lerp, approach, smooth, damp, PI, rand } from './util.js';

const _v = new THREE.Vector3();

export class Fighter {
  constructor(game, index, seat, { name, color, isHuman = false, cfg, env, variant, railY }) {
    this.game = game;
    this.index = index;
    this.id = index;
    this.seat = seat;
    this.name = name;
    this.color = color;
    this.isHuman = isHuman;
    this.cfg = cfg;

    this.creature = createCreature(cfg.kind, { color, env, variant, railY, panelW: 2 * seat.pos.length() * Math.sin(Math.PI / game.arena.seats.length) * 0.985 });
    this.holder = new THREE.Group();
    this.holder.position.copy(seat.pos);
    this.holder.rotation.y = seat.angle;
    this.holder.add(this.creature.root);

    this.pose = { t: 0, hide: 0, ready: 0, recoil: 0, flash: 0, aimYaw: 0, aimPitch: 0, dead: 0 };
    this.phase = Math.random() * 10;
    this.firstPerson = false;

    this.reset();
  }

  /** Riporta tutto allo stato iniziale della partita. */
  reset() {
    this.alive = true;
    this.turn = 0; this.turnGoal = 0; this.turnSign = 1;
    this.hide = 0; this.hideHeld = false;
    this.canShoot = false; this._armed = false;
    this.firedRound = 0; this.turnsRound = 0;
    this.shots = 0; this.kills = 0; this.hitsTaken = 0;
    this.recoil = 0; this.flash = 0;
    this.aimYaw = 0; this.aimPitch = 0; this.aimTarget = null; this.aimManual = false;
    this.dead = 0; this.deathCause = null; this.killedBy = null; this.roundsSurvived = 0;
    this.dying = false;
    this.holder.visible = true;
    this.holder.rotation.y = this.seat.angle;
    this.creature.root.rotation.set(0, 0, 0);
    this.creature.root.position.set(0, 0, 0);
    this.creature.setOpacity(1); this._op = 1;
    if (this.marker) { this.marker.parent && this.marker.parent.remove(this.marker); this.marker = null; }
    this._lastHidden = false;
  }

  // ------------------------------------------------------------------ geometria
  get yaw() { return this.seat.angle + this.turnSign * PI * smooth(this.turn); }
  forward(out = new THREE.Vector3()) { const y = this.yaw; return out.set(Math.sin(y), 0, Math.cos(y)); }
  /** 1 = rivolto verso il centro (fronte esposta), -1 = di spalle. */
  get exposure() { return -Math.cos(PI * smooth(this.turn)); }

  /** Punto sul corpo (coordinate locali del combattente) → mondo. */
  localToWorld(x, y, z, out = new THREE.Vector3()) {
    const yw = this.yaw, s = Math.sin(yw), c = Math.cos(yw);
    return out.set(this.seat.pos.x + x * c + z * s, y, this.seat.pos.z - x * s + z * c);
  }
  chest(out = new THREE.Vector3()) { const p = this.cfg.hit.pts[0]; return this.localToWorld(p[0], p[1], p[2], out); }
  head(out = new THREE.Vector3()) { const p = this.cfg.hit.pts[1]; return this.localToWorld(p[0], p[1], p[2], out); }

  eyeWorld(out = new THREE.Vector3()) {
    this.holder.updateMatrixWorld(true);
    return this.creature.eye.getWorldPosition(out);
  }
  muzzleWorld(out = new THREE.Vector3()) {
    this.holder.updateMatrixWorld(true);
    return this.creature.muzzle.getWorldPosition(out);
  }

  // ------------------------------------------------------------------ stato
  /** Visibile e girato verso il centro: chi guarda lo specchio lo vede girato. */
  get visiblyTurned() { return this.alive && this.hide < 0.4 && this.exposure > 0.35; }
  get hidden() { return this.hide > 0.45; }
  get turning() { return this.turn !== this.turnGoal; }
  get isTurnedIn() { return this.turn >= 0.96; }

  /** Può essere colpito da `shooter`? Solo chi mostra la fronte (può vedere o sparare). */
  vulnerableTo(shooter) {
    if (!this.alive || this.hide >= 0.4) return false;
    const f = this.forward(_v);
    const dx = shooter.seat.pos.x - this.seat.pos.x, dz = shooter.seat.pos.z - this.seat.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    return (f.x * dx + f.z * dz) / d > 0.18;
  }
  /** Può sparare adesso? */
  get canFireNow() { return this.alive && this.canShoot && this.turn >= 0.96 && this.hide <= 0.22; }

  setTurn(inward) {
    if (!this.alive) return;
    this.turnGoal = inward ? 1 : 0;
  }
  toggleTurn() { this.setTurn(this.turnGoal < 0.5); }
  setHide(on) { this.hideHeld = !!on; }

  // ------------------------------------------------------------------ aggiornamento
  update(dt, t) {
    const m = this.cfg;
    const g = this.game;
    this.recoil = Math.max(0, this.recoil - dt * 4.2);
    this.flash = Math.max(0, this.flash - dt * 14);

    if (!this.alive) {
      if (m.id === 'mirror') {
        // statua: continua a "respirare" e si rimette di spalle, indistinguibile da un vivo
        this.turnGoal = 0; this.hideHeld = false;
        this._rotate(dt, m);
      } else {
        this.dead = Math.min(1, this.dead + dt / 0.9);
      }
      this._applyPose(dt, t);
      return;
    }

    // 1) riparo
    const turning = this.turn !== this.turnGoal;
    let hideGoal = this.hideHeld ? 1 : 0;
    if (m.autoHideTurn && turning) hideGoal = 1;
    const was = this.hide;
    this.hide = approach(this.hide, hideGoal, dt / (hideGoal > this.hide ? m.hideIn : m.hideOut));
    const hiddenNow = this.hide > 0.5;
    if (hiddenNow !== this._lastHidden) {
      this._lastHidden = hiddenNow;
      g.onHideChange && g.onHideChange(this, hiddenNow);
    }

    // 2) rotazione
    this._rotate(dt, m);

    // 3) armamento: un colpo per ogni giro
    if (this.turn >= 0.999 && !this._armed) { this._armed = true; this.canShoot = true; this.turnsRound++; g.onTurnComplete && g.onTurnComplete(this); }
    if (this.turn < 0.5) { this._armed = false; this.canShoot = false; }

    this._applyPose(dt, t);
  }

  _rotate(dt, m) {
    if (this.turn === this.turnGoal) return;
    const can = m.autoHideTurn ? this.hide >= 0.97 || !this.alive : this.hide < 0.3 || !this.alive;
    if (!can) return;
    if (this.turn === 0 && this.turnGoal === 1) {
      this.turnSign = Math.random() < 0.5 ? 1 : -1;
      this.game.onTurnStart && this.game.onTurnStart(this);
    }
    this.turn = approach(this.turn, this.turnGoal, dt / m.turnTime);
  }

  _applyPose(dt, t) {
    const m = this.cfg;
    this.holder.rotation.y = this.yaw;
    const p = this.pose;
    p.t = t + this.phase;
    p.hide = this.hide;
    p.ready = smooth(clamp((this.turn - 0.3) / 0.6)) * (1 - smooth(this.hide));
    p.recoil = this.recoil;
    p.flash = this.flash;

    // mira del braccio: verso il bersaglio (bot) oppure la direzione scelta dal giocatore
    let gy = 0, gp = 0;
    if (!this.aimManual && this.aimTarget && this.aimTarget.alive) {
      const from = this.localToWorld(-0.28, m.hit.pts[0][1] + 0.1, 0.0, _v);
      const tp = this.aimTarget.chest(new THREE.Vector3());
      const dx = tp.x - from.x, dz = tp.z - from.z, dy = tp.y + 0.15 - from.y;
      const yw = this.yaw, c = Math.cos(yw), s = Math.sin(yw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      gy = Math.atan2(lx, lz);
      gp = Math.atan2(dy, Math.hypot(lx, lz));
    } else if (this.aimManual) { gy = this.aimYawGoal || 0; gp = this.aimPitchGoal || 0; }
    this.aimYaw = damp(this.aimYaw, clamp(gy, -1.5, 1.5), 16, dt);
    this.aimPitch = damp(this.aimPitch, clamp(gp, -0.9, 0.9), 16, dt);
    p.aimYaw = this.aimYaw;
    p.aimPitch = this.aimPitch;

    // morte
    const root = this.creature.root;
    if (!this.alive && m.id !== 'mirror') {
      const d = this.dead, e = d * d;
      switch (m.kind) {
        case 'bat': root.position.y = -e * 3.6; root.rotation.x = e * 0.8; break;
        case 'mole': p.hide = Math.max(p.hide, smooth(d)); break;
        case 'ostrich': root.rotation.z = e * 1.4; root.position.y = -e * 0.4; break;
        case 'ghost': root.position.y = -e * 1.4; root.rotation.x = e * 1.0; break;
        default: root.rotation.x = e * (this.turnSign > 0 ? 1.15 : -1.15); root.position.y = -e * 1.3;
      }
      if (d >= 1 && this.holder.visible) {
        this.holder.visible = false;
        this._placeMarker();
      }
    }
    p.dead = this.dead;

    // opacità: mantello (invisibile) e riflesso traslucido di chi gioca (così non nasconde chi gli sta dietro)
    let op = 1;
    if (m.kind === 'ghost') op = Math.max(this.firstPerson ? 0.1 : 0, 1 - smooth(this.hide));
    const ghostSelf = this.firstPerson && this.alive;
    if (ghostSelf) op = Math.min(op, 0.11);
    if (Math.abs(op - this._op) > 0.004 || ghostSelf !== this._ghost) { this._op = op; this._ghost = ghostSelf; this.creature.setOpacity(op, ghostSelf); }
    this.creature.update(p);
  }

  _placeMarker() {
    if (this.marker) return;
    const m = this.cfg;
    const mk = m.kind === 'ghost' ? buildHat(this.color) : buildDeadMarker(this.color);
    mk.position.copy(this.seat.pos);
    if (m.kind === 'ghost') { mk.rotation.y = rand(0, 6); mk.position.y = 0.0; }
    if (m.kind === 'bat') mk.position.y = 0;
    this.game.world.add(mk);
    this.marker = mk;
  }

  /** Eliminazione: chiamata dal gioco. */
  die(cause, by) {
    if (!this.alive) return;
    this.alive = false;
    this.deathCause = cause;
    this.killedBy = by || null;
    this.canShoot = false;
    this.aimTarget = null;
    this.dead = 0;
    this.hideHeld = false;
    if (this.cfg.id === 'mirror') this.turnGoal = 0;
  }

  /** Nel primo giocatore il corpo si vede solo nello specchio (layer 1): così la camera non entra nella testa. */
  setFirstPerson(on) {
    if (this.firstPerson === on) return;
    this.firstPerson = on;
    this.creature.root.traverse((o) => o.layers.set(on ? 1 : 0));
  }

  newRound() {
    this.firedRound = 0;
    this.turnsRound = 0;
    this.aimTarget = null;
  }

  dispose() {
    this.holder.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((mm) => { if (mm.map && !mm.map.userData?.shared) mm.map = null; mm.dispose(); });
      }
    });
  }
}
