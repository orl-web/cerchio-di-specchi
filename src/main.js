// Punto di ingresso: renderer, ciclo principale, input, menu ↔ partita.
import * as THREE from 'three';
import { MODES, MODE_ORDER, DEFAULT_SETTINGS } from './config.js';
import { Sound } from './audio.js';
import { FX } from './fx.js';
import { CameraRig } from './camera.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { createCreature } from './models.js';
import { noise, clamp } from './util.js';

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const DPR = () => Math.min(window.devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(DPR());
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, 1, 0.05, 140);
const sound = new Sound();
const fx = new FX(scene);
const rig = new CameraRig(camera, scene);
const game = new Game({ renderer, scene, camera, rig, fx, sound });

// ------------------------------------------------------------------ impostazioni persistenti
const store = {
  get(k, d) { try { const v = localStorage.getItem(`cds.v1.${k}`); return v ? { ...d, ...JSON.parse(v) } : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(`cds.v1.${k}`, JSON.stringify(v)); } catch (e) { /* storage non disponibile */ } },
};
const settings = store.get('settings', { ...DEFAULT_SETTINGS });
if (!MODES[settings.mode]) settings.mode = DEFAULT_SETTINGS.mode;
const stats = store.get('stats', { wins: {}, games: 0 });
sound.enabled = settings.sound;

let state = 'loading'; // loading | menu | playing
let paused = false;

// ------------------------------------------------------------------ UI
const ui = new UI({
  play: () => startPlaying(),
  again: () => startPlaying(),
  menu: () => toMenu(),
  resume: () => setPaused(false),
  setting: (k, v) => changeSetting(k, v),
});

function viewportSize() {
  const pr = DPR();
  return { w: Math.min(2048, Math.round(window.innerWidth * pr * 0.9)), h: Math.min(1400, Math.round(window.innerHeight * pr * 0.9)) };
}

function changeSetting(k, v) {
  sound.init();
  sound.click();
  settings[k] = v;
  store.set('settings', settings);
  if (k === 'sound') { sound.setEnabled(v); if (v) sound.startAmbient(settings.mode); }
  if (k === 'mode' || k === 'batVariant' || k === 'players') { loadDemo(); }
  ui.renderMenu();
}

function loadDemo() {
  game.load(settings.mode, settings, { demo: true, size: viewportSize() });
  ui.setAccent(game.mode, settings.batVariant);
  game.startMatch();
  state = 'menu';
  if (sound.ctx && settings.sound) sound.startAmbient(settings.mode);
}

function toMenu() {
  paused = false;
  ui.hidePause();
  document.body.classList.remove('playing');
  loadDemo();
  ui.showMenu(settings, stats);
}

function startPlaying() {
  sound.init();
  sound.start();
  paused = false;
  ui.hideMenu();
  ui.el.help.classList.remove('on');
  game.load(settings.mode, settings, { demo: false, size: viewportSize() });
  ui.setAccent(game.mode, settings.batVariant);
  ui.startHud(game);
  game.startMatch();
  state = 'playing';
  if (settings.sound) sound.startAmbient(settings.mode);
  canvas.focus();
}

function setPaused(p) {
  if (state !== 'playing') return;
  paused = p;
  if (p) ui.showPause(); else ui.hidePause();
  ui.el.help.classList.remove('on');
}

// ------------------------------------------------------------------ eventi di gioco
game.on((type, d) => {
  const playing = !game.demo;
  switch (type) {
    case 'countdown':
      if (playing) ui.banner(d.n > 3 ? 'Pronti?' : String(d.n), d.n > 3 ? game.mode.animal : '');
      break;
    case 'roundStart':
      if (playing) {
        sound.roundStart();
        ui.banner(`Round ${d.round}`, `${d.T} secondi — gira e spara almeno una volta`);
      }
      break;
    case 'tick':
      if (playing && d.sec <= 10 && d.sec > 0) sound.tick(d.urgent);
      break;
    case 'timeUp':
      if (playing) ui.banner('Tempo!', '');
      break;
    case 'hint':
      ui.toast(d.text);
      break;
    case 'myShot':
      ui.flash(0.18);
      break;
    case 'eliminated': {
      if (!playing) break;
      const { f, cause, by } = d;
      const hide = !game.mode.showAlive;
      if (f.isHuman) {
        ui.feed(cause === 'inattivo' ? 'Sei eliminato: <b>nessuna azione</b>' : `Sei stato colpito da ${ui.dot(by)}<b>${by.name}</b>`, 'bad');
        sound.eliminated();
        ui.banner('Eliminato', cause === 'inattivo' ? 'nessuna azione entro il tempo' : `colpito da ${by.name}`, true);
      } else if (cause === 'colpito') {
        if (by && by.isHuman) { ui.feed(`${ui.dot(f)}Hai colpito <b>${hide ? 'un giocatore' : f.name}</b>!`, 'me'); sound.kill(); }
        else ui.feed(hide ? 'Un giocatore è stato colpito' : `${ui.dot(by)}${by.name} ha colpito ${ui.dot(f)}<b>${f.name}</b>`);
      } else ui.feed(hide ? 'Un giocatore eliminato: nessuna azione' : `${ui.dot(f)}<b>${f.name}</b> eliminato: nessuna azione`);
      break;
    }
    case 'roundEnd':
      if (playing && d.lazy.length) {
        const names = game.mode.showAlive ? d.lazy.map((f) => f.name).join(', ') : `${d.lazy.length} giocatori`;
        ui.banner('Nessuna azione', `eliminati: ${names}`, true);
      }
      break;
    case 'matchEnd': {
      if (!playing) break;
      stats.games++;
      if (d.humanWon) stats.wins[game.mode.id] = (stats.wins[game.mode.id] || 0) + 1;
      store.set('stats', stats);
      sound.setMuffle(0);
      if (d.humanWon) sound.win(); else sound.lose();
      ui.banner(d.humanWon ? 'Vittoria!' : d.draw ? 'Pareggio' : 'Fine', '', true);
      setTimeout(() => { if (game.phase === 'over' && !game.demo) ui.showEnd(game, d); }, 1800);
      break;
    }
    default: break;
  }
});

// ------------------------------------------------------------------ input
const inp = game.input;
function setPointer(e) {
  inp.px = e.clientX; inp.py = e.clientY;
  inp.mx = (e.clientX / window.innerWidth) * 2 - 1;
  inp.my = -(e.clientY / window.innerHeight) * 2 + 1;
}
const playingNow = () => state === 'playing' && !paused;

window.addEventListener('pointermove', (e) => { setPointer(e); });
canvas.addEventListener('pointerdown', (e) => {
  sound.init();
  setPointer(e);
  if (!playingNow()) return;
  if (e.button === 2) inp.zoom = true;
  else if (e.button === 0 || e.pointerType === 'touch') inp.fire = true;
});
window.addEventListener('pointerup', (e) => { if (e.button === 2) inp.zoom = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  sound.init();
  if (e.code === 'KeyM' && !e.repeat) { settings.sound = !settings.sound; store.set('settings', settings); sound.setEnabled(settings.sound); if (settings.sound) sound.startAmbient(settings.mode); ui.toast(settings.sound ? 'Audio acceso' : 'Audio spento'); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (ui.el.help.classList.contains('on')) { ui.el.help.classList.remove('on'); return; }
    if (state === 'playing' && game.phase !== 'over') setPaused(!paused);
    return;
  }
  if (e.code === 'Enter') {
    if (state === 'menu' && !ui.el.help.classList.contains('on')) startPlaying();
    else if (state === 'playing' && game.phase === 'over' && ui.el.end.classList.contains('on')) startPlaying();
    return;
  }
  if (!playingNow()) return;
  switch (e.code) {
    case 'Space': if (!e.repeat) inp.turn = true; e.preventDefault(); break;
    case 'ShiftLeft': case 'ShiftRight': case 'KeyS': case 'ControlLeft': case 'ArrowDown': inp.hide = true; e.preventDefault(); break;
    case 'KeyZ': inp.zoom = true; break;
    case 'KeyF': if (game.human && !game.human.alive) game.timeScale = game.timeScale > 1 ? 1 : 4; break;
    default: break;
  }
});
window.addEventListener('keyup', (e) => {
  switch (e.code) {
    case 'ShiftLeft': case 'ShiftRight': case 'KeyS': case 'ControlLeft': case 'ArrowDown': inp.hide = false; break;
    case 'KeyZ': inp.zoom = false; break;
    default: break;
  }
});
window.addEventListener('blur', () => { inp.hide = false; inp.zoom = false; if (state === 'playing' && game.phase !== 'over') setPaused(true); });

// pulsanti touch
document.body.classList.toggle('touch', window.matchMedia('(pointer: coarse)').matches);
{
  const tT = document.getElementById('tTurn'), tH = document.getElementById('tHide');
  tT.addEventListener('pointerdown', (e) => { e.stopPropagation(); sound.init(); inp.turn = true; });
  tH.addEventListener('pointerdown', (e) => { e.stopPropagation(); inp.hide = true; });
  const rel = () => { inp.hide = false; };
  tH.addEventListener('pointerup', rel); tH.addEventListener('pointerleave', rel); tH.addEventListener('pointercancel', rel);
}

// ------------------------------------------------------------------ dimensioni
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(DPR());
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  inp.w = w; inp.h = h;
  const s = viewportSize();
  if (game.arena) game.arena.setMirrorSize(s.w, s.h);
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ ritratti per il menu (resi dai modelli veri)
function renderPortraits() {
  const out = {};
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x556677, 1.5));
  const d1 = new THREE.DirectionalLight(0xffffff, 2.6); d1.position.set(2.5, 3.5, 4); sc.add(d1);
  const d2 = new THREE.DirectionalLight(0x66ccff, 1.4); d2.position.set(-3, 2, -2); sc.add(d2);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const rt = new THREE.WebGLRenderTarget(256, 256, { samples: 0 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const buf = new Uint8Array(256 * 256 * 4);
  const c2 = document.createElement('canvas');
  c2.width = c2.height = 256;
  const g2 = c2.getContext('2d');
  const frame = { human: [1.0, 5.2], ghost: [1.0, 5.2], mirror: [1.0, 5.2], turtle: [0.75, 4.4], mole: [0.65, 4.2], ostrich: [1.3, 7.8], bat: [2.85, 5.4] };
  const prevBg = scene.background;
  for (const id of MODE_ORDER) {
    const m = MODES[id];
    const cr = createCreature(m.kind, { color: id === 'bat' ? 0xb066ff : 0x2ea8ff, env: null, variant: 'bat', railY: m.railY || 3.55 });
    cr.root.rotation.y = 0.5;
    cr.update({ t: 0.3, hide: 0, ready: 0.8, recoil: 0, flash: 0, aimYaw: 0.15, aimPitch: 0.05, dead: 0 });
    sc.add(cr.root);
    const [ty, dist] = frame[m.kind];
    cam.position.set(0, ty + 0.15, dist);
    cam.lookAt(0, ty, 0);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, 256, 256, buf);
    const img = g2.createImageData(256, 256);
    for (let y = 0; y < 256; y++) img.data.set(buf.subarray((255 - y) * 1024, (256 - y) * 1024), y * 1024);
    g2.clearRect(0, 0, 256, 256);
    g2.putImageData(img, 0, 0);
    out[id] = c2.toDataURL('image/png');
    sc.remove(cr.root);
    cr.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((mm) => mm.dispose()); });
  }
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);
  rt.dispose();
  scene.background = prevBg;
  return out;
}

// ------------------------------------------------------------------ ciclo principale
let last = performance.now();
const camCtx = { mx: 0, my: 0, round: 1, R: 3, high: 5 };
function updateOnce(dt) {
  if (!paused) game.update(dt);
  if (game.arena) { camCtx.R = game.arena.R; camCtx.high = game.mode.id === 'bat' ? 5.8 : 5.0; }
  camCtx.round = game.round;
  if (game.demo || !game.human) {
    const t = game.t;
    camCtx.mx = noise(t * 0.21, 7) * 0.5; camCtx.my = noise(t * 0.17, 9) * 0.25;
  } else { camCtx.mx = inp.mx; camCtx.my = inp.my; }
  rig.update(paused ? 0 : dt, game.t, camCtx);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
  last = now;
  updateOnce(dt);
  ui.update(game, rig, dt);
  renderer.render(scene, camera);
}

// ------------------------------------------------------------------ avvio
function boot() {
  try {
    ui.portraits = renderPortraits();
  } catch (e) { console.warn('ritratti non disponibili', e); }
  loadDemo();
  ui.showMenu(settings, stats);
  ui.hideLoading();
  requestAnimationFrame(frame);
}
boot();

// aiuto per collaudo e debug (nessun effetto sul gioco)
window.__cds = {
  game, rig, ui, renderer, scene, camera, settings, sound, fx,
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { game.update(dt); } },
  setState(s) { state = s; },
  toMenu, startPlaying, loadDemo,
  /** Collaudo: avvia subito una partita nella modalità data, saltando il conto alla rovescia. */
  quick(modeId, o = {}) {
    settings.mode = modeId; Object.assign(settings, o);
    startPlaying();
    game.phaseT = 99; game.update(0.01);
    return { phase: game.phase, T: game.roundT };
  },
  /** Collaudo: i bot restano fermi e il round non scade. */
  freeze() { game.brains.clear(); game.timeLeft = 99999; game.roundT = 99999; },
  get state() { return state; },
};
