// Regole del gioco, round e risoluzione dei colpi.
//  - Cerchio di combattenti fermi, di spalle, ognuno davanti a uno specchio infrangibile.
//  - Ogni round ha un tempo (30 → 2 s): entro la fine ci si deve girare e sparare almeno una volta (un colpo per ogni giro).
//  - Chi non fa nessuna azione viene eliminato. Si colpisce solo chi è girato verso di te (chi può vederti o spararti).
//  - Spari oppure ti ripari (abbassi / sparisci / testa dentro / sottoterra...): mai le due cose insieme.
import * as THREE from 'three';
import { MODES, TIMER, FIGHTER_COLORS, BOT_NAMES } from './config.js';
import { buildArena, ringRadius } from './arena.js';
import { Fighter } from './fighter.js';
import { BotBrain } from './ai.js';
import { clamp, rand, shuffle, PI } from './util.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _ray = new THREE.Raycaster();

export class Game {
  constructor({ renderer, scene, camera, rig, fx, sound }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.rig = rig;
    this.fx = fx;
    this.sound = sound;
    this.world = new THREE.Group();
    scene.add(this.world);

    this.listeners = [];
    this.input = { turn: false, fire: false, hide: false, zoom: false, mx: 0, my: 0, px: 0, py: 0, w: 1, h: 1 };
    this.t = 0;
    this.timeScale = 1;
    this.fighters = [];
    this.brains = new Map();
    this.pending = [];
    this.mode = null;
    this.settings = null;
    this.phase = 'idle';
    this.demo = true;
    this.human = null;
    this.view = null;
    this.arena = null;
    this.round = 0;
    this.timeLeft = 0;
    this.roundT = 30;
    this.elapsed = 0;
    this.result = null;
    this._lastTick = -1;
    this.stats = { shots: 0, kills: 0 };
  }

  on(fn) { this.listeners.push(fn); }
  emit(type, data = {}) { for (const l of this.listeners) l(type, data); }

  // ------------------------------------------------------------------ costruzione
  unload() {
    if (this.arena) {
      this.fighters.forEach((f) => f.dispose());
      this.arena.dispose();
    }
    this.rig.setFighter(null);
    this.world.clear();
    this.fx.clear();
    this.fighters = [];
    this.brains.clear();
    this.pending = [];
    this.arena = null;
    this.human = null;
    this.view = null;
  }

  /** Carica una modalità: arena + combattenti. `demo` = nessun giocatore umano (anteprima nel menu). */
  load(modeId, settings, { demo = true, size } = {}) {
    this.unload();
    const mode = MODES[modeId];
    this.mode = mode;
    this.settings = { ...settings };
    this.demo = demo;
    const n = clamp(settings.players, 3, 10);
    const variant = settings.batVariant;
    const th = mode.id === 'bat' && variant === 'monkey' ? mode.themeMonkey : mode.theme;

    // scena
    this.scene.background = new THREE.Color(th.bg);
    this.scene.fog = new THREE.Fog(th.fog[0], th.fog[1], th.fog[2]);

    // arena (+ cattura ambiente per le cromature)
    this.arena = buildArena(mode, n, { variant, size: size || { w: 1024, h: 768 }, viewSeat: 0 });
    this.world.add(this.arena.group);
    const env = this.arena.captureEnv(this.renderer, this.scene);

    // combattenti
    const names = shuffle(BOT_NAMES);
    for (let i = 0; i < n; i++) {
      const isHuman = !demo && i === 0;
      const f = new Fighter(this, i, this.arena.seats[i], {
        name: isHuman ? 'TU' : names[(i - 1 + names.length) % names.length],
        color: FIGHTER_COLORS[i % FIGHTER_COLORS.length],
        isHuman, cfg: mode, env, variant, railY: mode.railY,
      });
      this.world.add(f.holder);
      this.fighters.push(f);
    }
    this.human = demo ? null : this.fighters[0];
    this.view = this.fighters[0];

    // la camera del riflesso vede anche il corpo del giocatore (layer 1) ma non il viewmodel (layer 2)
    for (const rf of [this.arena.reflector, ...this.arena.reflectors2].filter(Boolean)) {
      const rc = rf.getReflectionCamera(this.camera);
      rc.layers.disableAll();
      rc.layers.enable(0);
      rc.layers.enable(1);
    }
    this.rig.setFighter(this.view, variant);
    this.rig.setMode('first');
    this.fx.camera = this.camera;

    this.phase = 'idle';
    this.round = 0;
    this.result = null;
    this.timeScale = 1;
    this.sound.setMuffle(0);
  }

  get alive() { return this.fighters.filter((f) => f.alive); }
  get botsOnly() { return this.demo; }

  // ------------------------------------------------------------------ partita
  startMatch() {
    this.brains.clear();
    this.fighters.forEach((f) => f.reset());
    this.fx.clear();
    for (const f of this.fighters) {
      if (!f.isHuman) this.brains.set(f, new BotBrain(f, this, this.settings.difficulty));
    }
    for (const f of this.fighters) f.setFirstPerson(false);
    this.rig.setFighter(this.view, this.settings.batVariant);
    this.rig.setMode('first');
    this.round = 0;
    this.result = null;
    this.stats = { shots: 0, kills: 0 };
    this.phase = 'countdown';
    this.phaseT = 0;
    this._cd = 4;
    this.timeScale = 1;
    this.emit('matchStart');
  }

  roundTime(r) {
    if (r > 12) return Math.max(0.45, 2 - 0.12 * (r - 12)); // morte improvvisa: il tempo scende sotto i 2 s e chi è lento non fa in tempo
    if (this.settings.timerMode === 'random') return Math.max(2, Math.round((2 + 28 * Math.pow(Math.random(), 1.35)) * 2) / 2);
    return Math.max(TIMER.min, Math.round(this.settings.startTime * Math.pow(TIMER.decay, r - 1)));
  }

  startRound() {
    this.round++;
    this.roundT = this.roundTime(this.round);
    this.timeLeft = this.roundT;
    this.elapsed = 0;
    this.settle = 0;
    this._lastTick = Math.ceil(this.roundT) + 1;
    this.phase = 'round';
    for (const f of this.alive) {
      f.newRound();
      f.roundsSurvived = this.round - 1;
      if (f.isHuman) { f.setTurn(false); f.setHide(false); }
    }
    for (const f of this.alive) { const b = this.brains.get(f); if (b) b.newRound(this.roundT); }
    this.emit('roundStart', { round: this.round, T: this.roundT });
  }

  endRound(reason) {
    if (this.phase !== 'round') return;
    this.phase = 'between';
    this.phaseT = 0;
    this.pendingResolveAll();
    if (reason === 'time') this.emit('timeUp');
    // chi non ha fatto nessuna azione è eliminato (tranne quando la partita è già decisa: un solo superstite)
    const lazy = reason === 'last' ? [] : this.alive.filter((f) => f.firedRound === 0);
    for (const f of lazy) this.eliminate(f, 'inattivo', null);
    for (const f of this.alive) { f.setHide(false); f.setTurn(false); f.aimTarget = null; }
    const left = this.alive;
    this.emit('roundEnd', { round: this.round, reason, lazy });
    this.over = left.length <= 1;
  }

  finishMatch() {
    this.phase = 'over';
    const left = this.alive;
    const winner = left.length === 1 ? left[0] : null;
    this.result = {
      winner, draw: !winner, humanWon: !!(this.human && winner === this.human),
      rounds: this.round, humanDeath: this.human && !this.human.alive ? { cause: this.human.deathCause, by: this.human.killedBy } : null,
    };
    this.emit('matchEnd', this.result);
  }

  // ------------------------------------------------------------------ aggiornamento
  update(rawDt) {
    const dt = Math.min(0.05, rawDt) * this.timeScale;
    this.t += dt;
    this.fx.update(dt);
    if (this.arena) this.arena.update(this.t, dt);

    switch (this.phase) {
      case 'countdown': {
        this.phaseT += dt;
        const n = Math.ceil(this._cd - this.phaseT);
        if (n !== this._cdShown) { this._cdShown = n; this.emit('countdown', { n }); }
        if (this.phaseT >= this._cd) this.startRound();
        break;
      }
      case 'round': {
        this.elapsed += dt;
        this.timeLeft -= dt;
        this.processHuman(dt);
        for (const f of this.alive) { const b = this.brains.get(f); if (b) b.update(dt); }
        // tic-tac
        const sec = Math.ceil(this.timeLeft);
        if (sec !== this._lastTick && sec >= 0) { this._lastTick = sec; this.emit('tick', { sec, urgent: sec <= 5 }); }
        break;
      }
      case 'between': {
        this.phaseT += dt;
        if (this.phaseT >= (this.over ? 2.6 : 2.4)) {
          if (this.over) this.finishMatch(); else this.startRound();
        }
        break;
      }
      case 'over': {
        this.phaseT += dt;
        if (this.demo && this.phaseT > 4.5) this.startMatch();
        break;
      }
      default: break;
    }

    for (const f of this.fighters) f.update(dt, this.t);
    this.resolvePending();

    if (this.phase === 'round') {
      // fine anticipata: tutti hanno agito e nessuno è più esposto
      const alive = this.alive;
      const allDone = alive.every((f) => f.firedRound > 0);
      const calm = alive.every((f) => f.turn < 0.02 && f.hide < 0.05) && this.pending.length === 0;
      this.settle = allDone && calm ? this.settle + dt : 0;
      if (alive.length <= 1) this.endRound('last');
      else if (this.timeLeft <= 0) this.endRound('time');
      else if (this.settle > 0.9) this.endRound('done');
    }
    // i comandi "a scatto" valgono solo durante il round (niente giri o colpi "in coda")
    if (this.phase !== 'round') { this.input.turn = false; this.input.fire = false; }
  }

  // ------------------------------------------------------------------ input del giocatore
  processHuman(dt) {
    const h = this.human, inp = this.input;
    if (!h || !h.alive) { inp.turn = inp.fire = false; return; }
    if (inp.turn) { h.toggleTurn(); inp.turn = false; }
    h.setHide(inp.hide);
    if (inp.fire) { this.humanFire(); inp.fire = false; }
    this.rig.zoom = inp.zoom ? Math.min(1, this.rig.zoom + dt * 5) : Math.max(0, this.rig.zoom - dt * 6);
    h.aimManual = true;
    h.aimYawGoal = this.rig.lookYaw * (this.mode.kind === 'bat' ? 1 : 1);
    h.aimPitchGoal = this.rig.lookPitch;
  }

  humanFire() {
    const h = this.human;
    if (this.phase !== 'round' || !h || !h.alive) return;
    if (h.turn < 0.96) { this.emit('hint', { text: 'Girati verso il centro per sparare  [SPAZIO]' }); this.sound.dryFire(); return; }
    if (h.hide > 0.22) { this.emit('hint', { text: `Sei ${this.mode.hideState.toLowerCase()}: o spari o ti ripari, mai insieme` }); this.sound.dryFire(); return; }
    if (!h.canShoot) { this.emit('hint', { text: 'Un colpo per ogni giro: girati di nuovo (SPAZIO due volte)' }); this.sound.dryFire(); return; }
    const pick = this.pickTarget(this.input.mx, this.input.my);
    this.fire(h, pick.victim, pick.aimed, { end: pick.end, ricochet: pick.ricochet });
  }

  /** Bersaglio sotto il mirino (test in spazio-schermo con raggio generoso: è il mirino a "ballare", non il bersaglio). */
  pickTarget(mx, my) {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const { w, h } = this.input;
    const cx = (mx * 0.5 + 0.5) * w, cy = (-my * 0.5 + 0.5) * h;
    const assist = this.settings.assist ? 1.9 : 1.15;
    const right = _v.set(1, 0, 0).applyQuaternion(cam.quaternion);
    let bestV = null, bestVd = Infinity, bestA = null, bestAd = Infinity;
    for (const o of this.fighters) {
      if (o === this.human || !o.alive) continue;
      const pts = o.cfg.hit.pts;
      const a = o.localToWorld(pts[0][0], pts[0][1], pts[0][2], new THREE.Vector3());
      const b = o.localToWorld(pts[1][0], pts[1][1], pts[1][2], new THREE.Vector3());
      const pa = a.clone().project(cam), pb = b.clone().project(cam);
      if (pa.z > 1 || pb.z > 1) continue;
      const ax = (pa.x * 0.5 + 0.5) * w, ay = (-pa.y * 0.5 + 0.5) * h;
      const bx = (pb.x * 0.5 + 0.5) * w, by = (-pb.y * 0.5 + 0.5) * h;
      const side = a.clone().addScaledVector(right, o.cfg.hit.r).project(cam);
      const rpx = Math.hypot((side.x * 0.5 + 0.5) * w - ax, (-side.y * 0.5 + 0.5) * h - ay) * assist + 6;
      // distanza punto-segmento
      const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1;
      const tt = clamp(((cx - ax) * vx + (cy - ay) * vy) / L2, 0, 1);
      const d = Math.hypot(cx - (ax + vx * tt), cy - (ay + vy * tt)) / rpx;
      if (d <= 1) {
        if (o.vulnerableTo(this.human)) { if (d < bestVd) { bestVd = d; bestV = o; } } else if (d < bestAd) { bestAd = d; bestA = o; }
      }
    }
    // raggio per i colpi a vuoto / rimbalzi sugli specchi
    _ray.setFromCamera(new THREE.Vector2(mx, my), cam);
    const rc = this.rayMirror(_ray.ray.origin, _ray.ray.direction);
    const end = rc ? rc.point : _ray.ray.origin.clone().addScaledVector(_ray.ray.direction, 16);
    return { victim: bestV, aimed: bestV || bestA, end, ricochet: !bestV && !bestA ? rc : null };
  }

  /** Primo specchio (non il mio) colpito dal raggio: gli specchi sono infrangibili, il colpo rimbalza. */
  rayMirror(o, d) {
    let best = null, bt = 1e9;
    for (const m of this.arena.mirrors) {
      if (m.seat.index === 0 && this.human) continue;
      const n = _v2.copy(m.seat.out).negate();           // normale verso l'interno
      const denom = d.dot(n);
      if (denom >= -1e-4) continue;
      const t = _v.copy(m.center).sub(o).dot(n) / denom;
      if (t <= 0.2 || t >= bt) continue;
      const p = o.clone().addScaledVector(d, t);
      const lx = (p.x - m.center.x) * m.seat.out.z - (p.z - m.center.z) * m.seat.out.x; // componente lungo la tangente
      const ly = p.y - m.center.y;
      if (Math.abs(lx) <= this.mode.mirror.w / 2 && Math.abs(ly) <= this.mode.mirror.h / 2) { bt = t; best = { point: p, normal: n.clone() }; }
    }
    return best;
  }

  // ------------------------------------------------------------------ colpi
  /** Il combattente `s` spara. `target` = chi viene davvero colpito (o null); `aimed` = chi voleva colpire. */
  fire(s, target, aimed, opts = {}) {
    if (!s.canFireNow) return false;
    s.canShoot = false; s.shots++; s.firedRound++; s.recoil = 1; s.flash = 1;
    this.stats.shots += s === this.human ? 1 : 0;
    const from = new THREE.Vector3();
    if (s === this.human && this.rig.vm) this.rig.vm.muzzle.getWorldPosition(from); else s.muzzleWorld(from);
    let to = new THREE.Vector3();
    let spark = null;
    if (target) {
      target.chest(to);
      const travel = from.distanceTo(to) / 85;
      this.pending.push({ at: this.t + travel, s, target });
    } else if (aimed) {
      aimed.chest(to);
      if (!aimed.vulnerableTo(s)) spark = { point: to.clone(), normal: _v2.copy(s.seat.pos).sub(to).normalize().clone() }; // colpo su schiena/specchio/riparo
      else to.add(new THREE.Vector3(rand(-0.9, 0.9), rand(-0.4, 0.5), rand(-0.9, 0.9))); // mancato
    } else if (opts.end) {
      to.copy(opts.end);
      if (opts.ricochet) spark = opts.ricochet;
    } else {
      // a vuoto: il colpo parte verso il centro del cerchio
      to.copy(from).addScaledVector(s.forward(_v2), 14);
    }
    this.fx.tracer(from, to, 0xffe9b0, 0.14, s === this.human ? 0.012 : 0.02);
    this.fx.flash(from, 0.8);
    if (spark) {
      this.fx.sparks(spark.point, spark.normal, 0xbfe6ff, 16);
      this.fx.pulse(spark.point, 0xbfe6ff, 0.5, 0.35);
      setTimeout(() => this.sound.ricochet(this.panOf(spark.point)), 70);
      this.emit('ricochet', { s, point: spark.point });
    }
    this.sound.shot(this.panOf(from), s === this.human);
    if (s === this.human) { this.rig.shake(0.9); this.emit('myShot', { target, aimed }); }
    this.emit('shot', { s, target, aimed });
    return true;
  }

  panOf(p) {
    const cam = this.camera;
    const right = _v.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const d = _v2.copy(p).sub(cam.position).normalize();
    const side = d.dot(right) * (this.mode.kind === 'bat' ? -1 : 1);
    return clamp(side * 0.9, -1, 1);
  }

  resolvePending() {
    if (!this.pending.length) return;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (this.t < p.at) continue;
      this.pending.splice(i, 1);
      if (p.target.alive && p.target.hide < 0.5) this.eliminate(p.target, 'colpito', p.s);
      else this.emit('dodged', { s: p.s, target: p.target });
    }
  }
  pendingResolveAll() {
    for (const p of this.pending.splice(0)) if (p.target.alive && p.target.hide < 0.5) this.eliminate(p.target, 'colpito', p.s);
  }

  eliminate(f, cause, by) {
    if (!f.alive) return;
    f.die(cause, by);
    if (by) { by.kills++; if (by === this.human) this.stats.kills++; }
    const c = f.chest(new THREE.Vector3());
    this.fx.burst(c, f.color, cause === 'colpito' ? 34 : 22, 4.2, 0.9, 5);
    this.fx.pulse(c, f.color, 1.6, 0.6);
    this.fx.flash(c, 1.3, 0xffffff, 0.12);
    this.sound.hit(this.panOf(c));
    if (f === this.human) {
      this.rig.hurt();
      this.rig.shake(1.4);
      this.sound.setMuffle(0);
      setTimeout(() => { if (this.human === f && !f.alive) { f.setFirstPerson(false); this.rig.setMode('orbit'); } }, 1100);
    }
    this.emit('eliminated', { f, cause, by });
  }

  // ------------------------------------------------------------------ callback dei combattenti (suoni)
  onTurnStart(f) {
    const p = this.panOf(f.localToWorld(0, 1.2, 0, _v));
    if (f === this.view && !this.demo) this.sound.turn(f.cfg.kind, 0);
    else this.sound.turn(f.cfg.kind, p * 0.8);
    this.emit('turnStart', { f });
  }
  onTurnComplete(f) { this.emit('turnDone', { f }); }
  onHideChange(f, hidden) {
    const p = f === this.view ? 0 : this.panOf(f.localToWorld(0, 1.0, 0, _v)) * 0.8;
    if (hidden) this.sound.hide(f.cfg.kind, p); else this.sound.unhide(f.cfg.kind, p);
    if (f === this.view && !this.demo) {
      this.sound.setMuffle(hidden ? this.mode.blind * (f.cfg.kind === 'mole' ? 1 : 0.6) : 0);
    }
    this.emit('hideChange', { f, hidden });
  }
}
