// Modelli 3D procedurali (solo primitive). Convenzione: fronte = +Z, alto = +Y, terreno a y = 0.
// Ogni creatura espone: root, eye (ancora della camera), muzzle (bocca dell'arma), update(pose), setCloak(a).
import * as THREE from 'three';
import { PI, TAU, lerp, smooth, clamp } from './util.js';
import { flashTexture } from './fx.js';

const {
  Group, Mesh, Object3D, SphereGeometry, CylinderGeometry, BoxGeometry, ConeGeometry, CapsuleGeometry,
  TorusGeometry, CircleGeometry, MeshStandardMaterial, CanvasTexture,
} = THREE;

// ---------------------------------------------------------------- utilità
export function tint(hex, k) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(k >= 0 ? 0xffffff : 0x000000), Math.abs(k));
  return c.getHex();
}

function base() {
  const mats = [];
  const M = (color, o = {}) => {
    const m = new MeshStandardMaterial({
      color, roughness: o.r ?? 0.7, metalness: o.m ?? 0,
      emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? 1,
      side: o.side ?? THREE.FrontSide, map: o.map ?? null,
      envMap: o.env ?? null, envMapIntensity: o.envI ?? 1,
    });
    mats.push(m);
    return m;
  };
  return { mats, M };
}

function add(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function cloakFn(mats, root) {
  // imposta l'opacità complessiva del modello (mantello dell'uomo invisibile, riflesso traslucido del giocatore)
  return (op, ghost = false) => {
    root.visible = op > 0.003;
    const tr = op < 0.999;
    for (const m of mats) {
      if (m.transparent !== tr) m.transparent = tr;
      m.opacity = op;
      m.depthWrite = !(tr && ghost); // riflesso fantasma: le parti non si nascondono a vicenda
    }
  };
}

function makeFlash(muzzle, size = 0.55) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flashTexture(), color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  s.scale.setScalar(size);
  s.visible = false;
  muzzle.add(s);
  return s;
}

function makeGun(M, tintHex = 0x2a2d38) {
  const g = new Group();
  const metal = M(tintHex, { r: 0.35, m: 0.7 });
  const grip = M(0x3b2a20, { r: 0.8 });
  add(g, new BoxGeometry(0.052, 0.07, 0.27), metal, 0, 0.02, 0.1);
  add(g, new BoxGeometry(0.045, 0.12, 0.065), grip, 0, -0.06, -0.01).rotation.x = 0.22;
  add(g, new CylinderGeometry(0.014, 0.016, 0.09, 8), M(0x9aa0b0, { m: 0.9, r: 0.25 }), 0, 0.02, 0.27).rotation.x = PI / 2;
  add(g, new BoxGeometry(0.012, 0.02, 0.012), M(0xff3b3b, { e: 0xff2020, ei: 1 }), 0, 0.062, 0.2); // mirino rosso
  const muzzle = new Object3D();
  muzzle.position.set(0, 0.02, 0.33);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  return g;
}

/** Braccio che impugna la pistola. Il braccio punta lungo -Y; la pistola è montata in modo che canna = -Y. */
function makeGunArm(M, skinMat, { len = 0.36, r = 0.055, handR = 0.062, sleeve = null } = {}) {
  const arm = new Group();
  arm.rotation.order = 'YXZ';
  add(arm, new CapsuleGeometry(r, len, 4, 8), sleeve || skinMat, 0, -(len / 2 + r), 0);
  const handY = -(len + 2 * r) - handR * 0.3;
  add(arm, new SphereGeometry(handR, 10, 8), skinMat, 0, handY, 0);
  const mount = new Group();
  mount.position.set(0, handY - 0.01, 0);
  mount.rotation.x = PI / 2;
  arm.add(mount);
  const gun = makeGun(M);
  mount.add(gun);
  return { arm, muzzle: gun.userData.muzzle, gun, tipY: handY - 0.01 };
}

function poseGunArm(arm, ready, aimYaw, aimPitch, recoil, rest = -0.16, flipped = false) {
  const yaw = flipped ? -aimYaw : aimYaw;
  const pit = flipped ? -aimPitch : aimPitch;
  arm.rotation.x = lerp(rest, -PI / 2 - pit, ready) + (flipped ? 1 : -1) * recoil * 0.42;
  arm.rotation.y = yaw * ready;
}

function setFlash(sprite, f) {
  if (f > 0.03) { sprite.visible = true; sprite.material.opacity = Math.min(1, f * 1.2); sprite.scale.setScalar(0.45 + f * 0.35); } else sprite.visible = false;
}

// ---------------------------------------------------------------- texture del guscio
const _shellCache = new Map();
function shellTexture(hex) {
  if (_shellCache.has(hex)) return _shellCache.get(hex);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const col = new THREE.Color(hex);
  const dark = `#${col.clone().multiplyScalar(0.38).getHexString()}`;
  const mid = `#${col.clone().multiplyScalar(0.75).getHexString()}`;
  const hi = `#${col.clone().lerp(new THREE.Color(0xffffff), 0.25).getHexString()}`;
  g.fillStyle = dark; g.fillRect(0, 0, 256, 256);
  const r = 40, h = Math.sqrt(3) * r;
  for (let cx = -1; cx < 8; cx++) for (let cy = -1; cy < 7; cy++) {
    const x = cx * r * 1.5 + 16, y = cy * h + (cx % 2 ? h / 2 : 0) + 12;
    g.beginPath();
    for (let k = 0; k < 6; k++) { const a = (k * PI) / 3; g.lineTo(x + Math.cos(a) * (r - 3.5), y + Math.sin(a) * (r - 3.5)); }
    g.closePath();
    const gr = g.createRadialGradient(x - 6, y - 8, 2, x, y, r);
    gr.addColorStop(0, hi); gr.addColorStop(1, mid);
    g.fillStyle = gr; g.fill();
    g.lineWidth = 3; g.strokeStyle = dark; g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  _shellCache.set(hex, t);
  return t;
}

// ================================================================ UOMO (arcade / invisibile / specchi)
function buildHuman(variant, { color, env, panelW = 1.8 }) {
  const { mats, M } = base();
  const ghost = variant === 'ghost', mirror = variant === 'mirror';
  const root = new Group();
  const body = new Group();
  root.add(body);

  const skin = M(ghost ? 0xece0c8 : 0xe3b08a, { r: 0.6 });
  const suit = M(mirror ? 0x15171d : ghost ? 0x6a5a48 : color, { r: 0.6, m: mirror ? 0.35 : 0.02 });
  const pants = M(ghost ? 0x2a2622 : mirror ? 0x0c0d11 : tint(color, -0.6), { r: 0.85 });
  const dark = M(0x15161c, { r: 0.5, m: 0.2 });
  const glow = M(tint(color, 0.3), { r: 0.3, e: tint(color, 0.1), ei: 1.5 });
  const id = M(color, { r: 0.5 });
  const chrome = M(0xf2f6ff, { r: 0.02, m: 1, env, envI: 1.7 });

  // gambe
  const legs = new Group();
  body.add(legs);
  for (const s of [-1, 1]) {
    add(legs, new CylinderGeometry(0.085, 0.07, 0.86, 10), pants, s * 0.12, 0.43, 0);
    add(legs, new BoxGeometry(0.13, 0.08, 0.27), dark, s * 0.12, 0.04, 0.05);
  }
  // bacino + busto
  const hips = new Group();
  hips.position.y = 0.86;
  body.add(hips);
  add(hips, new CapsuleGeometry(0.19, 0.36, 4, 12), suit, 0, 0.34, 0, 1.15, 1, 0.75);
  add(hips, new BoxGeometry(0.4, 0.05, 0.24), dark, 0, 0.06, 0);
  if (ghost) {
    const coat = M(0x6a5a48, { r: 0.9, side: THREE.DoubleSide });
    add(hips, new CylinderGeometry(0.25, 0.36, 0.7, 16, 1, true), coat, 0, -0.1, 0);
    add(hips, new BoxGeometry(0.5, 0.16, 0.3), coat, 0, 0.62, -0.02); // bavero
    add(hips, new TorusGeometry(0.17, 0.045, 8, 18), id, 0, 0.66, 0.02).rotation.x = PI / 2; // sciarpa
  }
  // luci frontali (fronte = riconoscibile nello specchio)
  add(hips, new BoxGeometry(0.05, 0.34, 0.02), glow, 0, 0.36, 0.15);
  add(hips, new BoxGeometry(0.2, 0.035, 0.02), glow, 0, 0.5, 0.15);
  // schiena
  if (mirror) {
    // specchio sulla schiena largo quanto lo spazio prospettico del posto: dal centro i pannelli formano un anello continuo
    add(root, new BoxGeometry(panelW, 2.3, 0.04), chrome, 0, 1.15, -0.5);
    add(root, new BoxGeometry(panelW + 0.06, 2.36, 0.03), dark, 0, 1.15, -0.53);
  } else {
    add(hips, new BoxGeometry(0.3, 0.36, 0.02), id, 0, 0.38, -0.15);
    add(hips, new BoxGeometry(0.06, 0.28, 0.025), dark, 0, 0.38, -0.155);
  }
  // testa
  const head = new Group();
  head.position.set(0, 0.8, 0);
  hips.add(head);
  add(head, new SphereGeometry(0.14, 18, 14), skin, 0, 0, 0, 1, 1.08, 1.02);
  if (ghost) {
    const wrap = M(0xf3ead6, { r: 0.8 });
    for (let i = 0; i < 4; i++) add(head, new TorusGeometry(0.142, 0.014, 6, 20), wrap, 0, -0.07 + i * 0.045, 0, 1, 1, 1.02).rotation.x = PI / 2;
    add(head, new BoxGeometry(0.2, 0.05, 0.06), M(0x0a0a0c, { r: 0.2, m: 0.6 }), 0, 0.015, 0.12); // occhiali scuri
    const hat = M(0x3a3430, { r: 0.8 });
    add(head, new CylinderGeometry(0.25, 0.25, 0.014, 20), hat, 0, 0.09, 0);
    add(head, new CylinderGeometry(0.13, 0.15, 0.14, 16), hat, 0, 0.17, 0);
    add(head, new TorusGeometry(0.142, 0.018, 6, 20), id, 0, 0.12, 0).rotation.x = PI / 2;
  } else {
    add(head, new BoxGeometry(0.2, 0.055, 0.06), mirror ? M(0xbfe6ff, { e: 0x9ad7ff, ei: 1.6, m: 0.5, r: 0.1 }) : glow, 0, 0.015, 0.115); // visiera
    const capM = mirror ? dark : id;
    add(head, new SphereGeometry(0.152, 14, 8, 0, TAU, 0, PI / 2), capM, 0, 0.03, 0);
    add(head, new BoxGeometry(0.2, 0.02, 0.12), capM, 0, 0.05, 0.13);
    if (mirror) add(head, new CylinderGeometry(0.008, 0.008, 0.18, 6), glow, 0.08, 0.2, -0.02);
  }
  const eye = new Object3D();
  eye.position.set(0, 0.02, 0.1);
  head.add(eye);

  // braccia
  const gA = makeGunArm(M, ghost ? M(0x111114, { r: 0.7 }) : skin, { sleeve: ghost ? M(0x6a5a48, { r: 0.9 }) : suit });
  gA.arm.position.set(-0.28, 0.56, 0.02);
  hips.add(gA.arm);
  const left = new Group();
  left.position.set(0.28, 0.56, 0.02);
  hips.add(left);
  add(left, new CapsuleGeometry(0.055, 0.34, 4, 8), ghost ? M(0x6a5a48, { r: 0.9 }) : suit, 0, -0.22, 0);
  add(left, new SphereGeometry(0.06, 10, 8), ghost ? M(0x111114) : skin, 0, -0.47, 0);

  const flash = makeFlash(gA.muzzle, 0.6);

  return {
    kind: ghost ? 'ghost' : mirror ? 'mirror' : 'human', root, eye, muzzle: gA.muzzle, flash, mats, flipped: false,
    setOpacity: cloakFn(mats, root),
    update(p) {
      const h = smooth(p.hide), r = smooth(p.ready), t = p.t;
      body.position.y = -1.04 * h + Math.sin(t * 1.7) * 0.006;
      hips.rotation.x = 0.62 * h + (1 - r) * 0.04;
      legs.scale.y = 1 - 0.45 * h;
      head.rotation.y = p.aimYaw * 0.55 * r;
      head.rotation.x = -p.aimPitch * 0.4 * r + h * 0.4;
      poseGunArm(gA.arm, r, p.aimYaw, p.aimPitch, p.recoil, -0.12);
      left.rotation.x = Math.sin(t * 1.3) * 0.05 - 0.08 - r * 0.9 * (1 - h);
      left.rotation.z = -0.06 - r * 0.1;
      setFlash(flash, p.flash);
    },
  };
}

// ================================================================ TARTARUGA
function buildTurtle({ color }) {
  const { mats, M } = base();
  const root = new Group();
  const body = new Group();
  root.add(body);
  const skin = M(0x6cc04a, { r: 0.65 });
  const skinD = M(0x4a9a36, { r: 0.7 });
  const cream = M(0xf0e2b0, { r: 0.7 });
  const dark = M(0x16161a, { r: 0.5 });
  const white = M(0xffffff, { r: 0.3 });
  const band = M(color, { r: 0.4, e: color, ei: 0.7 });
  const shellM = M(0xffffff, { r: 0.42, m: 0.05, map: shellTexture(color) });

  const legs = new Group();
  body.add(legs);
  for (const s of [-1, 1]) {
    add(legs, new CylinderGeometry(0.12, 0.1, 0.4, 10), skin, s * 0.18, 0.2, 0);
    add(legs, new SphereGeometry(0.11, 10, 8), skinD, s * 0.18, 0.05, 0.08, 1, 0.5, 1.5);
  }
  const hips = new Group();
  hips.position.y = 0.38;
  body.add(hips);
  add(hips, new SphereGeometry(0.32, 18, 14), cream, 0, 0.3, 0.04, 1, 1.1, 0.8);
  const domeGeo = new SphereGeometry(0.5, 28, 14, 0, TAU, 0, PI / 2);
  domeGeo.scale(1, 0.85, 1.15);
  domeGeo.rotateX(-PI / 2);
  add(hips, domeGeo, shellM, 0, 0.34, 0.0);
  add(hips, new CircleGeometry(0.5, 28), cream, 0, 0.34, 0.001, 1, 1.15, 1);
  add(hips, new TorusGeometry(0.5, 0.03, 8, 32), dark, 0, 0.34, 0.0, 1, 1.15, 1);
  add(hips, new BoxGeometry(0.34, 0.03, 0.02), band, 0, 0.64, 0.19); // fascia identità sul petto

  // testa (su un collo che rientra)
  const headRig = new Group();
  hips.add(headRig);
  const neckGeo = new CylinderGeometry(0.085, 0.1, 0.26, 10);
  neckGeo.rotateX(PI / 2);
  add(headRig, neckGeo, skin, 0, 0, 0.13);
  const head = new Group();
  head.position.set(0, 0.02, 0.3);
  headRig.add(head);
  add(head, new SphereGeometry(0.17, 18, 14), skin, 0, 0, 0, 1, 0.95, 1.12);
  add(head, new SphereGeometry(0.075, 12, 10), skin, 0, -0.035, 0.17, 1.1, 0.8, 1);
  for (const s of [-1, 1]) {
    add(head, new SphereGeometry(0.046, 10, 8), white, s * 0.085, 0.055, 0.12);
    add(head, new SphereGeometry(0.024, 8, 6), dark, s * 0.09, 0.055, 0.16);
    add(head, new BoxGeometry(0.075, 0.016, 0.02), dark, s * 0.085, 0.112, 0.145).rotation.z = s * 0.28;
  }
  add(head, new BoxGeometry(0.12, 0.012, 0.02), dark, 0, -0.07, 0.165);
  add(head, new TorusGeometry(0.168, 0.02, 6, 22), band, 0, 0.065, 0.0, 1, 1.05, 1).rotation.x = PI / 2;
  const eye = new Object3D();
  eye.position.set(0, 0.04, 0.08);
  head.add(eye);

  // braccia
  const gA = makeGunArm(M, skin, { len: 0.2, r: 0.065, handR: 0.07 });
  gA.arm.position.set(-0.36, 0.6, 0.02);
  hips.add(gA.arm);
  const left = new Group();
  left.position.set(0.36, 0.6, 0.02);
  hips.add(left);
  add(left, new CapsuleGeometry(0.065, 0.2, 4, 8), skin, 0, -0.17, 0);
  add(left, new SphereGeometry(0.07, 10, 8), skin, 0, -0.36, 0);
  const flash = makeFlash(gA.muzzle, 0.55);

  return {
    kind: 'turtle', root, eye, muzzle: gA.muzzle, flash, mats, flipped: false,
    setOpacity: cloakFn(mats, root),
    update(p) {
      const h = smooth(p.hide), r = smooth(p.ready), t = p.t;
      headRig.position.set(0, lerp(0.6, 0.4, h), lerp(0.12, -0.31, h));
      headRig.scale.setScalar(lerp(1, 0.5, h));
      head.rotation.y = p.aimYaw * 0.6 * r * (1 - h);
      head.rotation.x = -p.aimPitch * 0.4 * r;
      hips.position.y = 0.38 - 0.07 * h + Math.sin(t * 1.5) * 0.006;
      legs.scale.y = 1 - 0.2 * h;
      gA.arm.position.set(lerp(-0.36, -0.2, h), 0.6, lerp(0.02, -0.28, h));
      left.position.set(lerp(0.36, 0.2, h), 0.6, lerp(0.02, -0.28, h));
      gA.arm.scale.setScalar(1 - 0.35 * h);
      left.scale.setScalar(1 - 0.35 * h);
      poseGunArm(gA.arm, r, p.aimYaw, p.aimPitch, p.recoil, -0.2);
      left.rotation.x = Math.sin(t * 1.2) * 0.05 - r * 0.7;
      setFlash(flash, p.flash);
    },
  };
}

// ================================================================ TALPA
function buildMole({ color }) {
  const { mats, M } = base();
  const root = new Group();
  // buca nel terreno (non scende con la talpa)
  const holeM = M(0x050302, { r: 1 });
  const dirt = M(0x5a3a22, { r: 1 });
  const hole = add(root, new CircleGeometry(0.66, 28), holeM, 0, 0.006, 0);
  hole.rotation.x = -PI / 2;
  add(root, new TorusGeometry(0.68, 0.1, 8, 28), dirt, 0, 0.03, 0).rotation.x = PI / 2;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    add(root, new SphereGeometry(0.15 + (i % 3) * 0.03, 8, 6), dirt, Math.cos(a) * 0.8, 0.03, Math.sin(a) * 0.8, 1, 0.45, 1);
  }
  // la talpa vera e propria sale/scende in questo gruppo
  const rise = new Group();
  root.add(rise);
  const fur = M(0x3d3744, { r: 0.95 });
  const furL = M(0x59505f, { r: 0.95 });
  const pink = M(0xf0a0b0, { r: 0.6 });
  const dark = M(0x050507, { r: 0.4 });
  const cream = M(0xf7e8d2, { r: 0.6 });
  const helmet = M(color, { r: 0.45, m: 0.1 });
  const lampM = M(0xfff3b0, { e: 0xfff0a0, ei: 2.4 });

  add(rise, new SphereGeometry(0.4, 20, 16), fur, 0, 0.4, 0, 1, 1.1, 0.92);
  add(rise, new SphereGeometry(0.27, 14, 10), furL, 0, 0.36, 0.2, 1, 1.15, 0.7);
  const head = new Group();
  head.position.set(0, 0.93, 0.08);
  rise.add(head);
  add(head, new SphereGeometry(0.23, 18, 14), fur, 0, 0, 0, 0.95, 0.9, 1.08);
  const snoutGeo = new ConeGeometry(0.1, 0.26, 12);
  snoutGeo.rotateX(PI / 2);
  add(head, snoutGeo, pink, 0, -0.04, 0.27);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    add(head, new SphereGeometry(0.014, 6, 5), pink, Math.cos(a) * 0.04, -0.04 + Math.sin(a) * 0.04, 0.4);
  }
  add(head, new SphereGeometry(0.02, 6, 5), pink, 0, -0.04, 0.41);
  for (const s of [-1, 1]) {
    add(head, new SphereGeometry(0.03, 8, 6), dark, s * 0.1, 0.06, 0.2);
    add(head, new SphereGeometry(0.01, 6, 5), cream, s * 0.108, 0.07, 0.226);
  }
  // elmetto da minatore con lampada
  add(head, new SphereGeometry(0.255, 16, 9, 0, TAU, 0, PI / 2), helmet, 0, 0.09, -0.01);
  add(head, new CylinderGeometry(0.28, 0.28, 0.02, 18), helmet, 0, 0.09, 0.01);
  add(head, new SphereGeometry(0.05, 10, 8), lampM, 0, 0.17, 0.25);
  const eye = new Object3D();
  eye.position.set(0, 0.07, 0.18);
  head.add(eye);

  // zampe da scavo
  const gA = makeGunArm(M, pink, { len: 0.2, r: 0.085, handR: 0.095, sleeve: fur });
  gA.arm.position.set(-0.42, 0.66, 0.1);
  rise.add(gA.arm);
  const left = new Group();
  left.position.set(0.42, 0.66, 0.1);
  rise.add(left);
  add(left, new CapsuleGeometry(0.085, 0.2, 4, 8), fur, 0, -0.19, 0);
  add(left, new BoxGeometry(0.2, 0.06, 0.17), pink, 0, -0.42, 0.04);
  for (let i = -1; i <= 1; i++) {
    const claw = add(left, new ConeGeometry(0.02, 0.1, 6), cream, i * 0.06, -0.44, 0.15);
    claw.rotation.x = PI / 2;
  }
  const flash = makeFlash(gA.muzzle, 0.6);

  return {
    kind: 'mole', root, eye, muzzle: gA.muzzle, flash, mats, flipped: false,
    setOpacity: cloakFn(mats, root),
    update(p) {
      const h = smooth(p.hide), r = smooth(p.ready), t = p.t;
      rise.position.y = -1.6 * h + Math.sin(t * 1.9) * 0.012 * (1 - h);
      rise.rotation.x = 0.1 * h;
      head.rotation.y = p.aimYaw * 0.6 * r;
      head.rotation.x = -p.aimPitch * 0.4 * r;
      lampM.emissiveIntensity = 1.8 + Math.sin(t * 5) * 0.5;
      poseGunArm(gA.arm, r, p.aimYaw, p.aimPitch, p.recoil, -0.25);
      left.rotation.x = Math.sin(t * 1.1) * 0.06 - 0.15 - r * 0.8;
      setFlash(flash, p.flash);
    },
  };
}

// ================================================================ STRUZZO
const OST_STAND = [0.35, -0.1, -0.22, -0.2, 0.05, 0.28];
const OST_BURY = [1.6, 0.7, 0.5, 0.2, 0.1, 0.04];
function buildOstrich({ color }) {
  const { mats, M } = base();
  const root = new Group();
  const body = new Group();
  root.add(body);
  const fea = M(0x2b2b36, { r: 0.95 });
  const feaW = M(0xf2efe6, { r: 0.9 });
  const pink = M(0xe0a597, { r: 0.7 });
  const beakM = M(0xf2c14e, { r: 0.5 });
  const dark = M(0x0a0a0c, { r: 0.4 });
  const idm = M(color, { r: 0.5, e: color, ei: 0.5 });

  // zampe
  const legs = new Group();
  body.add(legs);
  for (const s of [-1, 1]) {
    add(legs, new CylinderGeometry(0.055, 0.04, 0.95, 8), pink, s * 0.17, 0.5, 0.0);
    add(legs, new BoxGeometry(0.1, 0.045, 0.28), pink, s * 0.17, 0.025, 0.1);
    add(legs, new BoxGeometry(0.035, 0.04, 0.14), dark, s * 0.17 + 0.04, 0.025, 0.28);
  }
  const trunk = new Group();
  trunk.position.y = 1.12;
  body.add(trunk);
  add(trunk, new SphereGeometry(0.5, 20, 16), fea, 0, 0, 0, 0.85, 0.78, 1.15);
  add(trunk, new SphereGeometry(0.34, 14, 10), feaW, 0, -0.08, 0.14, 0.9, 0.7, 1);
  // coda a ventaglio
  for (let i = -2; i <= 2; i++) {
    const f = add(trunk, new ConeGeometry(0.075, 0.55, 6), feaW, i * 0.1, 0.16 + (2 - Math.abs(i)) * 0.03, -0.62);
    f.rotation.x = -PI / 2 - 0.3;
    f.rotation.z = i * 0.2;
  }
  add(trunk, new BoxGeometry(0.34, 0.04, 0.5), idm, 0, 0.4, -0.05); // sella identità

  // collo a catena (cinematica diretta) + testa
  const NSEG = 6, L = 0.19;
  const joints = [];
  let parent = trunk;
  for (let i = 0; i < NSEG; i++) {
    const j = new Group();
    if (i === 0) j.position.set(0, 0.2, 0.4);
    else j.position.set(0, L, 0);
    parent.add(j);
    const rad = lerp(0.07, 0.05, i / (NSEG - 1));
    add(j, new CylinderGeometry(rad * 0.9, rad, L * 1.05, 8), pink, 0, L / 2, 0);
    if (i === 2) add(j, new TorusGeometry(rad + 0.012, 0.022, 6, 14), idm, 0, L * 0.5, 0).rotation.x = PI / 2; // fiocco
    joints.push(j);
    parent = j;
  }
  const head = new Group();
  head.position.set(0, L, 0);
  parent.add(head);
  add(head, new SphereGeometry(0.095, 14, 10), pink, 0, 0.02, 0.03, 1, 0.9, 1.2);
  const beak = add(head, new ConeGeometry(0.045, 0.14, 8), beakM, 0, 0.0, 0.17);
  beak.rotation.x = PI / 2;
  for (const s of [-1, 1]) {
    add(head, new SphereGeometry(0.035, 8, 6), M(0xffffff, { r: 0.3 }), s * 0.07, 0.05, 0.05);
    add(head, new SphereGeometry(0.018, 8, 6), dark, s * 0.095, 0.05, 0.06);
    add(head, new BoxGeometry(0.045, 0.01, 0.01), dark, s * 0.08, 0.095, 0.06).rotation.z = s * 0.5;
  }
  const eye = new Object3D();
  eye.position.set(0, 0.05, 0.08);
  head.add(eye);

  // ali con la pistola
  const gA = makeGunArm(M, fea, { len: 0.22, r: 0.07, handR: 0.08 });
  gA.arm.position.set(-0.42, 0.28, 0.12);
  trunk.add(gA.arm);
  const left = new Group();
  left.position.set(0.42, 0.28, 0.12);
  trunk.add(left);
  add(left, new CapsuleGeometry(0.07, 0.24, 4, 8), fea, 0, -0.2, 0);
  add(left, new SphereGeometry(0.075, 8, 6), feaW, 0, -0.42, 0);
  const flash = makeFlash(gA.muzzle, 0.6);

  return {
    kind: 'ostrich', root, eye, muzzle: gA.muzzle, flash, mats, flipped: false,
    setOpacity: cloakFn(mats, root),
    update(p) {
      const h = smooth(p.hide), r = smooth(p.ready), t = p.t;
      trunk.position.y = 1.12 - 0.45 * h + Math.sin(t * 1.4) * 0.01;
      legs.scale.y = 1 - 0.45 * h;
      for (let i = 0; i < NSEG; i++) {
        const sway = Math.sin(t * 1.3 + i * 0.7) * 0.05 * (1 - h) + (i > 2 ? p.aimYaw * 0 : 0);
        joints[i].rotation.x = lerp(OST_STAND[i], OST_BURY[i], h) + sway;
        joints[i].rotation.y = i >= 2 ? p.aimYaw * 0.25 * r * (1 - h) : 0;
      }
      head.rotation.x = -p.aimPitch * 0.3 * r;
      poseGunArm(gA.arm, r, p.aimYaw, p.aimPitch, p.recoil, -0.3);
      left.rotation.x = Math.sin(t * 1.5) * 0.08 - 0.1;
      left.rotation.z = -0.25;
      setFlash(flash, p.flash);
    },
  };
}

// ================================================================ PIPISTRELLO / SCIMMIA (appesi a testa in giù)
function buildBat({ color, env }, railY) {
  const { mats, M } = base();
  const root = new Group();
  const hang = new Group(); // modello "in piedi" che viene capovolto: i piedi stanno sulla sbarra
  hang.position.y = railY;
  hang.rotation.z = PI;
  root.add(hang);
  const body = new Group();
  hang.add(body);

  const fur = M(0x2c2538, { r: 0.95 });
  const furL = M(0x463b57, { r: 0.95 });
  const membrane = M(tint(color, -0.55), { r: 0.8, side: THREE.DoubleSide, e: tint(color, -0.7), ei: 0.5 });
  const pinkM = M(0xe59bb0, { r: 0.6 });
  const dark = M(0x050507, { r: 0.4 });
  const white = M(0xffffff, { r: 0.3 });
  const idm = M(color, { r: 0.4, e: color, ei: 0.8 });

  for (const s of [-1, 1]) {
    add(body, new CylinderGeometry(0.022, 0.03, 0.26, 6), fur, s * 0.06, 0.13, 0);
    add(body, new BoxGeometry(0.05, 0.03, 0.06), dark, s * 0.06, 0.01, 0);
  }
  add(body, new SphereGeometry(0.2, 18, 14), fur, 0, 0.52, 0, 1, 1.45, 0.9);
  add(body, new SphereGeometry(0.15, 12, 10), furL, 0, 0.5, 0.1, 1, 1.4, 0.6);
  add(body, new TorusGeometry(0.18, 0.025, 8, 18), idm, 0, 0.84, 0).rotation.x = PI / 2; // collare
  add(body, new BoxGeometry(0.1, 0.04, 0.02), idm, 0, 0.62, 0.17);

  const head = new Group();
  head.position.set(0, 0.99, 0.02);
  body.add(head);
  add(head, new SphereGeometry(0.15, 16, 12), fur, 0, 0, 0, 1, 0.95, 1.05);
  add(head, new SphereGeometry(0.055, 10, 8), pinkM, 0, -0.03, 0.14, 1.3, 0.85, 1);
  for (const s of [-1, 1]) {
    add(head, new SphereGeometry(0.04, 10, 8), dark, s * 0.065, 0.035, 0.115);
    add(head, new SphereGeometry(0.012, 6, 5), white, s * 0.07, 0.045, 0.145);
    const ear = add(head, new ConeGeometry(0.065, 0.24, 5), fur, s * 0.095, 0.2, 0);
    ear.rotation.z = -s * 0.28;
    const earIn = add(head, new ConeGeometry(0.04, 0.17, 5), pinkM, s * 0.1, 0.19, 0.025);
    earIn.rotation.z = -s * 0.28;
    add(head, new ConeGeometry(0.01, 0.045, 4), white, s * 0.025, -0.075, 0.15).rotation.x = PI;
  }
  const eye = new Object3D();
  eye.position.set(0, 0.03, 0.09);
  head.add(eye);

  // ali (membrane a spicchio di cilindro) — chiuse = avvolgono il corpo come un bozzolo
  const wingH = 1.0;
  const wingR = new Group();
  wingR.position.set(-0.2, 0.62, 0);
  body.add(wingR);
  const wingL = new Group();
  wingL.position.set(0.2, 0.62, 0);
  body.add(wingL);
  const mkMem = (thStart) => {
    const g = new CylinderGeometry(0.31, 0.25, wingH, 18, 1, true, thStart, 2.0);
    return g;
  };
  const memR = add(wingR, mkMem(-1.9), membrane, 0.2, 0, 0); // copre dal fianco -X fino a davanti
  const memL = add(wingL, mkMem(-0.1), membrane, -0.2, 0, 0);
  // un osso lungo il bordo
  add(wingR, new CylinderGeometry(0.012, 0.012, wingH, 5), fur, -0.12, 0, 0.01);
  add(wingL, new CylinderGeometry(0.012, 0.012, wingH, 5), fur, 0.12, 0, 0.01);

  // braccio con pistola (esce dall'ala destra)
  const gA = makeGunArm(M, fur, { len: 0.2, r: 0.05, handR: 0.06 });
  gA.arm.position.set(-0.18, 0.7, 0.05);
  body.add(gA.arm);
  const flash = makeFlash(gA.muzzle, 0.55);

  return {
    kind: 'bat', root, eye, muzzle: gA.muzzle, flash, mats, flipped: true,
    setOpacity: cloakFn(mats, root),
    update(p) {
      const h = smooth(p.hide), r = smooth(p.ready), t = p.t;
      hang.rotation.x = Math.sin(t * 0.9) * 0.05 * (1 - 0.6 * h);
      const open = r * (1 - h);
      wingR.rotation.y = -open * 1.5 + h * 0.34;   // l'ala destra si apre e libera il braccio
      wingL.rotation.y = open * 0.25 - h * 0.34;
      const sc = 1 + 0.1 * h;
      wingR.scale.set(sc, 1 + 0.06 * h, sc);
      wingL.scale.set(sc, 1 + 0.06 * h, sc);
      head.rotation.y = -p.aimYaw * 0.5 * r;
      poseGunArm(gA.arm, r, p.aimYaw, p.aimPitch, p.recoil, -0.2, true);
      gA.arm.visible = r > 0.05;
      setFlash(flash, p.flash);
    },
  };
}

function buildMonkey({ color }, railY) {
  const { mats, M } = base();
  const root = new Group();
  const hang = new Group();
  hang.position.y = railY;
  hang.rotation.z = PI;
  root.add(hang);
  const body = new Group();
  hang.add(body);

  const fur = M(0x7a4a2a, { r: 0.95 });
  const furD = M(0x4f2f19, { r: 0.95 });
  const face = M(0xf0cfa8, { r: 0.7 });
  const dark = M(0x070707, { r: 0.4 });
  const white = M(0xffffff, { r: 0.3 });
  const idm = M(color, { r: 0.5, e: color, ei: 0.7 });

  // coda arrotolata alla sbarra
  add(body, new TorusGeometry(0.075, 0.03, 8, 16), furD, 0, 0.04, 0).rotation.x = PI / 2;
  const tail = add(body, new CylinderGeometry(0.03, 0.04, 0.42, 8), furD, 0, 0.26, -0.1);
  tail.rotation.x = -0.35;
  // gambe e busto
  for (const s of [-1, 1]) {
    add(body, new CapsuleGeometry(0.06, 0.2, 4, 8), fur, s * 0.1, 0.5, -0.02).rotation.z = s * 0.2;
  }
  add(body, new SphereGeometry(0.22, 18, 14), fur, 0, 0.78, 0, 1, 1.3, 0.92);
  add(body, new SphereGeometry(0.16, 12, 10), face, 0, 0.74, 0.12, 1, 1.3, 0.6);
  add(body, new TorusGeometry(0.23, 0.035, 8, 20), idm, 0, 0.78, 0, 1, 1, 1.1).rotation.x = PI / 2 - 0.5; // fascia
  const head = new Group();
  head.position.set(0, 1.18, 0.03);
  body.add(head);
  add(head, new SphereGeometry(0.17, 18, 14), fur, 0, 0, 0);
  add(head, new SphereGeometry(0.125, 14, 10), face, 0, -0.015, 0.1, 1, 0.95, 0.55);
  for (const s of [-1, 1]) {
    add(head, new SphereGeometry(0.032, 8, 6), white, s * 0.055, 0.035, 0.165);
    add(head, new SphereGeometry(0.018, 8, 6), dark, s * 0.058, 0.035, 0.19);
    add(head, new SphereGeometry(0.065, 10, 8), fur, s * 0.17, 0.02, 0);
    add(head, new SphereGeometry(0.04, 8, 6), face, s * 0.18, 0.02, 0.02);
  }
  add(head, new BoxGeometry(0.07, 0.012, 0.02), dark, 0, -0.07, 0.17);
  add(head, new ConeGeometry(0.05, 0.12, 6), furD, 0, 0.19, 0);
  const eye = new Object3D();
  eye.position.set(0, 0.04, 0.1);
  head.add(eye);

  const gA = makeGunArm(M, face, { len: 0.34, r: 0.052, handR: 0.06, sleeve: fur });
  gA.arm.position.set(-0.25, 0.92, 0.02);
  body.add(gA.arm);
  const left = new Group();
  left.position.set(0.25, 0.92, 0.02);
  body.add(left);
  add(left, new CapsuleGeometry(0.052, 0.36, 4, 8), fur, 0, -0.23, 0);
  add(left, new SphereGeometry(0.06, 8, 6), face, 0, -0.48, 0);
  const flash = makeFlash(gA.muzzle, 0.55);

  return {
    kind: 'bat', root, eye, muzzle: gA.muzzle, flash, mats, flipped: true,
    setOpacity: cloakFn(mats, root),
    update(p) {
      const h = smooth(p.hide), r = smooth(p.ready), t = p.t;
      hang.rotation.x = Math.sin(t * 0.9) * 0.06 * (1 - 0.5 * h);
      body.scale.setScalar(1 - 0.1 * h);
      head.rotation.y = -p.aimYaw * 0.5 * r;
      head.rotation.x = h * -0.4;
      // al riparo: le braccia si incrociano davanti alla faccia
      const hr = lerp(-0.2, -2.1, h), hy = lerp(0, 0.7, h);
      left.rotation.x = Math.sin(t * 1.2) * 0.05 + lerp(0, hr + 0.2, h) - r * 0.6 * (1 - h);
      left.rotation.y = -hy;
      poseGunArm(gA.arm, r * (1 - h), p.aimYaw, p.aimPitch, p.recoil, lerp(-0.2, -2.0, h), true);
      if (h > 0.05) gA.arm.rotation.y = hy;
      setFlash(flash, p.flash);
    },
  };
}

// ================================================================ fabbrica
export function createCreature(kind, opts = {}) {
  const o = { color: 0xffffff, env: null, variant: 'bat', railY: 3.55, ...opts };
  switch (kind) {
    case 'human': return buildHuman('human', o);
    case 'ghost': return buildHuman('ghost', o);
    case 'mirror': return buildHuman('mirror', o);
    case 'turtle': return buildTurtle(o);
    case 'mole': return buildMole(o);
    case 'ostrich': return buildOstrich(o);
    case 'bat': return o.variant === 'monkey' ? buildMonkey(o, o.railY) : buildBat(o, o.railY);
    default: throw new Error(`creatura sconosciuta: ${kind}`);
  }
}

// ================================================================ viewmodel (pistola in prima persona)
export function buildViewmodel(kind, color) {
  const { mats, M } = base();
  const g = new Group();
  const inner = new Group();
  g.add(inner);
  const skinByKind = {
    human: 0xe3b08a, ghost: 0x141418, mirror: 0x1b1d24, turtle: 0x6cc04a, mole: 0xf0a0b0, ostrich: 0x2b2b36, bat: 0x2c2538, monkey: 0xf0cfa8,
  };
  const sleeveByKind = { human: color, ghost: 0x6a5a48, mirror: 0x15171d, turtle: 0x6cc04a, mole: 0x3d3744, ostrich: 0x2b2b36, bat: 0x2c2538, monkey: 0x7a4a2a };
  const skin = M(skinByKind[kind] ?? 0xe3b08a, { r: 0.6 });
  const sleeve = M(sleeveByKind[kind] ?? color, { r: 0.7 });
  // avambraccio che arriva dalla camera (verso -Z locale = dietro la pistola), in basso a destra
  const fore = add(inner, new CapsuleGeometry(0.048, 0.4, 4, 8), sleeve, 0.015, -0.07, -0.3);
  fore.rotation.x = PI / 2 + 0.22;
  add(inner, new SphereGeometry(0.055, 10, 8), skin, 0.0, -0.012, -0.075);
  const gun = makeGun(M);
  gun.position.set(0, 0.0, -0.1);
  gun.scale.setScalar(0.92);
  inner.add(gun);
  const muzzle = gun.userData.muzzle;
  const flash = makeFlash(muzzle, 0.7);
  // la pistola guarda verso -Z della camera: ruota di PI attorno a Y
  g.rotation.y = PI;
  g.position.set(0.19, -0.19, -0.56);
  const setLayer = (l) => g.traverse((o) => o.layers.set(l));
  return {
    group: g, muzzle, flash, setLayer,
    update(ready, recoil, flashAmt, hide, t) {
      // ready: arma alzata; recoil: rinculo; hide: arma fuori campo
      const down = (1 - ready) + hide;
      inner.rotation.x = down * 0.7 + recoil * -0.2;
      inner.position.z = recoil * -0.07; // dopo la rotazione di PI il rinculo va verso la camera
      inner.position.y = -down * 0.4 + Math.sin(t * 1.7) * 0.003;
      setFlash(flash, flashAmt);
    },
  };
}

// ================================================================ segnaposto (morti)
export function buildHat(color) {
  const g = new Group();
  const hat = new MeshStandardMaterial({ color: 0x3a3430, roughness: 0.8 });
  const band = new MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.6 });
  add(g, new CylinderGeometry(0.25, 0.25, 0.016, 20), hat, 0, 0.012, 0);
  add(g, new CylinderGeometry(0.13, 0.15, 0.14, 16), hat, 0, 0.09, 0);
  add(g, new TorusGeometry(0.145, 0.018, 6, 20), band, 0, 0.05, 0).rotation.x = PI / 2;
  g.rotation.z = 0.12;
  return g;
}

export function buildDeadMarker(color) {
  const g = new Group();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const s of [-1, 1]) add(g, new BoxGeometry(0.7, 0.012, 0.09), m, 0, 0.02, 0).rotation.y = s * PI / 4;
  const ring = add(g, new THREE.RingGeometry(0.45, 0.5, 28), m, 0, 0.018, 0);
  ring.rotation.x = -PI / 2;
  return g;
}
