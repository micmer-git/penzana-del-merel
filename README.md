# La Penzana del Merel — Sito Web Ufficiale

Sito web bilingual (IT/EN) per **La Penzana del Merel**, pizzeria di famiglia ad Orezzo (BG), Valle Seriana.

- **Live:** https://micmer-git.github.io/penzana-del-merel/
- **Repo:** https://github.com/micmer-git/penzana-del-merel
- **Stack:** Astro 4 · Static · GitHub Pages

---

## Struttura

```
src/
  data/
    menu.js        # Dati menù (prezzi, categorie) — EDITARE QUI
    site.js        # Config sito (WhatsApp, contatti) — EDITARE QUI
  layouts/
    BaseLayout.astro   # Template HTML base (SEO, meta, font)
  components/
    Header.astro       # Navigazione + toggle lingua
    Footer.astro       # Footer con link
  pages/             # Pagine italiane (radice)
    index.astro        # Home IT
    storia.astro       # Storia IT
    famiglia.astro     # Famiglia IT
    territorio.astro   # Territorio IT
    menu.astro         # Menù + Ordine QR (IT)
    galleria.astro     # Galleria IT
    contatti.astro     # Contatti IT
    qr-sheet.astro     # Foglio QR stampabile
    en/              # Pagine inglesi
      index.astro, history.astro, family.astro,
      area.astro, menu.astro, gallery.astro, contact.astro
  styles/
    global.css         # Design system completo
scripts/
  generate-qr.mjs     # Generatore QR (esegue automaticamente prima del build)
public/
  qr/               # 20 QR code SVG (table-01.svg … table-20.svg)
  favicon.svg
  robots.txt
  sitemap.xml
.github/workflows/
  deploy.yml          # GitHub Actions → GitHub Pages
```

---

## Configurazione obbligatoria

### 1. Numero WhatsApp per gli ordini dal tavolo

Aprire **due** file e sostituire `TODO_INSERT_WHATSAPP_NUMBER`:

```
src/data/site.js        → WHATSAPP_NUMBER = '39XXXXXXXXXX'
src/pages/menu.astro    → const WHATSAPP_NUMBER = '39XXXXXXXXXX'
src/pages/en/menu.astro → const WHATSAPP_NUMBER = '39XXXXXXXXXX'
```

Formato: `39` + numero senza spazi né `+`. Es. `393351234567`.

### 2. Orari di apertura

Aprire `src/pages/contatti.astro` e `src/pages/en/contact.astro`, cercare `TODO` e inserire gli orari.

### 3. Foto galleria

Mettere le foto JPG/WebP in `public/gallery/` e aggiornare `src/pages/galleria.astro` e `src/pages/en/gallery.astro`.

---

## Sviluppo locale

```bash
npm install
npm run dev       # Server locale: http://localhost:4321/penzana-del-merel/
```

## Build e deploy

Il deploy avviene automaticamente tramite GitHub Actions ad ogni push su `main`.

```bash
git add -A && git commit -m "update" && git push
```

Il workflow `.github/workflows/deploy.yml` esegue:
1. `node scripts/generate-qr.mjs` (prebuild — genera QR codes)
2. `astro build` → genera `/dist`
3. Upload + deploy su GitHub Pages

---

## QR code per i tavoli

- **20 QR code** generati in `public/qr/` (table-01.svg … table-20.svg)
- Ogni QR apre: `https://micmer-git.github.io/penzana-del-merel/menu/?table=table-XX`
- **Foglio stampabile:** https://micmer-git.github.io/penzana-del-merel/qr-sheet/
  - Aprire nel browser e premere Ctrl+P / Cmd+P per stampare

### Rigenerare i QR

```bash
node scripts/generate-qr.mjs
```

---

## TODO aperti

- [ ] **WhatsApp number** — impostare in `src/data/site.js` e nelle due pagine menu
- [ ] **Orari di apertura** — inserire in contatti IT + EN
- [ ] **Foto galleria** — aggiungere foto reali in `public/gallery/`
- [ ] **Email** — aggiungere se disponibile in `src/data/site.js`
- [ ] **Instagram** — aggiungere se disponibile in `src/data/site.js`
- [ ] **Prenotazioni** — confermare metodo (telefono/online) in contatti
- [ ] **Descrizioni pizza** — completare i toppings marcati TODO in `src/data/menu.js`
- [ ] **Foto OG** — creare immagine 1200x630 in `public/og/default.jpg`
- [ ] **Trasporti pubblici** — verificare linee SAB da Bergamo
- [ ] **Parcheggio** — aggiungere indicazioni parcheggio locale

---

## Fonti

Vedi `sources.md`.

---

## Mani in pasta — il gioco (`/mani-in-pasta/`, `/en/mani-in-pasta/`)

Una pizza fatta con le mani davanti al forno: col telefono in un visore di cartone
(due occhi, la testa dai sensori del telefono, le mani dalla fotocamera con MediaPipe)
oppure sullo schermo, col dito o col mouse.

```
src/components/ManiInPasta.astro   # la pagina (IT/EN) e il palco a tutto schermo
src/gioco/
  logica.js          # le regole e i voti, senza grafica     -> test/logica.test.mjs
  fisica.js          # i pezzi che cadono, rotolano, si impilano -> test/fisica.test.mjs
  mani-geometria.js  # dalla fotocamera alla mano 3D         -> test/mani-geometria.test.mjs
  mani-ossa.js       # dalle 21 giunture alla mano con pelle -> test/mani-ossa.test.mjs
  mani.js            # MediaPipe, mouse, mano finta per le prove; le maniche
  testa.js           # la testa: anticipo, lisciatura, collo -> test/testa.test.mjs
  visore.js          # due occhi, lenti, bagliore, tono filmico, la scala della qualità
  materiali.js       # il magazzino: superfici, oggetti, luce d'ambiente, mani
  scena.js fuoco.js  # forno, banco, attrezzi; fiamme, brace, scintille e la loro luce
  pizza.js           # la pizza: l'impasto che si stende, il pomodoro che cola, la cotta
  ingredienti.js     # i tredici condimenti: forme, varianti, cottura
  trame-ingredienti.js # le loro tele (colore, rilievo, ruvido)
  trame.js           # le tele disegnate a macchina: impasto, pomodoro, farina, brace
  partita.js         # le comande in coda, il banco, la pala, i due posti del forno, il servizio
  comande.js         # i foglietti delle comande appesi alla barra, a sinistra della lavagna
  passe.js           # il cartone dove finisce la pizza sfornata: si chiude, parte, ne arriva un altro
  effetti.js         # farina, vapore, fumo, faville: un solo disegno per tutte le particelle
  avvio.js pagina.js # il ciclo di gioco; i permessi e i tasti della pagina
scripts/
  materiali-mani.mjs # scarica e prepara superfici, oggetti, luce e mani
  pizza-cotta.py     # dalla pizza scansionata alle mappe della cottura
public/mani-in-pasta/
  modelli/hand_landmarker.task   # il modello delle mani (versionato)
  wasm/                          # copiato da node_modules a ogni build, non versionato
  materiali/ oggetti/ luce/ mani/ pizza/   # le fotografie e le scansioni (versionate)
  forno.jpg                      # la copertina, fotografata dal gioco
```

- `npm test` — le regole (stesa, pomodoro, condimenti, cottura sui due lati, la pala che fa
  perno nella bocca, i due posti del forno, la pizza in bilico sul piatto), la fisica dei pezzi
  e i conti delle mani (le pose a lunghezze fisse, la presa sui manici).
- `npm run build && node scripts/prova-mani-in-pasta.mjs --foto <cartella>` — gioca un servizio
  in un Chrome senza finestra (due pizze in forno insieme, una girata e sfornata nel cartone) e
  fotografa ogni passo e il visore (`--vicino` aggiunge le stesse scene da vicino, per giudicare
  la resa). Controlla anche che **niente passi attraverso niente**: i pezzi non scendono sotto
  il banco né dentro l'impasto, la mano si ferma sopra la pizza, gli oggetti sul banco non si
  toccano (le impronte dichiarate in `scena.js` sono confrontate con gli ingombri veri), e a
  ogni passo si misura di quanto il piatto della pala entra in una pizza, nel banco, nella
  soglia o nei piedritti della bocca (deve restare 0).
  `--fotocamera mani.y4m` prova anche il riconoscimento vero su un video;
  `--caso 9000 [--seme 3]` aggiunge novemila passi di mani che fanno di tutto a caso col forno
  acceso (prendono e lasciano la pala, infornano, riprendono, sfornano, suonano, spariscono) e
  a ogni passo controlla che non ci siano stati impossibili né compenetrazioni;
  `--copertina public/mani-in-pasta/forno.jpg` rifà la copertina.
- **Undici pizze, tutte del menù** (`RICETTE` e `SERVIZIO` in `logica.js`, coi nomi presi da
  `src/data/menu.js`). Il pomodoro è un liquido vero (si versa, cola, si ferma contro il
  cornicione, si allarga col dorso del mestolo), i condimenti cadono e si accavallano.
- **Un servizio, non una pizza alla volta.** Le comande arrivano nel tempo (fino a tre aperte;
  il campanello chiama subito la prossima) e stanno appese a sinistra della lavagna, ognuna col
  suo passo e la sua cottura. Sul banco si lavora una pizza; nel forno ce ne stanno due, a
  destra e a sinistra, col fuoco in fondo: la metà che lo guarda cuoce il 30% più in fretta
  (`SBILANCIO`), e la pizza si gira riprendendola e rimettendola giù. Tirata fuori dalla bocca
  va nel cartone del passe. I tempi sono in `COTTURA` (cotta a 45 s, giusta fino a 80, bruciata
  a 125).
- **La pala è una leva.** Dentro il forno il manico fa perno nella bocca (`posaPala`): la mano a
  sinistra manda il piatto a destra; la punta si ferma davanti alla brace e a un dito dal muro
  della volta. La pizza col piatto sotto è un disco rigido in bilico fra il piano e il piatto,
  da qualunque parte arrivi, e passato il bordo sotto il suo mezzo si corica (`adagiaSul`): la
  faccia del piatto non la supera mai, e un test lo conta di punta, di sbieco e di fianco. Al
  primo contatto si decide se il piatto le va sotto (vuoto, basso, di punta) o la scavalca (con
  una pizza sopra, col bordo alto verso il manico, o arrivando dal muro), e resta deciso finché
  non l'ha passata.
- **Le mani si disegnano in pose pulite**, non giuntura per giuntura dal sensore (`mani-ossa.js`):
  falangi a lunghezza fissa, poche misure robuste (dove sta il palmo, come è girato, quanto è
  chiusa) che miscelano mano aperta, piatta, pizzico e pugno. Con un attrezzo in mano la partita
  scrive `mano.presa` e la mano si stringe sul manico, dove sta il manico.
- **I condimenti sono modellati dal codice**, non scansionati (`ingredienti.js`: quindici tipi, tre o
  quattro varianti l'uno, 150-350 triangoli, con la forma e il colore che cambiano cuocendo): di
  mozzarella strappata, fette di salame o foglie di basilico scansionate con licenza libera non
  ce n'erano. È il punto dove la resa è più lontana dal vero; i più deboli sono tonno e carciofi.
- **Niente è disegnato a mano dove poteva essere fotografato.** Muri, cotto, marmo, legno e
  stoffa sono materiali fotografati (colore, rilievo, ruvido); pentola, ciotole, cucchiaio,
  tagliere, lampada, bottiglie sono oggetti scansionati; la luce d'ambiente è la fotografia a
  360° di una stanza col camino; la pizza cotta è una pizza vera scansionata, stirata sulla
  forma che ha fatto chi gioca. Tutto con licenza libera:
  [Poly Haven](https://polyhaven.com) (CC0), [ambientCG](https://ambientcg.com) (CC0, compresa
  la pizza: `Pizza002`), la mano è la `generic-hand` di
  [WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles) (MIT). Le fonti,
  una per una, stanno in `public/mani-in-pasta/materiali/elenco.json` e `pizza/pizza.json`.
- `node scripts/materiali-mani.mjs [--solo mattoni,pentola]` riscarica e riprepara tutto (ogni
  mappa in due misure: la grande per il computer, la piccola `-p` per il telefono). Per cambiare
  una superficie basta cambiare il nome nella tabella in cima allo script.
  `python scripts/pizza-cotta.py <cartella Pizza002_2K-JPG> public/mani-in-pasta/pizza` rifà le
  mappe della pizza dalla scansione scaricata da ambientCG (servono numpy, Pillow, scipy, opencv).
- **La qualità si regola da sola**: all'avvio il gioco misura quanto regge il telefono
  (`Visore.tara`) e, se serve, scende un gradino alla volta — tela meno fitta, meno antialias,
  via le ombre del fuoco, via il bagliore, via le ombre della lampada.
  `--gpu` nella prova usa la scheda grafica al posto del disegno via processore.
- **Sul telefono serve https** (fotocamera e sensori non partono in http): si prova su
  un'anteprima di Cloudflare Pages, non con `astro dev` in rete locale.
- `?mani=camera` gioca sullo schermo ma con le mani dalla fotocamera: serve a guardare il
  riconoscimento senza visore.
