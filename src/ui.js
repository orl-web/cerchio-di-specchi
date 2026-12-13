// Interfaccia: menu, HUD, banner, schermate di pausa / aiuto / fine partita. Tutto in italiano.
import { MODES, MODE_ORDER, DIFFICULTY, COLOR_NAMES } from './config.js';
import { fmtTime, clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const hexCss = (c) => `#${c.toString(16).padStart(6, '0')}`;

export class UI {
  constructor(h) {
    this.h = h; // callback: play, menu, setting, resume, again, help
    this.settings = null;
    this.portraits = {};
    this.stats = {};
    this.el = {
      menu: $('menu'), menuL: $('menuL'), help: $('help'), helpBox: $('helpBox'), pause: $('pause'), pauseBox: $('pauseBox'),
      end: $('end'), endBox: $('endBox'), loading: $('loading'), hud: $('hud'),
      clock: $('clock'), round: $('round'), bar: $('bar').firstElementChild, chips: $('chips'), alive: $('alivecount'),
      modeName: $('modeName'), modeAnimal: $('modeAnimal'), coach: $('coach'), quota: $('quota'), keys: $('keys'),
      banner: $('banner'), bannerT: $('bannerT'), bannerS: $('bannerS'), feed: $('feed'), cross: $('cross'), toast: $('toast'),
      shell: $('fx-shell'), black: $('fx-black'), sand: $('fx-sand'), wings: $('fx-wings'), cloak: $('fx-cloak'), hurt: $('fx-hurt'),
      vignette: $('fx-vignette'), flash: $('fx-flash'),
    };
    this._chipsKey = '';
    this._last = {};
    this._toastT = 0;
  }

  hideLoading() { this.el.loading.classList.remove('on'); this.el.loading.style.display = 'none'; }

  setAccent(mode, variant) {
    const th = mode.id === 'bat' && variant === 'monkey' ? mode.themeMonkey : mode.theme;
    const root = document.documentElement.style;
    const acc = mode.id === 'ostrich' ? 0xffe27a : th.ring;
    root.setProperty('--acc', hexCss(acc));
    root.setProperty('--acc2', hexCss(th.accent));
  }

  // ------------------------------------------------------------------ menu
  showMenu(settings, stats) {
    this.settings = settings;
    this.stats = stats || {};
    document.body.classList.remove('playing');
    this.el.end.classList.remove('on');
    this.el.pause.classList.remove('on');
    this.el.menu.classList.add('on');
    this.renderMenu();
  }
  hideMenu() { this.el.menu.classList.remove('on'); }

  renderMenu() {
    const s = this.settings;
    const mode = MODES[s.mode];
    const seg = (key, items, cur) => `<div class="seg" data-key="${key}">${items.map(([v, l]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const cards = MODE_ORDER.map((id) => {
      const m = MODES[id];
      const pic = this.portraits[id] ? `<img alt="" src="${this.portraits[id]}">` : m.glyph;
      return `<div class="card ${id === s.mode ? 'sel' : ''}" data-mode="${id}"><div class="pic">${pic}</div><b>${m.title}</b><small>${m.animal}</small></div>`;
    }).join('');
    const wins = this.stats.wins || {};
    const totalWins = Object.values(wins).reduce((a, b) => a + b, 0);
    this.el.menuL.innerHTML = `
      <div><div id="logo">Cerchio<br>di Specchi</div><div id="tag">Girati · Spara · Non restare fermo</div></div>
      <div id="cards">${cards}</div>
      <div id="desc" class="panel"><h3>${mode.title} <small style="font-size:13px;color:var(--dim);letter-spacing:.14em">· ${mode.animal}</small></h3>
        <p>${mode.blurb}</p><ul>${mode.rules.map((r) => `<li>${r}</li>`).join('')}</ul></div>
      <div class="row"><label>Giocatori</label>${seg('players', [[4, '4'], [6, '6'], [8, '8']], s.players)}</div>
      <div class="row"><label>Difficoltà</label>${seg('difficulty', Object.entries(DIFFICULTY).map(([k, v]) => [k, v.label]), s.difficulty)}</div>
      <div class="row"><label>Tempo round</label>${seg('timerMode', [['decay', 'Scende fino a 2 s'], ['random', 'Casuale 2–30 s']], s.timerMode)}
        ${s.timerMode === 'decay' ? seg('startTime', [[30, '30 s'], [20, '20 s'], [12, '12 s']], s.startTime) : ''}</div>
      ${s.mode === 'bat' ? `<div class="row"><label>Animale</label>${seg('batVariant', [['bat', '🦇 Pipistrello'], ['monkey', '🐒 Scimmia']], s.batVariant)}</div>` : ''}
      <div class="row"><label>Mira assistita</label>${seg('assist', [[1, 'Sì'], [0, 'No']], s.assist ? 1 : 0)}
        <label style="min-width:auto;margin-left:10px">Audio</label>${seg('sound', [[1, 'On'], [0, 'Off']], s.sound ? 1 : 0)}</div>
      <div id="menuBtns"><button class="btn" id="playBtn">Gioca</button><button class="btn sec" id="helpBtn">Come si gioca</button></div>
      <div id="stats">Partite vinte: ${totalWins}${wins[s.mode] ? ` (${wins[s.mode]} in questa modalità)` : ''} · Invio = Gioca</div>`;
    const m = this.el.menuL;
    m.querySelectorAll('.card').forEach((c) => c.addEventListener('click', () => this.h.setting('mode', c.dataset.mode)));
    m.querySelectorAll('.seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const k = sg.dataset.key;
      let v = b.dataset.v;
      if (['players', 'startTime'].includes(k)) v = Number(v);
      if (['assist', 'sound'].includes(k)) v = v === '1';
      this.h.setting(k, v);
    })));
    $('playBtn').addEventListener('click', () => this.h.play());
    $('helpBtn').addEventListener('click', () => this.showHelp());
  }

  showHelp() {
    const rows = MODE_ORDER.map((id) => {
      const m = MODES[id];
      return `<li><b>${m.title}</b> (${m.animal}): ${m.blurb}</li>`;
    }).join('');
    this.el.helpBox.innerHTML = `
      <h2>Come si gioca</h2>
      <div class="sub">Un cerchio di tiratori fermi, di spalle, davanti a specchi infrangibili.</div>
      <ul>
        <li>Stai fermo nel cerchio, <b>di spalle</b> agli altri. Davanti hai uno specchio: lì vedi <b>chi si è girato</b> (fronte visibile) e chi no (schiena).</li>
        <li>Ogni round ha un tempo: parte da <b>30 secondi</b> e scende round dopo round fino a <b>2 secondi</b>. Entro la fine tutti devono <b>girarsi e sparare</b>.</li>
        <li><b>Chi non fa nessuna azione viene eliminato.</b> Non c'è limite al numero di giri, ma il minimo è uno e <b>ogni giro ti dà un solo colpo</b>.</li>
        <li>Puoi colpire solo chi è girato verso di te (chi può vederti o spararti). Le schiene sono specchi infrangibili: il colpo rimbalza.</li>
        <li><b>Spari oppure ti ripari</b> (ti abbassi, sparisci, rientri nel guscio...): mai le due cose insieme. Al riparo nessuno può colpirti.</li>
        <li>Chi spara e non si ripara in tempo è un bersaglio: aspetta che gli altri abbiano già sparato prima di girarti. L'ultimo in piedi vince.</li>
      </ul>
      <div class="grid2">
        <div class="kv"><span><span class="kbd">SPAZIO</span> ti giri / torni allo specchio</span></div>
        <div class="kv"><span><span class="kbd">CLICK</span> spari (un colpo per giro)</span></div>
        <div class="kv"><span><span class="kbd">MAIUSC</span> o <span class="kbd">S</span> (tieni) riparo</span></div>
        <div class="kv"><span><span class="kbd">TASTO DX</span> o <span class="kbd">Z</span> zoom mirino</span></div>
        <div class="kv"><span><span class="kbd">ESC</span> pausa</span></div>
        <div class="kv"><span><span class="kbd">M</span> audio on/off</span></div>
      </div>
      <p style="margin-top:8px;color:var(--dim);font-size:13px">Il mouse sposta anche la camera: avvicinalo ai bordi per guardare gli altri lati del cerchio.</p>
      <h3 style="margin:14px 0 4px;font:700 20px var(--disp);letter-spacing:.1em">LE MODALITÀ</h3><ul style="font-size:14px">${rows}</ul>
      <div class="btns"><button class="btn sec" id="helpClose">Chiudi</button></div>`;
    this.el.help.classList.add('on');
    $('helpClose').addEventListener('click', () => this.el.help.classList.remove('on'));
  }

  showPause() {
    this.el.pauseBox.innerHTML = `<h2>Pausa</h2><div class="sub">Il tempo è fermo.</div>
      <div class="btns"><button class="btn" id="pResume">Riprendi</button><button class="btn sec" id="pHelp">Regole</button><button class="btn sec" id="pMenu">Esci al menu</button></div>`;
    this.el.pause.classList.add('on');
    $('pResume').addEventListener('click', () => this.h.resume());
    $('pHelp').addEventListener('click', () => this.showHelp());
    $('pMenu').addEventListener('click', () => this.h.menu());
  }
  hidePause() { this.el.pause.classList.remove('on'); }

  // ------------------------------------------------------------------ partita
  startHud(game) {
    document.body.classList.add('playing');
    this.el.pause.classList.remove('on');
    this.el.end.classList.remove('on');
    this.el.feed.innerHTML = '';
    this._chipsKey = '';
    const m = game.mode;
    this.el.modeName.textContent = m.title;
    this.el.modeAnimal.textContent = m.animal;
    const keys = [
      ['SPAZIO', 'gira / torna allo specchio'], ['CLICK', 'spara'], ['MAIUSC', m.hideKey.toLowerCase()], ['Z', 'zoom'], ['ESC', 'pausa'],
    ];
    this.el.keys.innerHTML = keys.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('');
  }

  banner(title, sub = '', long = false) {
    const b = this.el.banner;
    b.classList.remove('show', 'long');
    void b.offsetWidth;
    this.el.bannerT.textContent = title;
    this.el.bannerS.textContent = sub;
    if (long) b.classList.add('long');
    b.classList.add('show');
  }

  feed(html, cls = '') {
    const d = document.createElement('div');
    d.className = `feed panel ${cls}`;
    d.innerHTML = html;
    this.el.feed.appendChild(d);
    while (this.el.feed.children.length > 5) this.el.feed.firstChild.remove();
    setTimeout(() => { d.style.transition = 'opacity .5s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 520); }, 5200);
  }

  toast(text, ms = 1900) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('on'), ms);
  }

  dot(f) { return `<span class="dot" style="background:${hexCss(f.color)}"></span>`; }

  showEnd(game, result) {
    const h = game.human;
    const m = game.mode;
    let title, cls, sub;
    if (result.draw) { title = 'Pareggio'; cls = ''; sub = 'Nessun sopravvissuto: il cerchio si è svuotato.'; }
    else if (result.humanWon) { title = 'Vittoria!'; cls = 'win'; sub = `Sei l'ultimo in piedi dopo ${result.rounds} round.`; }
    else if (h && !h.alive) {
      title = 'Eliminato'; cls = 'lose';
      sub = h.deathCause === 'inattivo' ? 'Non hai fatto nessuna azione prima dello scadere del tempo.' : `Colpito da ${h.killedBy ? h.killedBy.name : 'qualcuno'}.`;
    } else { title = `Vince ${result.winner ? result.winner.name : '—'}`; cls = ''; sub = `Dopo ${result.rounds} round.`; }
    const st = game.stats;
    const w = result.winner;
    this.el.endBox.innerHTML = `<h2 class="${cls}">${title}</h2><div class="sub">${sub}</div>
      <div class="grid2">
        <div class="kv"><span>Modalità</span><b>${m.title} · ${m.animal}</b></div>
        <div class="kv"><span>Round giocati</span><b>${result.rounds}</b></div>
        <div class="kv"><span>Colpi sparati</span><b>${st.shots}</b></div>
        <div class="kv"><span>Eliminazioni</span><b>${st.kills}</b></div>
        ${w ? `<div class="kv"><span>Ultimo in piedi</span><b>${this.dot(w)}${w.name}</b></div>` : ''}
      </div>
      <div class="btns"><button class="btn" id="eAgain">Rigioca</button><button class="btn sec" id="eMenu">Menu</button></div>`;
    this.el.end.classList.add('on');
    $('eAgain').addEventListener('click', () => this.h.again());
    $('eMenu').addEventListener('click', () => this.h.menu());
  }

  // ------------------------------------------------------------------ aggiornamento per frame
  update(game, rig, dt) {
    const e = this.el;
    const m = game.mode;
    const h = game.human;
    const inRound = game.phase === 'round';

    // orologio
    if (inRound || game.phase === 'between') {
      const left = Math.max(0, game.timeLeft);
      const txt = fmtTime(left);
      if (txt !== this._last.clock) { e.clock.textContent = txt; this._last.clock = txt; }
      e.clock.classList.toggle('low', inRound && left <= 5);
      e.bar.style.transform = `scaleX(${clamp(left / game.roundT)})`;
      e.round.textContent = `Round ${game.round} · ${game.roundT} s`;
    } else {
      e.clock.textContent = game.phase === 'countdown' ? '—' : e.clock.textContent;
    }

    // chip dei vivi (non nella modalità Specchi: lì non si sa chi è vivo)
    const key = game.fighters.map((f) => (f.alive ? 1 : 0)).join('') + m.id;
    if (key !== this._chipsKey) {
      this._chipsKey = key;
      if (m.showAlive) {
        e.chips.innerHTML = game.fighters.map((f) => `<div class="chip ${f.alive ? '' : 'dead'} ${f.isHuman ? 'me' : ''}" title="${f.name}" style="background:${hexCss(f.color)}">${f.isHuman ? '★' : f.index}</div>`).join('');
        e.alive.textContent = `${game.alive.length} in vita`;
      } else {
        e.chips.innerHTML = game.fighters.map((f) => `<div class="chip unk ${f.isHuman ? 'me' : ''}">?</div>`).join('');
        e.alive.textContent = 'Non sai chi è ancora vivo…';
      }
    }

    // frase guida + quota per il giocatore
    if (h && game.phase !== 'idle') this.coach(game, h);
    else if (!h) { e.coach.textContent = 'Anteprima'; e.quota.textContent = ''; }

    // mirino
    const cr = e.cross;
    const inp = game.input;
    const showCross = h && h.alive && inRound && h.turn > 0.5 && h.hide < 0.4;
    cr.style.opacity = showCross ? 1 : 0;
    if (showCross) {
      cr.style.transform = `translate(${inp.px}px,${inp.py}px)`;
      cr.classList.toggle('spent', !h.canShoot);
      this._hoverT = (this._hoverT || 0) + dt;
      if (this._hoverT > 0.05) {
        this._hoverT = 0;
        const p = game.pickTarget(inp.mx, inp.my);
        cr.classList.toggle('hot', !!p.victim && h.canShoot);
      }
    }

    // sovrapposizioni
    const f = rig.fx;
    const set = (el, k, v, fn) => { if (this._last[k] !== v) { this._last[k] = v; fn(el, v); } };
    const q = (v) => Math.round(v * 100) / 100;
    set(e.shell, 'shell', q(f.shell), (el, v) => { el.style.opacity = v; });
    set(e.black, 'black', q(f.black), (el, v) => { el.style.opacity = v; });
    set(e.sand, 'sand', q(f.sand), (el, v) => { el.style.opacity = v; el.style.backdropFilter = `blur(${v * 7}px) saturate(${1 - v * 0.3})`; });
    set(e.cloak, 'cloak', q(f.cloak), (el, v) => { el.style.opacity = v; });
    set(e.vignette, 'vig', q(f.vignette), (el, v) => { el.style.opacity = v; });
    set(e.hurt, 'hurt', q(f.hurt), (el, v) => { el.style.opacity = v; });
    set(e.wings, 'wings', q(f.wings), (el, v) => {
      el.style.opacity = v > 0.01 ? 1 : 0;
      const k = 1 - Math.min(1, v * 0.96);
      el.children[0].style.transform = `translateX(${-100 * k}%)`;
      el.children[1].style.transform = `translateX(${100 * k}%)`;
    });
  }

  coach(game, h) {
    const e = this.el, m = game.mode;
    let txt = '', cls = '';
    if (!h.alive) { txt = game.phase === 'over' ? 'Fine della partita' : 'Sei fuori — guarda come va a finire'; cls = 'warn'; }
    else if (game.phase === 'countdown') txt = 'Preparati…';
    else if (game.phase === 'between') txt = 'Fine round';
    else if (game.phase === 'round') {
      if (h.hide > 0.45) { txt = `${m.hideState}: non puoi sparare`; cls = 'hid'; }
      else if (h.turning) txt = h.turnGoal ? 'Ti stai girando…' : 'Torni allo specchio…';
      else if (h.turn >= 0.96) {
        if (h.canShoot) { txt = 'Esposto! clicca su chi è girato'; cls = 'hot'; } else { txt = 'Colpo sparato — ripàrati o torna allo specchio'; cls = 'warn'; }
      } else txt = h.firedRound > 0 ? 'Guarda lo specchio' : 'Guarda chi si gira · SPAZIO per girarti';
    }
    if (txt !== this._last.coach) { this._last.coach = txt; e.coach.textContent = txt; }
    if (cls !== this._last.coachCls) { this._last.coachCls = cls; e.coach.className = `panel ${cls}`; }

    let q = '';
    let qc = '';
    if (h.alive && game.phase === 'round') {
      if (h.firedRound === 0) {
        const urgent = game.timeLeft < Math.max(3, game.roundT * 0.3);
        q = `<b>Devi ancora girarti e sparare</b> — chi non agisce entro lo scadere è eliminato`;
        qc = urgent ? 'bad' : '';
      } else { q = `<b>✔ Quota soddisfatta</b> — colpi questo round: ${h.firedRound}`; qc = 'ok'; }
    }
    if (q !== this._last.quota) { this._last.quota = q; e.quota.innerHTML = q; e.quota.className = qc; }
  }

  flash(a = 0.5) {
    const el = this.el.flash;
    el.style.transition = 'none';
    el.style.opacity = a;
    requestAnimationFrame(() => { el.style.transition = 'opacity .18s'; el.style.opacity = 0; });
  }
}
