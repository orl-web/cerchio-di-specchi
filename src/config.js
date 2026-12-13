// Configurazione di modalità, colori, difficoltà. Tutti i testi dell'interfaccia sono in italiano.

export const FIGHTER_COLORS = [
  0xffd23f, // 0 = il giocatore (oro)
  0xff3b5c, 0x2ea8ff, 0x45e07a, 0xb066ff, 0xff8a2b, 0x22e6d2, 0xff6ec7, 0xc8d4e8, 0x9be000,
];
export const COLOR_NAMES = ['Oro', 'Rosso', 'Blu', 'Verde', 'Viola', 'Arancio', 'Turchese', 'Rosa', 'Argento', 'Lime'];
export const BOT_NAMES = ['Bruno', 'Gina', 'Otto', 'Mina', 'Rocco', 'Lia', 'Ugo', 'Zara', 'Nico', 'Elsa'];

export const DIFFICULTY = {
  facile: { label: 'Facile', react: [0.55, 1.05], aim: [0.55, 1.0], acc: 0.55, camp: 0.25, wary: 0.25, hide: 0.2 },
  normale: { label: 'Normale', react: [0.32, 0.7], aim: [0.3, 0.7], acc: 0.74, camp: 0.4, wary: 0.5, hide: 0.45 },
  duro: { label: 'Duro', react: [0.18, 0.42], aim: [0.18, 0.45], acc: 0.88, camp: 0.5, wary: 0.8, hide: 0.7 },
};

// Tempo del round: parte da `start` secondi e scende fino a 2 (decadimento per round) oppure è casuale 2–30.
export const TIMER = {
  decay: 0.68,
  min: 2,
  max: 30,
};

/**
 * Ogni modalità ha il suo animale (o uomo), il suo modo di "nascondersi", il suo modo di vedere e la sua camera.
 *  kind            : modello 3D
 *  autoHideTurn    : il giro avviene "dentro" il riparo (tartarughe/talpe): testa rientra → ruota → riemerge
 *  turnTime        : durata della rotazione di 180°
 *  hideIn/hideOut  : tempo per ripararsi / uscire dal riparo
 *  blind           : quanta visione perdi quando sei al riparo (0..1) — 1 = visione zero
 *  hit             : punti (nel sistema locale del combattente) e raggio del bersaglio
 */
export const MODES = {
  arcade: {
    id: 'arcade', kind: 'human', title: 'ARCADE', animal: 'Uomo', glyph: '🕹️',
    blurb: 'Come nei cabinati: o spari o ti abbassi fino a terra. Mai le due cose insieme.',
    rules: [
      'Ti abbassi dietro il riparo: nessuno può colpirti, ma non puoi sparare.',
      'Dal basso dello specchio si intravede appena chi è girato.',
    ],
    hideKey: 'ABBASSATI', hideVerb: 'ti abbassi', hideState: 'AL RIPARO', exposedWord: 'in piedi',
    autoHideTurn: false, turnTime: 0.38, hideIn: 0.2, hideOut: 0.24, blind: 0.0,
    showAlive: true, ringScale: 1.0, eyeStand: 1.64, eyeHide: 0.42,
    hit: { pts: [[0, 1.28, 0], [0, 1.68, 0]], r: 0.34 },
    mirror: { dist: 1.5, w: 2.35, h: 2.0, cy: 1.1 },
    theme: {
      bg: 0x070516, fog: [0x0a0620, 9, 40], floor: 0x130e2c, wall: 0x0c0830, ring: 0x00e5ff, accent: 0xff2bd6,
      hemi: [0x7a6cff, 0x1a0a3a, 1.15], key: [0xb9a8ff, 1.2], fill: [0xff2bd6, 0x00e5ff],
    },
    sway: { pos: 0.012, rot: 0.0035, speed: 0.9 },
  },
  ghost: {
    id: 'ghost', kind: 'ghost', title: 'INVISIBILE', animal: 'Uomo invisibile', glyph: '👻',
    blurb: 'Puoi sparire: invisibile nessuno ti vede né ti colpisce… ma per sparare devi riapparire.',
    rules: [
      'Il mantello ti rende invisibile (anche nello specchio): sei al sicuro ma non puoi sparare.',
      'Un giocatore eliminato lascia solo il cappello a terra: chi è sparito e senza cappello è ancora vivo.',
    ],
    hideKey: 'SPARISCI', hideVerb: 'sparisci', hideState: 'INVISIBILE', exposedWord: 'visibile',
    autoHideTurn: false, turnTime: 0.4, hideIn: 0.26, hideOut: 0.22, blind: 0.0,
    showAlive: true, ringScale: 1.0, eyeStand: 1.64, eyeHide: 1.64,
    hit: { pts: [[0, 1.28, 0], [0, 1.68, 0]], r: 0.34 },
    mirror: { dist: 1.5, w: 2.35, h: 2.0, cy: 1.1 },
    theme: {
      bg: 0x040507, fog: [0x06080d, 8, 32], floor: 0x0c1017, wall: 0x070a10, ring: 0xdfeaff, accent: 0xffffff,
      hemi: [0x8aa0c8, 0x05060a, 0.9], key: [0xffffff, 1.5], fill: [0x6aa0ff, 0xffffff],
    },
    sway: { pos: 0.01, rot: 0.003, speed: 0.8 },
  },
  turtle: {
    id: 'turtle', kind: 'turtle', title: 'TARTARUGHE', animal: 'Tartaruga', glyph: '🐢',
    blurb: 'Ogni volta che ti giri la testa rientra nel guscio. Durante il giro sei al sicuro, ma cieco.',
    rules: [
      'Girarsi = testa dentro, rotazione nel guscio, testa fuori: il giro è lento ma protetto.',
      'Con la testa dentro vedi solo una fessura buia.',
    ],
    hideKey: 'TESTA DENTRO', hideVerb: 'rientri nel guscio', hideState: 'NEL GUSCIO', exposedWord: 'testa fuori',
    autoHideTurn: true, turnTime: 0.3, hideIn: 0.22, hideOut: 0.26, blind: 0.88,
    showAlive: true, ringScale: 1.0, eyeStand: 1.04, eyeHide: 0.78,
    hit: { pts: [[0, 0.7, 0], [0, 1.02, 0.12]], r: 0.38 },
    mirror: { dist: 1.35, w: 2.6, h: 1.9, cy: 1.0 },
    theme: {
      bg: 0x082826, fog: [0x0b3431, 7, 34], floor: 0x1a4a30, wall: 0x0b3330, ring: 0x7dffb0, accent: 0xffe066,
      hemi: [0x9fffe0, 0x1a3a22, 1.2], key: [0xfff2c0, 1.1], fill: [0x4dffc4, 0xffe066],
    },
    sway: { pos: 0.014, rot: 0.004, speed: 0.7 },
  },
  mole: {
    id: 'mole', kind: 'mole', title: 'TALPE', animal: 'Talpa', glyph: '🕳️',
    blurb: 'Esci dalla buca solo per sparare. Sottoterra sei al sicuro ma hai visione zero.',
    rules: [
      'Stessa dinamica delle tartarughe: ti giri sottoterra e riemergi di fronte agli altri.',
      'Sottoterra non vedi niente: solo il suono ovattato dei colpi.',
    ],
    hideKey: 'SOTTOTERRA', hideVerb: 'scavi sottoterra', hideState: 'SOTTOTERRA', exposedWord: 'fuori dalla buca',
    autoHideTurn: true, turnTime: 0.28, hideIn: 0.26, hideOut: 0.3, blind: 1.0,
    showAlive: true, ringScale: 0.95, eyeStand: 0.96, eyeHide: -0.7,
    hit: { pts: [[0, 0.5, 0], [0, 0.98, 0.1]], r: 0.38 },
    mirror: { dist: 1.2, w: 2.4, h: 1.7, cy: 0.9 },
    theme: {
      bg: 0x100a07, fog: [0x1a100b, 6, 28], floor: 0x3b2718, wall: 0x1a110c, ring: 0xffb347, accent: 0xffd23f,
      hemi: [0xffd9a0, 0x2a180c, 1.0], key: [0xffc780, 1.2], fill: [0xff9a3d, 0xffd23f],
    },
    sway: { pos: 0.016, rot: 0.004, speed: 1.0 },
  },
  ostrich: {
    id: 'ostrich', kind: 'ostrich', title: 'STRUZZI', animal: 'Struzzo', glyph: '🪶',
    blurb: 'Testa sotto la sabbia per ripararti. La camera sale e scende lungo il collo e guarda il mondo da sotto.',
    rules: [
      'Con la testa sotto la sabbia la camera è sotto terra: vedi solo ombre e zampe sfocate.',
      'Il collo oscilla: inquadrare il bersaglio non è facile.',
    ],
    hideKey: 'TESTA NELLA SABBIA', hideVerb: 'infili la testa nella sabbia', hideState: 'TESTA SOTTO', exposedWord: 'testa su',
    autoHideTurn: false, turnTime: 0.46, hideIn: 0.34, hideOut: 0.38, blind: 0.65,
    showAlive: true, ringScale: 1.2, eyeStand: 2.3, eyeHide: -0.35,
    hit: { pts: [[0, 1.3, 0], [0, 2.15, 0.35]], r: 0.46 },
    mirror: { dist: 1.8, w: 3.2, h: 3.4, cy: 1.6 },
    theme: {
      bg: 0xf4a24f, fog: [0xe9955a, 12, 46], floor: 0xdba868, wall: 0xf08a4b, ring: 0xfff0b8, accent: 0xff5e5e,
      hemi: [0xffe2b0, 0x9a6a3a, 1.5], key: [0xfff0c8, 2.2], fill: [0xff8a4b, 0xffd23f],
    },
    sway: { pos: 0.05, rot: 0.01, speed: 0.75 },
  },
  bat: {
    id: 'bat', kind: 'bat', title: 'PIPISTRELLI', animal: 'Pipistrello / Scimmia', glyph: '🦇',
    blurb: 'Appesi a testa in giù: vista dall’alto verso il basso, capovolta. Avvolgiti nelle ali per ripararti.',
    rules: [
      'La camera è capovolta: il pavimento sta sopra la tua testa, destra e sinistra restano invertite.',
      'Appeso oscilli come un pendolo: il mirino balla, lo specchio no.',
    ],
    hideKey: 'AVVOLGITI', hideVerb: 'ti avvolgi', hideState: 'AVVOLTO', exposedWord: 'ali aperte',
    autoHideTurn: false, turnTime: 0.46, hideIn: 0.3, hideOut: 0.3, blind: 0.7,
    showAlive: true, ringScale: 1.1, eyeStand: 2.4, eyeHide: 2.4,
    hit: { pts: [[0, 2.85, 0], [0, 2.45, 0.1]], r: 0.42 },
    mirror: { dist: 1.6, w: 3.0, h: 3.2, cy: 1.95 },
    theme: {
      bg: 0x0b0919, fog: [0x120d2e, 7, 34], floor: 0x1b1738, wall: 0x0f0b26, ring: 0xb06bff, accent: 0xff5ea8,
      hemi: [0x8a7cff, 0x140a2a, 1.2], key: [0xc9b8ff, 1.3], fill: [0xb06bff, 0xff5ea8],
    },
    themeMonkey: {
      bg: 0x0c2a14, fog: [0x14401f, 7, 36], floor: 0x25502a, wall: 0x0f3419, ring: 0xb6ff5e, accent: 0xffb347,
      hemi: [0xd8ffc0, 0x1a3a1a, 1.3], key: [0xfff4c0, 1.5], fill: [0x8dff5e, 0xffb347],
    },
    sway: { pos: 0.05, rot: 0.012, speed: 0.6 },
    railY: 3.55,
  },
  mirror: {
    id: 'mirror', kind: 'mirror', title: 'SPECCHI', animal: 'Uomo con specchio sulla schiena', glyph: '🪞',
    blurb: 'Specchi infrangibili davanti e sulla schiena. La camera ondeggia: inquadrare gli altri è un incubo.',
    rules: [
      'Chi si gira vede solo specchi sulle schiene: non può sapere chi è ancora vivo.',
      'Non c’è nessuna lista dei vivi. Si spara solo a chi è girato verso di te: il resto è specchio infrangibile.',
    ],
    hideKey: 'ABBASSATI', hideVerb: 'ti abbassi', hideState: 'AL RIPARO', exposedWord: 'girato',
    autoHideTurn: false, turnTime: 0.38, hideIn: 0.2, hideOut: 0.24, blind: 0.0,
    showAlive: false, ringScale: 1.05, eyeStand: 1.64, eyeHide: 0.42, wild: true,
    hit: { pts: [[0, 1.28, 0], [0, 1.68, 0]], r: 0.34 },
    mirror: { dist: 1.5, w: 2.35, h: 2.0, cy: 1.1 },
    theme: {
      bg: 0x040507, fog: [0x07090d, 10, 44], floor: 0x090b10, wall: 0x0b0e14, ring: 0xffffff, accent: 0x9ad7ff,
      hemi: [0xdfeaff, 0x0a0c12, 1.0], key: [0xffffff, 1.6], fill: [0x9ad7ff, 0xffffff],
    },
    sway: { pos: 0.09, rot: 0.02, speed: 0.55 },
  },
};

export const MODE_ORDER = ['arcade', 'ghost', 'turtle', 'mole', 'ostrich', 'bat', 'mirror'];

export const DEFAULT_SETTINGS = {
  mode: 'arcade',
  players: 6,
  difficulty: 'normale',
  startTime: 30,
  timerMode: 'decay', // 'decay' (30→2) oppure 'random' (2–30)
  batVariant: 'bat',  // 'bat' | 'monkey'
  sound: true,
  assist: true,
};
