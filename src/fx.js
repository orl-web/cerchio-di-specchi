// Effetti visivi leggeri: particelle (scintille, polvere, coriandoli), tracce dei proiettili, lampi, onde d'urto.
import * as THREE from 'three';
import { rand } from './util.js';

let _flashTex = null;
export function flashTexture() {
  if (_flashTex) return _flashTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,230,170,0.9)');
  grad.addColorStop(0.6, 'rgba(255,150,60,0.25)');
  grad.addColorStop(1, 'rgba(255,100,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  // raggi
  g.strokeStyle = 'rgba(255,240,200,0.9)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(32, 4); g.lineTo(32, 60); g.moveTo(4, 32); g.lineTo(60, 32);
  g.stroke();
  _flashTex = new THREE.CanvasTexture(c);
  _flashTex.colorSpace = THREE.SRGBColorSpace;
  return _flashTex;
}

let _dotTex = null;
/** Punto morbido e rotondo per le particelle (niente quadrati). */
export function dotTexture() {
  if (_dotTex) return _dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  _dotTex = new THREE.CanvasTexture(c);
  _dotTex.colorSpace = THREE.SRGBColorSpace;
  return _dotTex;
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'fx';
    scene.add(this.group);
    this.camera = null;

    // ---- particelle
    this.max = 900;
    this.pos = new Float32Array(this.max * 3).fill(-9999);
    this.col = new Float32Array(this.max * 3);
    this.vel = new Float32Array(this.max * 3);
    this.base = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.maxLife = new Float32Array(this.max).fill(1);
    this.grav = new Float32Array(this.max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.16, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    // ---- tracce (box sottili)
    this.tracers = [];
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({
        color: 0xffe9b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      m.visible = false;
      m.frustumCulled = false;
      this.group.add(m);
      this.tracers.push({ m, t: 0, life: 0.12 });
    }

    // ---- onde d'urto (anelli che guardano la camera)
    this.pulses = [];
    const ringGeo = new THREE.RingGeometry(0.82, 1, 40);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      }));
      m.visible = false;
      m.frustumCulled = false;
      this.group.add(m);
      this.pulses.push({ m, t: 0, life: 0.5, size: 1 });
    }

    // ---- lampi (sprite)
    this.flashes = [];
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: flashTexture(), color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      s.visible = false;
      this.group.add(s);
      this.flashes.push({ s, t: 0, life: 0.08, size: 0.6 });
    }
  }

  clear() {
    this.pos.fill(-9999);
    this.life.fill(0);
    this.points.geometry.attributes.position.needsUpdate = true;
    for (const t of this.tracers) { t.m.visible = false; t.t = 0; }
    for (const p of this.pulses) { p.m.visible = false; p.t = 0; }
    for (const f of this.flashes) { f.s.visible = false; f.t = 0; }
  }

  /** Esplosione di particelle. */
  burst(pos, color, n = 20, speed = 3, life = 0.7, gravity = 4, spread = 1) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const k = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.35 + Math.random() * 0.65);
      this.pos[k * 3] = pos.x; this.pos[k * 3 + 1] = pos.y; this.pos[k * 3 + 2] = pos.z;
      this.vel[k * 3] = Math.sin(ph) * Math.cos(th) * sp * spread;
      this.vel[k * 3 + 1] = Math.abs(Math.cos(ph)) * sp + speed * 0.25;
      this.vel[k * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp * spread;
      this.base[k * 3] = c.r; this.base[k * 3 + 1] = c.g; this.base[k * 3 + 2] = c.b;
      this.life[k] = this.maxLife[k] = life * (0.6 + Math.random() * 0.6);
      this.grav[k] = gravity;
    }
  }

  /** Scintille direzionali (rimbalzo su specchio): getto lungo `dir`. */
  sparks(pos, dir, color = 0xbfe6ff, n = 14) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const k = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const sp = 2 + Math.random() * 5;
      this.pos[k * 3] = pos.x; this.pos[k * 3 + 1] = pos.y; this.pos[k * 3 + 2] = pos.z;
      this.vel[k * 3] = (dir.x + rand(-0.6, 0.6)) * sp;
      this.vel[k * 3 + 1] = (dir.y + rand(-0.4, 0.8)) * sp;
      this.vel[k * 3 + 2] = (dir.z + rand(-0.6, 0.6)) * sp;
      this.base[k * 3] = c.r; this.base[k * 3 + 1] = c.g; this.base[k * 3 + 2] = c.b;
      this.life[k] = this.maxLife[k] = 0.25 + Math.random() * 0.35;
      this.grav[k] = 6;
    }
  }

  tracer(a, b, color = 0xffe9b0, life = 0.13, width = 0.018) {
    const t = this.tracers.find((x) => x.t <= 0) || this.tracers[0];
    const len = a.distanceTo(b);
    if (len < 0.01) return;
    t.m.position.copy(a).add(b).multiplyScalar(0.5);
    t.m.lookAt(b);
    t.m.scale.set(width, width, len);
    t.m.material.color.set(color);
    t.m.visible = true;
    t.t = t.life = life;
    t.w = width;
    t.len = len;
  }

  pulse(pos, color = 0xffffff, size = 1.2, life = 0.5) {
    const p = this.pulses.find((x) => x.t <= 0) || this.pulses[0];
    p.m.position.copy(pos);
    p.m.material.color.set(color);
    p.m.visible = true;
    p.t = p.life = life;
    p.size = size;
  }

  flash(pos, size = 0.7, color = 0xffd9a0, life = 0.08) {
    const f = this.flashes.find((x) => x.t <= 0) || this.flashes[0];
    f.s.position.copy(pos);
    f.s.material.color.set(color);
    f.s.visible = true;
    f.t = f.life = life;
    f.size = size;
  }

  update(dt) {
    // particelle
    let any = false;
    for (let k = 0; k < this.max; k++) {
      const l = this.life[k];
      if (l <= 0) continue;
      any = true;
      const nl = l - dt;
      this.life[k] = nl;
      const i3 = k * 3;
      if (nl <= 0) {
        this.pos[i3 + 1] = -9999; this.col[i3] = this.col[i3 + 1] = this.col[i3 + 2] = 0;
        continue;
      }
      this.vel[i3 + 1] -= this.grav[k] * dt;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.02) { this.pos[i3 + 1] = 0.02; this.vel[i3 + 1] *= -0.3; this.vel[i3] *= 0.7; this.vel[i3 + 2] *= 0.7; }
      const f = nl / this.maxLife[k];
      this.col[i3] = this.base[i3] * f;
      this.col[i3 + 1] = this.base[i3 + 1] * f;
      this.col[i3 + 2] = this.base[i3 + 2] * f;
    }
    if (any) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
    // tracce
    for (const t of this.tracers) {
      if (t.t <= 0) continue;
      t.t -= dt;
      if (t.t <= 0) { t.m.visible = false; continue; }
      const f = t.t / t.life;
      t.m.material.opacity = f;
      t.m.scale.x = t.m.scale.y = t.w * (0.4 + f);
    }
    // onde
    for (const p of this.pulses) {
      if (p.t <= 0) continue;
      p.t -= dt;
      if (p.t <= 0) { p.m.visible = false; continue; }
      const f = 1 - p.t / p.life;
      p.m.scale.setScalar(p.size * (0.15 + f));
      p.m.material.opacity = (1 - f) * 0.8;
      if (this.camera) p.m.lookAt(this.camera.position);
    }
    // lampi
    for (const f of this.flashes) {
      if (f.t <= 0) continue;
      f.t -= dt;
      if (f.t <= 0) { f.s.visible = false; continue; }
      const k = f.t / f.life;
      f.s.scale.setScalar(f.size * (0.6 + (1 - k) * 0.6));
      f.s.material.opacity = k;
    }
  }
}
