// Piccole utilità matematiche condivise.
export const PI = Math.PI;
export const TAU = Math.PI * 2;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (a === b ? 0 : clamp((v - a) / (b - a)));
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const smoother = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
export const easeOutBack = (t) => { t = clamp(t); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

/** Smorzamento esponenziale indipendente dal frame-rate (k = rapidità). */
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
/** Avvicina v a goal di al massimo `step`. */
export const approach = (v, goal, step) => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step));

/** Porta un angolo in [-PI, PI]. */
export const wrapPI = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
export const dampAngle = (a, b, k, dt) => a + wrapPI(b - a) * (1 - Math.exp(-k * dt));

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const chance = (p) => Math.random() < p;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** Rumore liscio pseudo-casuale in [-1, 1] (somma di sinusoidi non commensurabili). */
export function noise(t, seed = 0) {
  return Math.sin(t * 1.0 + seed * 12.9898) * 0.5
    + Math.sin(t * 2.31 + seed * 78.233) * 0.3
    + Math.sin(t * 4.73 + seed * 37.719) * 0.2;
}

/** PRNG deterministico (mulberry32) per le decorazioni dell'arena. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const fmtTime = (s) => {
  s = Math.max(0, s);
  const whole = Math.floor(s);
  const tenth = Math.floor((s - whole) * 10);
  return s < 10 ? `${whole}.${tenth}` : `${whole}`;
};
