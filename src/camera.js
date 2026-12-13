// Regia della camera: prima persona sul combattente (con ondeggiamenti, giro, riparo...) oppure orbita da spettatore.
// La fluidità è tutto: ogni valore passa da uno smorzamento esponenziale indipendente dal frame-rate.
import * as THREE from 'three';
import { PI, clamp, lerp, damp, dampAngle, smooth, noise, wrapPI } from './util.js';
import { buildViewmodel } from './models.js';

const _p = new THREE.Vector3();
const _f = new THREE.Vector3();

export class CameraRig {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;
    camera.rotation.order = 'YXZ';
    camera.layers.enable(2); // layer 2 = viewmodel (visibile solo alla camera principale, non nello specchio)
    scene.add(camera);

    this.baseFov = 64;
    this.fov = 64;
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.lookYaw = 0; this.lookPitch = 0;
    this.zoom = 0;
    this.shakeAmt = 0;
    this.bob = 0;
    this.pos = new THREE.Vector3();
    this.first = true;
    this.vm = null;
    this.vmKind = null;
    this.orbit = { a: 0 };
    this.fx = { shell: 0, black: 0, sand: 0, wings: 0, cloak: 0, vignette: 0.25, hurt: 0 };
    this.mode = 'orbit';
    this.fighter = null;
    this.lookGoalYaw = 0;
    this.lookGoalPitch = 0;
  }

  /** Imposta il combattente di cui si vede il punto di vista. */
  setFighter(f, variantKey) {
    if (this.fighter && this.fighter !== f) this.fighter.setFirstPerson(false);
    this.fighter = f;
    this.first = true;
    this._setupVm(f ? f.cfg.kind === 'bat' && variantKey === 'monkey' ? 'monkey' : f.cfg.kind : null, f);
  }

  _setupVm(kind, f) {
    if (this.vm) { this.camera.remove(this.vm.group); this.vm = null; }
    if (!kind || !f) return;
    this.vm = buildViewmodel(kind, f.color);
    this.vm.setLayer(2);
    this.camera.add(this.vm.group);
  }

  setMode(m) { this.mode = m; this.first = true; }
  shake(a) { this.shakeAmt = Math.min(1.5, this.shakeAmt + a); }
  hurt() { this.fx.hurt = 1; }

  update(dt, t, ctx) {
    // schermi stretti (telefono in verticale): allarga il FOV verticale per mantenere ~85° orizzontali
    const asp = this.camera.aspect || 1.6;
    this.baseFov = asp < 1.3 ? Math.min(112, (2 * Math.atan(0.9 / asp) * 180) / Math.PI) : 64;
    if (this.mode === 'first' && this.fighter) this._first(dt, t, ctx);
    else this._orbit(dt, t, ctx);
    const cam = this.camera;
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
    this.fx.hurt = Math.max(0, this.fx.hurt - dt * 1.6);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 3.2);
  }

  // ------------------------------------------------------------ prima persona
  _first(dt, t, ctx) {
    const f = this.fighter, cfg = f.cfg, kind = cfg.kind, cam = this.camera;
    const inv = kind === 'bat' ? -1 : 1;
    const h = smooth(f.hide);
    const exp01 = clamp((f.exposure + 1) / 2);
    f.setFirstPerson(true);

    // --- posizione dell'occhio (segue la testa del modello)
    f.eyeWorld(_p);
    if (kind === 'ostrich') _p.y -= 0.28 * h;      // la camera scende sotto la sabbia
    if (kind === 'turtle') _p.y -= 0.02;
    // --- sguardo guidato dal mouse (parallasse + panoramica ai bordi)
    const mx = ctx.mx || 0, my = ctx.my || 0;
    const yawRange = lerp(0.3, 0.72, exp01) * (1 - 0.6 * h * (cfg.blind > 0.5 ? 1 : 0));
    const pitRange = lerp(0.16, 0.26, exp01);
    const dz = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.5) / 0.5; // zona morta centrale: il mirino non fa scappare i bersagli
    this.lookGoalYaw = -dz(mx) * yawRange * inv;
    this.lookGoalPitch = dz(my) * pitRange * inv;
    this.lookYaw = damp(this.lookYaw, this.lookGoalYaw, 7, dt);
    this.lookPitch = damp(this.lookPitch, this.lookGoalPitch, 7, dt);

    // --- ondeggiamento (la "regia" di ogni modalità)
    const sw = cfg.sway;
    const wild = cfg.wild ? 1 + 0.28 * Math.max(0, (ctx.round || 1) - 1) : 1;
    const aimCalm = 1 - 0.65 * smooth(clamp((f.exposure - 0.2) / 0.8)); // da girato il tremolio cala
    const zs = (1 + this.zoom * 0.6) * aimCalm; // lo zoom amplifica il disturbo
    const s = t * sw.speed;
    let px = noise(s, 1) * sw.pos * wild * zs;
    let py = noise(s * 1.3, 2) * sw.pos * 0.6 * wild * zs;
    let ry = noise(s * 0.9, 3) * sw.rot * wild * zs;
    let rx = noise(s * 1.1, 4) * sw.rot * 0.8 * wild * zs;
    let rz = noise(s * 0.7, 5) * sw.rot * 0.9 * wild;
    if (cfg.wild) { // specchi: deriva ampia e lenta, a tratti rapida
      const w2 = t * 0.31;
      px += Math.sin(w2 * 1.7) * 0.07 * wild; py += Math.sin(w2 * 2.3 + 1) * 0.03 * wild;
      ry += Math.sin(w2 * 1.3 + 0.5) * 0.035 * wild; rz += Math.sin(w2 * 0.9) * 0.025 * wild;
    }
    if (kind === 'bat') rz += Math.sin(t * 0.9) * 0.05; // pendolo
    if (kind === 'ostrich') { py += Math.sin(t * 1.4) * 0.05; rx += Math.sin(t * 1.4 + 0.5) * 0.02; }

    // --- spinta del giro: colpo di camera
    const turnVel = Math.abs(f.turn - (this._lastTurn ?? f.turn)) / Math.max(dt, 1e-4);
    this._lastTurn = f.turn;
    const whip = clamp(turnVel * 0.12, 0, 0.25);

    // --- direzione base (verso cui guarda il corpo) con piccolo ritardo elastico
    const baseYaw = f.yaw;
    if (this.first) {
      this.yaw = baseYaw; this.pos.copy(_p); this.first = false; this.fov = this.baseFov; this.lookYaw = this.lookGoalYaw = 0;
      this.roll = kind === 'bat' ? PI : 0; this._lastTurn = f.turn;
    }
    this.yaw = dampAngle(this.yaw, baseYaw, 26, dt);
    const yawLag = wrapPI(baseYaw - this.yaw);

    let pitch = this.lookPitch + rx;
    if (kind === 'ostrich') pitch += 0.55 * h;
    if (kind === 'mole') pitch += 0.12 * h;
    if (f.alive === false) pitch += 0.0;
    const yawTotal = this.yaw + this.lookYaw + ry;

    // --- posizione liscia
    this.pos.x = damp(this.pos.x, _p.x, 40, dt);
    this.pos.y = damp(this.pos.y, _p.y, 18, dt);
    this.pos.z = damp(this.pos.z, _p.z, 40, dt);
    const right = _f.set(Math.cos(yawTotal), 0, -Math.sin(yawTotal)); // asse "destra" del corpo
    cam.position.copy(this.pos).addScaledVector(right, px * -1 * inv);
    cam.position.y += py * inv;

    // --- scossa
    const sh = this.shakeAmt;
    if (sh > 0.001) {
      cam.position.x += (Math.random() - 0.5) * 0.02 * sh;
      cam.position.y += (Math.random() - 0.5) * 0.02 * sh;
      pitch += (Math.random() - 0.5) * 0.02 * sh;
    }

    // --- rotazione finale (YXZ): rollio = 0 oppure PI per i pipistrelli (mondo capovolto)
    const rollBase = kind === 'bat' ? PI : 0;
    this.roll = damp(this.roll ?? 0, rollBase + rz + yawLag * 0.18 * (f.turning ? 1 : 0) + whip * 0.0, 20, dt);
    cam.rotation.set(pitch, yawTotal + PI, this.roll);

    // --- FOV (zoom + effetti di modalità)
    let fov = this.baseFov;
    if (kind === 'turtle') fov *= 1 - 0.22 * h;
    fov += whip * 20;
    if (kind === 'mole') fov += 6 * h;
    const zf = lerp(1, 0.52, this.zoom);
    this.fov = damp(this.fov, fov * zf, 14, dt);

    // --- sovrapposizioni 2D (guscio, nero, sabbia, ali...)
    const fx = this.fx;
    const blind = cfg.blind;
    fx.shell = kind === 'turtle' ? h : 0;
    fx.black = kind === 'mole' ? smooth(clamp((h - 0.15) / 0.5)) : 0;
    fx.sand = kind === 'ostrich' ? smooth(clamp((h - 0.35) / 0.55)) : 0;
    fx.wings = kind === 'bat' ? h : 0;
    fx.cloak = kind === 'ghost' ? h : 0;
    fx.vignette = 0.22 + (cfg.wild ? 0.2 : 0) + (kind === 'bat' ? 0.1 : 0) + h * 0.15;
    fx.blind = blind;

    // --- viewmodel
    if (this.vm) {
      const ready = smooth(clamp((f.turn - 0.3) / 0.6)) * (1 - h);
      this.vm.update(ready, f.recoil, f.flash, h, t);
      this.vm.group.visible = f.alive;
    }
  }

  // ------------------------------------------------------------ orbita da spettatore
  _orbit(dt, t, ctx) {
    const cam = this.camera;
    const R = ctx.R || 2.5;
    const hi = ctx.high ?? 5.2;
    this.orbit.a += dt * 0.11;
    const a = this.orbit.a;
    const rr = R * 0.85;
    const target = _p.set(0, 1.0, 0);
    cam.position.set(Math.cos(a) * rr, hi + Math.sin(t * 0.3) * 0.3, Math.sin(a) * rr);
    cam.up.set(0, 1, 0);
    cam.lookAt(target);
    // lookAt aggiorna rotation: riporta ordine YXZ e roll 0
    this.fov = damp(this.fov, 58, 6, dt);
    this.fx.shell = this.fx.black = this.fx.sand = this.fx.wings = this.fx.cloak = 0;
    this.fx.vignette = 0.3;
    this.roll = 0;
    if (this.vm) this.vm.group.visible = false;
    this.first = true;
  }
}
