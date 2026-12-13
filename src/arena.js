// Arena: pavimento, pareti panoramiche, specchi, ripari, luci e decorazioni per ogni modalità.
// Lo specchio del giocatore (posto 0) è un vero Reflector in tempo reale; gli altri sono pannelli cromati con mappa d'ambiente.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { PI, TAU, makeRng, lerp } from './util.js';
import { tint } from './models.js';
import { dotTexture } from './fx.js';

const {
  Group, Mesh, SphereGeometry, CylinderGeometry, BoxGeometry, ConeGeometry, TorusGeometry, CircleGeometry, RingGeometry,
  PlaneGeometry, MeshStandardMaterial, MeshBasicMaterial, CanvasTexture, Vector3, IcosahedronGeometry, OctahedronGeometry,
} = THREE;

export const ringRadius = (n, scale = 1) => (1.1 + 0.18 * n) * scale;

export function seatLayout(n, R) {
  const seats = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const out = new Vector3(Math.sin(a), 0, Math.cos(a));
    seats.push({ index: i, angle: a, out, pos: out.clone().multiplyScalar(R) });
  }
  return seats;
}

const hex = (c, a = 1) => {
  const col = new THREE.Color(c);
  return `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a})`;
};

function canvasTex(w, h, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ------------------------------------------------------------------ texture pavimento
function floorTexture(id, th, R, Rf, rng, variant) {
  return canvasTex(1024, 1024, (g) => {
    const S = 1024, cx = 512, k = 512 / Rf;
    g.fillStyle = hex(th.floor); g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) {
      const v = rng() < 0.5 ? 255 : 0;
      g.fillStyle = `rgba(${v},${v},${v},${0.02 + rng() * 0.04})`;
      g.fillRect(rng() * S, rng() * S, 2 + rng() * 2, 2 + rng() * 2);
    }
    const ringCol = th.ring;
    switch (id) {
      case 'arcade':
        g.strokeStyle = hex(0x00e5ff, 0.2); g.lineWidth = 1.5;
        for (let m = -Rf; m <= Rf; m += 1) { g.beginPath(); g.moveTo(cx + m * k, 0); g.lineTo(cx + m * k, S); g.moveTo(0, cx + m * k); g.lineTo(S, cx + m * k); g.stroke(); }
        g.strokeStyle = hex(0xff2bd6, 0.5); g.lineWidth = 3;
        for (const rr of [R + 1.6, R + 3.2]) { g.beginPath(); g.arc(cx, cx, rr * k, 0, TAU); g.stroke(); }
        break;
      case 'ghost':
        g.strokeStyle = hex(0xffffff, 0.12); g.lineWidth = 2;
        for (let rr = 1; rr < Rf; rr += 1.5) { g.beginPath(); g.arc(cx, cx, rr * k, 0, TAU); g.stroke(); }
        break;
      case 'turtle':
        for (let i = 0; i < 700; i++) {
          g.fillStyle = hex(rng() < 0.5 ? 0x2f7a3a : 0x0f3a24, 0.1 + rng() * 0.18);
          g.beginPath(); g.arc(rng() * S, rng() * S, 4 + rng() * 20, 0, TAU); g.fill();
        }
        for (let i = 0; i < 160; i++) { // sassolini
          const a = rng() * TAU, r = (R - 0.9 + rng() * 2.2) * k;
          g.fillStyle = hex(0xb9c7b0, 0.5); g.beginPath(); g.ellipse(cx + Math.cos(a) * r, cx + Math.sin(a) * r, 3 + rng() * 4, 2 + rng() * 3, rng() * 3, 0, TAU); g.fill();
        }
        break;
      case 'mole':
        for (let i = 0; i < 2600; i++) {
          g.fillStyle = hex(rng() < 0.5 ? 0x5a3a22 : 0x1f120a, 0.2 + rng() * 0.3);
          g.beginPath(); g.arc(rng() * S, rng() * S, 2 + rng() * 7, 0, TAU); g.fill();
        }
        break;
      case 'ostrich':
        g.lineWidth = 2;
        for (let i = 0; i < 90; i++) {
          g.strokeStyle = hex(rng() < 0.5 ? 0xb88a4a : 0xf5d29a, 0.15);
          const y0 = rng() * S, ph = rng() * 6, amp = 4 + rng() * 8, fr = 0.01 + rng() * 0.02;
          g.beginPath();
          for (let x = 0; x <= S; x += 8) { const y = y0 + Math.sin(x * fr + ph) * amp; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
          g.stroke();
        }
        break;
      case 'bat':
        if (variant === 'monkey') {
          for (let i = 0; i < 900; i++) { g.fillStyle = hex(rng() < 0.5 ? 0x3a7a30 : 0x12301a, 0.18 + rng() * 0.2); g.beginPath(); g.arc(rng() * S, rng() * S, 3 + rng() * 14, 0, TAU); g.fill(); }
        } else {
          g.strokeStyle = hex(0x050310, 0.7); g.lineWidth = 2;
          for (let i = 0; i < 80; i++) { let x = rng() * S, y = rng() * S; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 7; j++) { x += (rng() - 0.5) * 70; y += (rng() - 0.5) * 70; g.lineTo(x, y); } g.stroke(); }
          for (let i = 0; i < 40; i++) { g.fillStyle = hex(rng() < 0.5 ? 0xb06bff : 0xff5ea8, 0.5); g.beginPath(); g.arc(rng() * S, rng() * S, 1.5 + rng() * 3, 0, TAU); g.fill(); }
        }
        break;
      case 'mirror':
        g.strokeStyle = hex(0xffffff, 0.2); g.lineWidth = 1.5;
        for (let rr = 0.5; rr < Rf; rr += 0.5) { g.beginPath(); g.arc(cx, cx, rr * k, 0, TAU); g.stroke(); }
        g.strokeStyle = hex(0x9ad7ff, 0.18);
        for (let a = 0; a < 48; a++) { g.beginPath(); g.moveTo(cx, cx); g.lineTo(cx + Math.cos((a / 48) * TAU) * 512, cx + Math.sin((a / 48) * TAU) * 512); g.stroke(); }
        break;
      default: break;
    }
    // cerchio dei posti
    g.strokeStyle = hex(ringCol, 0.55); g.lineWidth = 4;
    g.beginPath(); g.arc(cx, cx, R * k, 0, TAU); g.stroke();
    g.strokeStyle = hex(ringCol, 0.2); g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cx, (R * 0.5) * k, 0, TAU); g.stroke();
  }, { repeat: false });
}

// ------------------------------------------------------------------ panorama delle pareti
function wallTexture(id, th, rng, variant) {
  return canvasTex(2048, 512, (g, w, h) => {
    const fogC = th.fog[0];
    const grad = g.createLinearGradient(0, 0, 0, h);
    const sky = {
      arcade: [0x0a0524, 0x2a0a52, 0x7a1480],
      ghost: [0x020305, 0x05070b, 0x0a0e15],
      turtle: [0x04201f, 0x0b4a40, 0x1a7a60],
      mole: [0x020204, 0x0a0710, 0x1e120c],
      ostrich: [0x7a2a60, 0xe0603a, 0xffc060],
      bat: variant === 'monkey' ? [0x04180a, 0x0e3a18, 0x1f6a2a] : [0x03020a, 0x0b0820, 0x1d1240],
      mirror: [0x010102, 0x040508, 0x080a10],
    }[id];
    grad.addColorStop(0, hex(sky[0])); grad.addColorStop(0.55, hex(sky[1])); grad.addColorStop(1, hex(sky[2]));
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const star = (n, a = 0.9) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,255,255,${(0.3 + rng() * 0.7) * a})`; g.fillRect(rng() * w, rng() * h * 0.6, 1 + rng() * 1.6, 1 + rng() * 1.6); } };
    const sil = (col, base, amp, step, jag) => {
      g.fillStyle = hex(col); g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += step) g.lineTo(x, base - Math.abs(Math.sin(x * 0.011 + jag)) * amp - rng() * amp * 0.25);
      g.lineTo(w, h); g.closePath(); g.fill();
    };
    switch (id) {
      case 'arcade':
        for (let i = 0; i < 70; i++) {
          const bw = 18 + rng() * 40, bh = 40 + rng() * 170, x = rng() * w;
          g.fillStyle = hex(0x0c0630); g.fillRect(x, h - bh, bw, bh);
          for (let j = 0; j < bh / 14; j++) for (let k2 = 0; k2 < bw / 10; k2++) if (rng() < 0.35) { g.fillStyle = hex(rng() < 0.5 ? 0x00e5ff : 0xff2bd6, 0.8); g.fillRect(x + 3 + k2 * 10, h - bh + 4 + j * 14, 5, 6); }
        }
        g.strokeStyle = hex(0xff2bd6, 0.5); g.lineWidth = 3; g.beginPath(); g.moveTo(0, h - 3); g.lineTo(w, h - 3); g.stroke();
        break;
      case 'ghost':
        for (let i = 0; i < 26; i++) { const x = rng() * w; g.fillStyle = `rgba(255,255,255,${0.02 + rng() * 0.04})`; g.fillRect(x, 0, 6 + rng() * 40, h); }
        break;
      case 'turtle': {
        star(90, 0.6);
        g.fillStyle = hex(0xfff6c0, 0.9); g.beginPath(); g.arc(w * 0.22, h * 0.25, 26, 0, TAU); g.fill();
        g.fillStyle = hex(0xfff6c0, 0.12); g.beginPath(); g.arc(w * 0.22, h * 0.25, 70, 0, TAU); g.fill();
        sil(0x083226, h * 0.7, 80, 14, 0.7); sil(0x04201a, h * 0.8, 90, 11, 2.1);
        for (let i = 0; i < 70; i++) { g.fillStyle = hex(0xfff08a, 0.8); g.fillRect(rng() * w, h * 0.55 + rng() * h * 0.4, 2, 2); }
        break;
      }
      case 'mole':
        star(260, 1);
        g.fillStyle = hex(0xfff2d0, 0.95); g.beginPath(); g.arc(w * 0.7, h * 0.22, 22, 0, TAU); g.fill();
        g.fillStyle = hex(0xfff2d0, 0.1); g.beginPath(); g.arc(w * 0.7, h * 0.22, 80, 0, TAU); g.fill();
        sil(0x120a07, h * 0.78, 70, 16, 1.3); sil(0x0a0504, h * 0.88, 50, 12, 0.2);
        break;
      case 'ostrich': {
        g.fillStyle = hex(0xfff2b0, 1); g.beginPath(); g.arc(w * 0.5, h * 0.66, 72, 0, TAU); g.fill();
        g.fillStyle = hex(0xffd070, 0.25); g.beginPath(); g.arc(w * 0.5, h * 0.66, 190, 0, TAU); g.fill();
        for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(255,220,200,${0.1 + rng() * 0.12})`; g.beginPath(); g.ellipse(rng() * w, 40 + rng() * 150, 80 + rng() * 140, 8 + rng() * 14, 0, 0, TAU); g.fill(); }
        sil(0xc9703a, h * 0.8, 40, 20, 0.5); sil(0x9a4a28, h * 0.9, 34, 16, 1.7);
        break;
      }
      case 'bat':
        if (variant === 'monkey') {
          for (let i = 0; i < 260; i++) { g.fillStyle = hex(rng() < 0.5 ? 0x0e4a1c : 0x1f7a2c, 0.5 + rng() * 0.4); g.beginPath(); g.ellipse(rng() * w, rng() * h, 20 + rng() * 60, 8 + rng() * 20, rng() * 3, 0, TAU); g.fill(); }
          g.strokeStyle = hex(0x0a2a10, 0.8); g.lineWidth = 3;
          for (let i = 0; i < 40; i++) { const x = rng() * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rng() - 0.5) * 20, h * (0.4 + rng() * 0.6)); g.stroke(); }
        } else {
          for (let i = 0; i < 420; i++) { g.fillStyle = hex(rng() < 0.5 ? 0x0b0820 : 0x2a1d55, 0.25 + rng() * 0.3); g.beginPath(); g.ellipse(rng() * w, rng() * h, 10 + rng() * 60, 6 + rng() * 26, rng() * 3, 0, TAU); g.fill(); }
          for (let i = 0; i < 70; i++) { g.fillStyle = hex(rng() < 0.5 ? 0xb06bff : 0xff5ea8, 0.35 + rng() * 0.5); g.beginPath(); g.arc(rng() * w, rng() * h, 1 + rng() * 2.4, 0, TAU); g.fill(); }
        }
        break;
      case 'mirror':
        g.strokeStyle = 'rgba(255,255,255,0.1)'; g.lineWidth = 2;
        for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        break;
      default: break;
    }
    // sfuma il basso verso il colore della nebbia (orizzonte morbido)
    const fade = g.createLinearGradient(0, h * 0.72, 0, h);
    fade.addColorStop(0, hex(fogC, 0)); fade.addColorStop(1, hex(fogC, 0.85));
    g.fillStyle = fade; g.fillRect(0, h * 0.72, w, h * 0.28);
  }, { repeat: true });
}

// ------------------------------------------------------------------ arena
export function buildArena(mode, n, opts = {}) {
  const { variant = 'bat', viewSeat = 0, size = { w: 1024, h: 768 }, realMirror = true } = opts;
  const th = mode.id === 'bat' && variant === 'monkey' ? mode.themeMonkey : mode.theme;
  const R = ringRadius(n, mode.ringScale);
  const Rw = R + 10.5;
  const rng = makeRng(0x9e3779b1 + mode.id.length * 977 + n);
  const seats = seatLayout(n, R);
  const group = new Group();
  group.name = 'arena';
  const dyn = []; // funzioni di animazione

  // ---- luci
  const hemi = new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]);
  group.add(hemi);
  const key = new THREE.DirectionalLight(th.key[0], th.key[1]);
  key.position.set(3.5, 9, 5);
  group.add(key);
  const p1 = new THREE.PointLight(th.fill[0], 26, 22, 2);
  p1.position.set(0, mode.id === 'bat' ? 2.4 : 3.4, 0);
  group.add(p1);
  const p2 = new THREE.PointLight(th.fill[1], 16, 18, 2);
  p2.position.set(0, 0.9, 0);
  group.add(p2);
  const gloss = th.ring;

  // ---- pavimento
  const floorM = new MeshStandardMaterial({
    map: floorTexture(mode.id, th, R, Rw, rng, variant),
    roughness: mode.id === 'mirror' || mode.id === 'arcade' ? 0.28 : 0.85,
    metalness: mode.id === 'mirror' ? 0.5 : 0.05,
  });
  const floor = new Mesh(new CircleGeometry(Rw, 72), floorM);
  floor.rotation.x = -PI / 2;
  floor.name = 'floor';
  group.add(floor);

  // ---- parete panoramica
  const wallM = new MeshBasicMaterial({ map: wallTexture(mode.id, th, rng, variant), side: THREE.BackSide, fog: false });
  const wall = new Mesh(new CylinderGeometry(Rw, Rw, 16, 72, 1, true), wallM);
  wall.position.y = 5;
  group.add(wall);
  // soffitto
  if (mode.id !== 'ostrich') {
    const ceilM = new MeshStandardMaterial({ color: mode.id === 'bat' ? tint(th.wall, 0.05) : 0x05060a, roughness: 1 });
    const ceil = new Mesh(new CircleGeometry(Rw, 48), ceilM);
    ceil.rotation.x = PI / 2;
    ceil.position.y = mode.id === 'bat' ? 8.5 : 12;
    group.add(ceil);
  }

  // ---- pedane e ripari
  const hasCover = mode.kind === 'human' || mode.kind === 'ghost';
  const platM = new MeshStandardMaterial({ color: tint(th.floor, 0.12), roughness: 0.35, metalness: 0.4 });
  const glowM = new MeshBasicMaterial({ color: gloss });
  const coverM = new MeshStandardMaterial({ color: tint(th.wall, 0.12), roughness: 0.45, metalness: 0.5 });
  for (const s of seats) {
    if (mode.id !== 'bat' && mode.id !== 'mole') {
      const plat = new Mesh(new CylinderGeometry(0.88, 0.94, 0.07, 32), platM);
      plat.position.set(s.pos.x, 0.035, s.pos.z);
      group.add(plat);
      const ring = new Mesh(new TorusGeometry(0.86, 0.018, 6, 40), glowM);
      ring.rotation.x = PI / 2;
      ring.position.set(s.pos.x, 0.075, s.pos.z);
      group.add(ring);
    }
    if (hasCover) {
      const cp = s.pos.clone().addScaledVector(s.out, -0.62);
      const cover = new Mesh(new BoxGeometry(1.25, 1.0, 0.13), coverM);
      cover.position.set(cp.x, 0.5, cp.z);
      cover.rotation.y = s.angle;
      group.add(cover);
      const top = new Mesh(new BoxGeometry(1.27, 0.03, 0.15), glowM);
      top.position.set(cp.x, 1.015, cp.z);
      top.rotation.y = s.angle;
      group.add(top);
    }
  }

  // ---- specchi
  const mirrors = [];
  const chromeMats = []; // materiali che riceveranno la mappa d'ambiente
  const frameM = new MeshStandardMaterial({ color: 0x14151c, metalness: 0.85, roughness: 0.3 });
  chromeMats.push(frameM);
  const neonM = new MeshBasicMaterial({ color: th.accent });
  const mc = mode.mirror;
  let reflector = null;
  const reflectors2 = [];
  for (const s of seats) {
    const center = s.pos.clone().addScaledVector(s.out, mc.dist);
    center.y = mc.cy;
    const geo = new PlaneGeometry(mc.w, mc.h);
    let glass;
    if (s.index === viewSeat && realMirror) {
      reflector = new Reflector(geo, {
        color: 0x78808c, clipBias: 0.003, multisample: 4,
        textureWidth: Math.max(256, Math.round(size.w)), textureHeight: Math.max(256, Math.round(size.h)),
      });
      glass = reflector;
    } else {
      const m = new MeshStandardMaterial({ color: 0xcfdcea, metalness: 1, roughness: 0.05, envMapIntensity: 1.1 });
      chromeMats.push(m);
      glass = new Mesh(geo, m);
    }
    const mg = new Group();
    mg.position.copy(center);
    mg.lookAt(center.x - s.out.x, center.y, center.z - s.out.z);
    mg.add(glass);
    // cornice
    const t = 0.1, d = 0.16;
    const parts = [
      [mc.w + 2 * t, t, 0, mc.h / 2 + t / 2], [mc.w + 2 * t, t, 0, -mc.h / 2 - t / 2],
      [t, mc.h, -mc.w / 2 - t / 2, 0], [t, mc.h, mc.w / 2 + t / 2, 0],
    ];
    for (const [bw, bh, bx, by] of parts) {
      const b = new Mesh(new BoxGeometry(bw, bh, d), frameM);
      b.position.set(bx, by, d / 2 - 0.02);
      mg.add(b);
    }
    // filo di neon interno
    for (const [bw, bh, bx, by] of [[mc.w, 0.025, 0, mc.h / 2 - 0.0], [mc.w, 0.025, 0, -mc.h / 2 + 0.0], [0.025, mc.h, -mc.w / 2, 0], [0.025, mc.h, mc.w / 2, 0]]) {
      const b = new Mesh(new BoxGeometry(bw, bh, 0.03), neonM);
      b.position.set(bx, by, 0.045);
      mg.add(b);
    }
    // base/sostegno dietro lo specchio
    const back = new Mesh(new BoxGeometry(mc.w + 0.3, mc.h + 0.3, 0.1), frameM);
    back.position.set(0, 0, -0.1);
    mg.add(back);
    group.add(mg);
    mirrors.push({ seat: s, group: mg, glass, center, real: glass === reflector });
  }

  // ---- pipistrelli: secondo specchio dietro (lato centro), sotto la linea di tiro: da girato resta capovolto e vede ancora uno specchio
  if (mode.id === 'bat') {
    for (const s of seats) {
      const m2 = new MeshStandardMaterial({ color: 0xcfdcea, metalness: 1, roughness: 0.05 });
      chromeMats.push(m2);
      const p = s.pos.clone().addScaledVector(s.out, -1.0);
      let panel;
      if (s.index === viewSeat && realMirror) {
        // secondo specchio REALE dietro il giocatore: il riflesso si rispecchia nel primo
        panel = new Reflector(new PlaneGeometry(1.7, 1.9), { color: 0x78808c, clipBias: 0.003, multisample: 2, textureWidth: 768, textureHeight: 768 });
        panel.position.set(p.x, 0.95, p.z);
        panel.lookAt(p.x + s.out.x, 0.95, p.z + s.out.z);
        reflectors2.push(panel);
      } else {
        panel = new Mesh(new BoxGeometry(1.7, 1.9, 0.08), m2);
        panel.position.set(p.x, 0.95, p.z);
        panel.rotation.y = s.angle;
      }
      group.add(panel);
      const edge = new Mesh(new BoxGeometry(1.74, 0.04, 0.1), neonM);
      edge.position.set(p.x, 1.9, p.z);
      edge.rotation.y = s.angle;
      group.add(edge);
    }
  }

  // ---- decorazioni per modalità
  addProps(mode, th, group, dyn, { R, Rw, seats, rng, variant, n, chromeMats });

  // particelle sospese (polvere / lucciole)
  {
    const cnt = 140;
    const arr = new Float32Array(cnt * 3);
    const ph = [];
    for (let i = 0; i < cnt; i++) {
      const a = rng() * TAU, r = rng() * (R + 5);
      arr[i * 3] = Math.cos(a) * r; arr[i * 3 + 1] = 0.3 + rng() * 5; arr[i * 3 + 2] = Math.sin(a) * r;
      ph.push([rng() * 6, rng() * 6, 0.1 + rng() * 0.25]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const dustCol = { turtle: 0xfff08a, ostrich: 0xffe0a0, mole: 0xffc880, arcade: 0xff9bf0, bat: variant === 'monkey' ? 0xe8ff9a : 0xd6b8ff }[mode.id] ?? 0xcfe0ff;
    const pm = new THREE.PointsMaterial({ color: dustCol, map: dotTexture(), size: 0.09, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const pts = new THREE.Points(geo, pm);
    pts.frustumCulled = false;
    group.add(pts);
    const base = arr.slice();
    dyn.push((t) => {
      for (let i = 0; i < cnt; i++) {
        const q = ph[i];
        arr[i * 3] = base[i * 3] + Math.sin(t * q[2] + q[0]) * 0.5;
        arr[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * q[2] * 1.3 + q[1]) * 0.35;
        arr[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * q[2] + q[1]) * 0.5;
      }
      geo.attributes.position.needsUpdate = true;
    });
  }

  const arena = {
    group, seats, mirrors, R, Rw, theme: th, reflector, reflectors2, floor,
    lights: { hemi, key, p1, p2 },
    update(t, dt) { for (const f of dyn) f(t, dt); },
    /** Cattura una mappa d'ambiente (senza combattenti) per cromature e specchi secondari. */
    captureEnv(renderer, scene) {
      try {
        const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
        const cc = new THREE.CubeCamera(0.1, 80, rt);
        cc.position.set(0, mode.id === 'bat' ? 2.5 : 1.6, 0);
        scene.add(cc);
        if (reflector) reflector.visible = false;
        reflectors2.forEach((r) => { r.visible = false; });
        cc.update(renderer, scene);
        if (reflector) reflector.visible = true;
        reflectors2.forEach((r) => { r.visible = true; });
        scene.remove(cc);
        for (const m of chromeMats) { m.envMap = rt.texture; m.needsUpdate = true; }
        arena.envTexture = rt.texture;
        arena._envRT = rt;
        return rt.texture;
      } catch (e) { return null; }
    },
    setMirrorSize(w, h) {
      if (reflector) reflector.getRenderTarget().setSize(Math.max(256, Math.round(w)), Math.max(256, Math.round(h)));
    },
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); }
        }
      });
      if (reflector) reflector.dispose();
      reflectors2.forEach((r) => r.dispose());
      if (arena._envRT) arena._envRT.dispose();
    },
  };
  return arena;
}

// ------------------------------------------------------------------ decorazioni
function addProps(mode, th, group, dyn, { R, Rw, seats, rng, variant, n, chromeMats }) {
  const id = mode.id;
  const emissive = (c) => new MeshBasicMaterial({ color: c });
  const std = (c, o = {}) => new MeshStandardMaterial({ color: c, roughness: o.r ?? 0.8, metalness: o.m ?? 0, emissive: o.e ?? 0, emissiveIntensity: o.ei ?? 1 });

  if (id === 'arcade') {
    // lampadario al neon sopra il cerchio + colonne luminose lungo la parete
    const ringN = new Mesh(new TorusGeometry(R + 0.4, 0.05, 8, 90), emissive(0xff2bd6));
    ringN.rotation.x = PI / 2; ringN.position.y = 4.8; group.add(ringN);
    const ringC = new Mesh(new TorusGeometry(R + 1.6, 0.04, 8, 90), emissive(0x00e5ff));
    ringC.rotation.x = PI / 2; ringC.position.y = 4.2; group.add(ringC);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      const p = new Mesh(new BoxGeometry(0.2, 9, 0.2), emissive(i % 2 ? 0x00e5ff : 0xff2bd6));
      p.position.set(Math.cos(a) * (Rw - 0.5), 4.2, Math.sin(a) * (Rw - 0.5));
      group.add(p);
    }
    dyn.push((t) => { ringN.material.color.setHSL(0.86 + Math.sin(t * 0.7) * 0.03, 1, 0.55); });
  } else if (id === 'ghost') {
    for (const s of seats) {
      const cone = new Mesh(new CylinderGeometry(0.05, 1.15, 5.2, 24, 1, true), new MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      cone.position.set(s.pos.x, 2.6, s.pos.z);
      group.add(cone);
    }
    const halo = new Mesh(new TorusGeometry(R + 0.1, 0.02, 6, 90), emissive(0xdfeaff));
    halo.rotation.x = PI / 2; halo.position.y = 0.03; group.add(halo);
  } else if (id === 'turtle') {
    // acqua intorno all'isola + ninfee + canne
    const water = new Mesh(new RingGeometry(R + 2.9, Rw, 72), new MeshStandardMaterial({ color: 0x1f8f86, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.88 }));
    water.rotation.x = -PI / 2; water.position.y = 0.012; group.add(water);
    const edge = new Mesh(new TorusGeometry(R + 2.9, 0.16, 8, 72), std(0x2f6a40, { r: 1 }));
    edge.rotation.x = PI / 2; edge.position.y = 0.02; group.add(edge);
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU, r = R + 3.5 + rng() * (Rw - R - 5);
      const pad = new Mesh(new CircleGeometry(0.35 + rng() * 0.3, 14), std(0x3a9a4a, { r: 0.7 }));
      pad.rotation.x = -PI / 2; pad.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r); group.add(pad);
    }
    for (let i = 0; i < 70; i++) {
      const a = rng() * TAU, r = Rw - 1.2 - rng() * 2.5;
      const h = 1.2 + rng() * 1.6;
      const reed = new Mesh(new CylinderGeometry(0.018, 0.03, h, 5), std(0x3f7a3c));
      reed.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      reed.rotation.z = (rng() - 0.5) * 0.3;
      group.add(reed);
      if (rng() < 0.4) { const cat = new Mesh(new CylinderGeometry(0.05, 0.05, 0.3, 6), std(0x5a3a22)); cat.position.set(reed.position.x, h * 0.95, reed.position.z); group.add(cat); }
    }
  } else if (id === 'mole') {
    for (let i = 0; i < 46; i++) {
      const a = rng() * TAU, r = R + 3 + rng() * (Rw - R - 4);
      const m = new Mesh(new SphereGeometry(0.5 + rng() * 1.1, 10, 8), std(0x4a2f1a, { r: 1 }));
      m.scale.y = 0.35; m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); group.add(m);
    }
    // lanterne
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2, r = R + 2.4;
      const post = new Mesh(new CylinderGeometry(0.04, 0.05, 1.6, 6), std(0x5a3a22));
      post.position.set(Math.cos(a) * r, 0.8, Math.sin(a) * r); group.add(post);
      const lamp = new Mesh(new SphereGeometry(0.13, 10, 8), emissive(0xffc060));
      lamp.position.set(post.position.x, 1.7, post.position.z); group.add(lamp);
    }
  } else if (id === 'ostrich') {
    for (let i = 0; i < 20; i++) {
      const a = rng() * TAU, r = R + 3 + rng() * (Rw - R - 4);
      const rock = new Mesh(new IcosahedronGeometry(0.3 + rng() * 0.8, 0), std(0x9a6a40, { r: 1 }));
      rock.scale.y = 0.6; rock.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r); rock.rotation.set(rng() * 3, rng() * 3, 0); group.add(rock);
    }
    for (let i = 0; i < 9; i++) { // cactus
      const a = rng() * TAU, r = R + 4.5 + rng() * (Rw - R - 6);
      const g = new Group(); g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      const h = 1.2 + rng() * 1.2;
      const trunk = new Mesh(new CylinderGeometry(0.15, 0.17, h, 8), std(0x4a7a3a)); trunk.position.y = h / 2; g.add(trunk);
      const arm = new Mesh(new CylinderGeometry(0.1, 0.1, 0.6, 8), std(0x4a7a3a)); arm.position.set(0.3, h * 0.6, 0); arm.rotation.z = -0.7; g.add(arm);
      group.add(g);
    }
  } else if (id === 'bat') {
    const railY = mode.railY;
    const monkey = variant === 'monkey';
    const railM = monkey ? std(0x5a3a22, { r: 1 }) : std(0x2a2a38, { m: 0.8, r: 0.4 });
    const rail = new Mesh(new TorusGeometry(R, monkey ? 0.09 : 0.05, 8, 96), railM);
    rail.rotation.x = PI / 2; rail.position.y = railY + 0.06; group.add(rail);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.26;
      const cable = new Mesh(new CylinderGeometry(0.015, 0.015, 8.5 - railY, 5), std(0x333344, { m: 0.6 }));
      cable.position.set(Math.cos(a) * R, railY + (8.5 - railY) / 2, Math.sin(a) * R); group.add(cable);
    }
    if (monkey) {
      for (let i = 0; i < 60; i++) {
        const a = rng() * TAU, r = R + 2 + rng() * (Rw - R - 3);
        const l = 2 + rng() * 5;
        const vine = new Mesh(new CylinderGeometry(0.03, 0.04, l, 5), std(0x2f6a2a));
        vine.position.set(Math.cos(a) * r, 8.5 - l / 2, Math.sin(a) * r); group.add(vine);
        const leaf = new Mesh(new SphereGeometry(0.35, 8, 6), std(0x3a9a3a)); leaf.scale.y = 0.3; leaf.position.set(vine.position.x, 8.5 - l, vine.position.z); group.add(leaf);
      }
    } else {
      for (let i = 0; i < 70; i++) {
        const a = rng() * TAU, r = R + 1.8 + rng() * (Rw - R - 2.5);
        const l = 0.8 + rng() * 3.2;
        const st = new Mesh(new ConeGeometry(0.18 + rng() * 0.25, l, 7), std(0x1a1535, { r: 0.9 }));
        st.rotation.x = PI; st.position.set(Math.cos(a) * r, 8.5 - l / 2, Math.sin(a) * r); group.add(st);
      }
      for (let i = 0; i < 16; i++) {
        const a = rng() * TAU, r = R + 3 + rng() * (Rw - R - 4);
        const cry = new Mesh(new OctahedronGeometry(0.25 + rng() * 0.35), emissive(rng() < 0.5 ? 0xb06bff : 0xff5ea8));
        cry.scale.y = 2.2; cry.position.set(Math.cos(a) * r, 0.5, Math.sin(a) * r); cry.rotation.y = rng() * 3; group.add(cry);
        dyn.push((t) => { cry.rotation.y += 0.004; cry.scale.y = 2.2 + Math.sin(t * 1.4 + a) * 0.15; });
      }
    }
  } else if (id === 'mirror') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.13;
      const pm = new MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.08, metalness: 1 });
      chromeMats.push(pm);
      const pil = new Mesh(new CylinderGeometry(0.34, 0.34, 11, 24), pm);
      pil.position.set(Math.cos(a) * (Rw - 1.6), 5, Math.sin(a) * (Rw - 1.6));
      group.add(pil);
    }
    for (const rr of [R + 1.0, R + 2.2, R + 3.4]) {
      const r = new Mesh(new TorusGeometry(rr, 0.015, 6, 120), emissive(0x9ad7ff));
      r.rotation.x = PI / 2; r.position.y = 0.025; group.add(r);
    }
  }
}
