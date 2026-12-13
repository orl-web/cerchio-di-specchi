# Cerchio di Specchi

Gioco 3D (three.js, un solo `index.html` autosufficiente: basta aprirlo con doppio clic).
Un cerchio di tiratori fermi, di spalle, davanti a specchi infrangibili. Nello specchio (riflessione reale in tempo reale) vedi chi si è girato.

## Regole implementate
- Round con timer che parte da 30 s e scende fino a 2 s (oppure casuale 2–30 s). Entro la fine bisogna girarsi e sparare almeno una volta: **chi non fa nessuna azione viene eliminato**.
- Nessun limite ai giri, minimo uno, **un colpo per ogni giro**.
- Si colpisce solo chi è girato verso di te (chi può vederti o spararti); le schiene sono specchi infrangibili (il colpo rimbalza con scintille).
- **Spari oppure ti ripari**, mai insieme. Il riparo cambia per animale.

## Modalità (ognuna con il suo animale/uomo e la sua camera)
| Modalità | Riparo | Camera / visione |
|---|---|---|
| Arcade (uomo) | abbassarsi fino a terra dietro il riparo | la camera scende al suolo |
| Invisibile (uomo) | mantello: invisibile anche nello specchio | chi cade lascia solo il cappello |
| Tartarughe | la testa rientra nel guscio (anche mentre ci si gira) | fessura buia nel guscio |
| Talpe | si gira sottoterra e si esce solo per sparare | sottoterra visione zero |
| Struzzi | testa sotto la sabbia, collo che oscilla | camera sale/scende lungo il collo, vista da sotto |
| Pipistrelli / Scimmie | ali (o braccia) avvolte | appesi a testa in giù, vista dall'alto capovolta |
| Specchi | abbassarsi | specchio sulla schiena, camera ondeggiante, nessuna lista dei vivi |

## Controlli
SPAZIO gira/torna allo specchio · CLICK spara · MAIUSC o S (tieni) riparo · TASTO DX o Z zoom · ESC pausa · M audio · Invio gioca.

## Sviluppo
```
npm install
npm run dev     # index.html leggibile (debug)
npm run build   # index.html minificato
npm start       # server locale su http://localhost:5391
```
Codice in `src/` (`game.js` regole, `fighter.js` stati, `ai.js` bot, `camera.js` regia, `arena.js` specchi e ambienti, `models.js` creature, `ui.js` interfaccia).
Console del browser: `__cds.quick('turtle')` avvia subito una partita, `__cds.freeze()` ferma i bot.

## Stato
- Online: https://orl-web.github.io/cerchio-di-specchi/
- Collaudate nel browser tutte e 7 le modalità (specchio, giro, riparo, camere), la mira con clic reale, round/eliminazioni/fine partita e simulazioni dei bot (partite da 3–9 round; oltre il round 12 "morte improvvisa" con tempo sotto i 2 s).
- Build minificata provata nel browser; comandi touch provati con l emulazione mobile; audio avviato senza errori (non ascoltato).
- Pipistrello: secondo specchio reale dietro il giocatore (camera sempre capovolta, anche da girato).
- Idea non realizzata: 2 giocatori locali a schermo diviso.
