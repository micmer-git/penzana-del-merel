// Prova dal vivo di «Mani in pasta»: apre la pagina costruita in un Chrome senza
// finestra, gioca una pizza intera con due mani finte e controlla che ogni passo
// arrivi in fondo. Poi fotografa il visore a due occhi.
//
//   npm run build && node scripts/prova-mani-in-pasta.mjs [--foto cartella [--vicino]] [--url http://...] [--copertina file.jpg] [--caso 6000 [--seme 3]]
//
// --caso N  dopo la partita guidata, N passi di mani che fanno di tutto a caso col forno acceso:
//           a ogni passo si controlla che non ci siano stati impossibili né compenetrazioni.
//
// --copertina rifà la fotografia che sta in testa alla pagina (public/mani-in-pasta/forno.jpg):
// la pizza in forno, senza cartelli e senza mani.
//
// --fotocamera video.y4m  prova anche il riconoscimento vero: Chrome usa quel video al
//                         posto della fotocamera, e si controlla che le mani vengano viste.
//                         Il video si fa da una foto di mani:
//                         ffmpeg -loop 1 -i mani.jpg -t 1 -r 30 -vf scale=640:480 -pix_fmt yuv420p mani.y4m
//
// Senza --url serve da sé la cartella dist/. Esce con 1 se qualcosa non torna.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nome) => {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 ? process.argv[i + 1] : null;
};
const cartellaFoto = arg('foto');
if (cartellaFoto) mkdirSync(cartellaFoto, { recursive: true });

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));
if (!CHROME) {
  console.error('Chrome non trovato: indica il percorso nella variabile CHROME.');
  process.exit(1);
}

const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream', '.task': 'application/octet-stream' };
function servi() {
  const dist = join(radice, 'dist');
  const server = createServer(async (req, res) => {
    let via = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (via.endsWith('/')) via += 'index.html';
    const file = normalize(join(dist, via));
    if (!file.startsWith(dist)) return res.writeHead(403).end();
    try {
      const dati = await readFile(file);
      res.writeHead(200, { 'content-type': TIPI[extname(file)] || 'application/octet-stream' }).end(dati);
    } catch {
      res.writeHead(404).end('non c’è');
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

let rosse = 0;
function controlla(cosa, vero, dettaglio = '') {
  if (vero) console.log(`  ok  ${cosa}${dettaglio ? ` — ${dettaglio}` : ''}`);
  else {
    rosse++;
    console.log(`  NO  ${cosa}${dettaglio ? ` — ${dettaglio}` : ''}`);
  }
}

// --gpu usa la scheda grafica vera (più svelto, e le foto sono quelle che vede chi gioca);
// senza, il disegno lo fa il processore: funziona ovunque, ma ogni fotogramma costa secondi
const GRAFICA = process.argv.includes('--gpu')
  ? ['--use-angle=d3d11', '--enable-gpu']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const server = arg('url') ? null : await servi();
const base = arg('url') || `http://127.0.0.1:${server.address().port}`;
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: [...GRAFICA, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'],
});

async function apri(coda, larga = 1280, alta = 720, conChi = browser, densita = 1) {
  const pagina = await conChi.newPage();
  await pagina.setViewport({ width: larga, height: alta, deviceScaleFactor: densita });
  const errori = [];
  pagina.on('pageerror', (e) => errori.push(String(e)));
  pagina.on('console', (m) => {
    if (m.type() === 'error') errori.push(m.text());
  });
  pagina.on('requestfailed', (r) => errori.push(`non caricato: ${r.url()}`));
  pagina.on('response', (r) => {
    if (r.status() >= 400) errori.push(`${r.status()} ${r.url()}`);
  });
  await pagina.goto(`${base}/mani-in-pasta/${coda}`, { waitUntil: 'load' });
  // contro un indirizzo pubblicato da poco la prima apertura scarica tutto a freddo: le si dà più tempo
  await pagina.waitForFunction('window.__manipasta && window.__manipasta.partita', { timeout: arg('url') ? 180000 : 60000 });
  await pagina.evaluate(() => { window.__manipasta.disegna = false; });
  return { pagina, errori };
}
// senza scheda grafica ogni fotogramma disegnato costa: si disegna solo per le foto
// `vista`: da dove e verso dove guarda la fotografia da vicino ({ da, a, campo }); senza, punta la pizza sul banco
const foto = async (pagina, nome, vista = null) => {
  if (!cartellaFoto) return;
  await pagina.evaluate(async () => {
    const g = window.__manipasta;
    await g.magazzino.tutto(); // le fotografie e gli oggetti devono essere arrivati
    g.disegna = true;
    g.passo(0);
    g.passo(0); // il secondo giro ha le mappe già sulla scheda grafica
    g.disegna = false;
  });
  await pagina.screenshot({ path: join(cartellaFoto, `${nome}.png`) });
  if (!process.argv.includes('--vicino')) return;
  // la stessa scena da vicino, puntata sulla pizza: per giudicare la resa, non per la prova
  await pagina.evaluate((vista) => {
    const g = window.__manipasta;
    const vera = g.visore.mono;
    const v = (g._vicino = g._vicino || new vera.constructor(40, vera.aspect, 0.02, 30));
    if (vista) {
      v.fov = vista.campo || 40;
      v.updateProjectionMatrix();
      v.position.set(...vista.da);
      v.lookAt(...vista.a);
    } else {
      const p = g.partita.pizza ? g.partita.pizza.gruppo.position : { x: 0, y: 1.08, z: -0.42 };
      v.fov = 40;
      v.updateProjectionMatrix();
      v.position.set(p.x + 0.07, p.y + 0.22, p.z + 0.27);
      v.lookAt(p.x, p.y + 0.01, p.z);
    }
    v.updateMatrixWorld(true);
    g.visore.mono = v;
    g.disegna = true;
    g.passo(0);
    g.passo(0);
    g.disegna = false;
    g.visore.mono = vera;
  }, vista);
  await pagina.addStyleTag({ content: '.mip-cartello,.mip-esci,.mip-stato{visibility:hidden}' });
  await pagina.screenshot({ path: join(cartellaFoto, `${nome}-vicino.jpg`), type: 'jpeg', quality: 88 });
  await pagina.addStyleTag({ content: '.mip-cartello,.mip-esci,.mip-stato{visibility:visible}' });
};

try {
  // ------------------------------------------------------------ una pizza intera, sullo schermo
  console.log('Una Margherita, dall’impasto al campanello');
  const { pagina, errori } = await apri('?prova');

  // gli attrezzi della prova, dentro la pagina
  await pagina.evaluate(() => {
    const g = window.__manipasta;
    const P = (window.__prova = { g, dt: 1 / 30, scarto: {} });
    P.guarda = null; // se c'è, gira dopo ogni passo: è così che si misura chi passa attraverso chi
    P.passi = (n) => {
      for (let i = 0; i < n; i++) {
        g.passo(P.dt);
        if (P.guarda) P.guarda();
      }
    };
    // quanto dista il pizzico dal palmo nella mano finta, aperta e chiusa
    for (const chiusa of [0, 1]) {
      for (const i of [0, 1]) {
        g.mani.finta(i, { palmo: [0.2 * (i ? 1 : -1), 1.4, -0.3], chiusa });
      }
      P.passi(8);
      P.scarto[chiusa] = [0, 1].map((i) => g.mani.mani[i].pizzico.clone().sub(g.mani.mani[i].palmo).toArray());
    }
    /** Mette il pizzico della mano i nel punto p. */
    P.pizzico = (i, p, chiusa) => {
      const s = P.scarto[chiusa][i];
      g.mani.finta(i, { palmo: [p[0] - s[0], p[1] - s[1], p[2] - s[2]], chiusa });
    };
    /** Porta il pizzico da dove sta a p in `secondi`, e torna quando è arrivato. */
    P.vai = (i, p, chiusa, secondi) => {
      const da = g.mani.mani[i].pizzico.toArray();
      const n = Math.max(1, Math.round(secondi / P.dt));
      for (let k = 1; k <= n; k++) {
        const f = k / n;
        P.pizzico(i, [da[0] + (p[0] - da[0]) * f, da[1] + (p[1] - da[1]) * f, da[2] + (p[2] - da[2]) * f], chiusa);
        g.passo(P.dt);
        if (P.guarda) P.guarda();
      }
    };
    P.fermo = (i, chiusa, secondi) => P.vai(i, g.mani.mani[i].pizzico.toArray(), chiusa, secondi);
    /** Porta il lavoro sul banco fino a «inforna»: il sugo steso e i pezzi lasciati cadere al loro posto. */
    P.sbriga = (l) => {
      const p = g.partita;
      const imp = l.pizza.impasto;
      for (let i = 0; i < imp.raggi.length; i++) imp.raggi[i] = 0.165;
      g.mani.finta(1, { palmo: [-0.3, 1.4, -0.25], chiusa: 0 }); // con la sinistra: la destra può star tenendo la pala
      for (let i = 0; i < 6 && p.fase === 'stendi'; i++) g.passo(1 / 30);
      if (p.fase === 'sugo') {
        for (let k = 0; k < 60; k++) l.pizza.versaSugo(0.125 * Math.sqrt(k / 60) * Math.cos(k * 2.39996), 0.125 * Math.sqrt(k / 60) * Math.sin(k * 2.39996), 1.5);
        p._copertura = 1;
        p._fase(l, 'condisci');
      }
      const c0 = l.pizza.gruppo.position;
      let n = 0;
      for (const c of l.ricetta.condimenti) {
        for (const b of p.mondo.corpi.filter((k) => k.dati && k.dati.tipo === c.tipo).slice(0, c.pezzi)) {
          const a = n * 2.39996, rr = 0.025 + 0.1 * Math.sqrt(((n * 7) % 19) / 19);
          b.p[0] = c0.x + rr * Math.cos(a); b.p[2] = c0.z + rr * Math.sin(a); b.p[1] = 1.08 + 0.06 + 0.004 * n;
          b.v[0] = b.v[1] = b.v[2] = 0; b.fermo = false; b.tFermo = 0;
          n++;
        }
      }
      for (let i = 0; i < 240 && p.fase === 'condisci'; i++) g.passo(1 / 60);
      g.mani.finta(1, null);
    };
    P.via = (i) => {
      g.mani.finta(i, null);
      P.passi(15);
    };
  });
  const fase = () => pagina.evaluate(() => window.__manipasta.partita.fase);
  controlla('la partita parte dalla stesa', (await fase()) === 'stendi');
  await foto(pagina, '1-pallina');

  // 1 · stendi: due mani che girano attorno all'impasto
  const stesa = await pagina.evaluate(() => {
    const { g } = window.__prova;
    let t = 0;
    while (g.partita.fase === 'stendi' && t < 60) {
      const r = 0.07 + 0.04 * Math.min(1, t / 8);
      for (const i of [0, 1]) {
        const a = t * 3.2 + i * Math.PI;
        g.mani.finta(i, { palmo: [Math.cos(a) * r, 1.08 + 0.04, -0.42 + Math.sin(a) * r], chiusa: 0 });
      }
      g.passo(1 / 30);
      t += 1 / 30;
    }
    return { t, fase: g.partita.fase };
  });
  controlla('l’impasto si stende', stesa.fase === 'sugo', `${stesa.t.toFixed(1)} s`);
  await foto(pagina, '2-stesa');

  // 2 · pomodoro: prende il mestolo, lo porta alto (non deve colare), versa al centro, allarga a spirale
  await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    P.via(1);
    const presa = g.partita._presaMestolo().toArray();
    P.pizzico(0, presa, 0);
    P.passi(4);
    P.pizzico(0, presa, 1);
    P.passi(3);
    const preso = g.partita.manoMestolo === 0;
    const m = g.stanza.mestolo.userData.presa;
    /** Dove mettere le dita perché la paletta stia in (x, y, z). */
    const paletta = (x, y, z) => [x + m.x, y + m.y, z + m.z];
    const pentola = g.stanza.pentola.position;
    P.tuffa = () => {
      P.vai(0, paletta(pentola.x, 1.08 + 0.2, pentola.z), 1, 0.6);
      P.vai(0, paletta(pentola.x, 1.08 + 0.02, pentola.z), 1, 0.3);
      P.fermo(0, 1, 0.2);
      P.vai(0, paletta(pentola.x, 1.08 + 0.2, pentola.z), 1, 0.3);
    };
    P.vai(0, paletta(pentola.x, 1.08 + 0.2, pentola.z), 1, 0.4);
    P.vai(0, paletta(0, 1.08 + 0.16, -0.42), 1, 0.7);
    P.fermo(0, 1, 0.3);
    P.paletta = paletta;
    P.memo = { preso, presaMano: g.mani.mani[0].presa && g.mani.mani[0].presa.tipo };
  });
  // la mano sul mestolo: stretta sul manico, non ricostruita dal sensore
  await foto(pagina, '3a-mano-sul-mestolo', { da: [0.3, 1.5, -0.05], a: [0.08, 1.27, -0.36], campo: 40 });
  const sugo = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    const { preso, presaMano } = P.memo;
    const paletta = P.paletta;
    const altoNonCola = g.partita.pizza.sugo.versato === 0 && g.partita.mestoloMl > 89;
    P.vai(0, paletta(0, 1.08, -0.42), 1, 0.3);
    P.fermo(0, 1, 1.7); // un mestolo si vuota in un secondo e mezzo
    const versato = g.partita.pizza.sugo.versato;
    const mucchio = Math.max(...g.partita.pizza.sugo.mm);
    let t = 0, tuffi = 0;
    while (g.partita.fase === 'sugo' && g.partita.manoMestolo === 0 && t < 40) {
      if (g.partita.mestoloMl <= 0.5 && t > 14 && tuffi < 2 && g.partita._copertura < 0.9) {
        // vuoto e il disco non è coperto: un altro mezzo mestolo
        tuffi++;
        P.tuffa();
        P.vai(0, paletta(0, 1.08 + 0.16, -0.42), 1, 0.6);
        P.vai(0, paletta(0, 1.08, -0.42), 1, 0.3);
        P.fermo(0, 1, 0.8);
      }
      const giro = t % 9;
      const a = t * 4.2, r = 0.012 + 0.108 * Math.min(1, giro / 7);
      P.pizzico(0, paletta(Math.cos(a) * r, 1.08, -0.42 + Math.sin(a) * r), 1);
      g.passo(P.dt);
      t += P.dt;
    }
    P.passi(30);
    return { preso, presaMano, altoNonCola, versato, mucchio, t, tuffi, fase: g.partita.fase, copertura: g.partita._copertura, misura: g.partita.pizza && window.__prova.misura?.() };
  });
  controlla('il mestolo si prende pizzicando', sugo.preso);
  controlla('e la mano si disegna stretta sul suo manico', sugo.presaMano === 'manico', String(sugo.presaMano));
  controlla('portato alto non cola', sugo.altoNonCola);
  controlla('abbassato al centro versa un mestolo', sugo.versato > 80 && sugo.versato <= 91, `${sugo.versato.toFixed(0)} ml, mucchio alto ${sugo.mucchio.toFixed(1)} mm`);
  controlla('allargato a spirale copre il disco', sugo.fase === 'condisci', `${sugo.t.toFixed(1)} s, copertura ${(sugo.copertura * 100).toFixed(0)}%, tuffi in più ${sugo.tuffi}`);
  await foto(pagina, '3-pomodoro');

  // 3 · condisci: ogni pezzo si pizzica dal mucchio, si porta sopra la pizza e si lascia cadere
  const condita = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    const ciotola = g.stanza.ciotole[0].position;
    const nellaCiotola = () => g.partita.mondo.corpi.filter((c) => Math.hypot(c.p[0] - ciotola.x, c.p[2] - ciotola.z) < 0.08).length;
    const prima = nellaCiotola();
    let presi = 0;
    for (let k = 0; k < 6 && g.partita.fase === 'condisci'; k++) {
      P.vai(0, [ciotola.x, 1.08 + 0.2, ciotola.z], 0, 0.35);
      P.vai(0, [ciotola.x, 1.08 + 0.045, ciotola.z], 0, 0.3);
      P.fermo(0, 1, 0.15);
      if (g.partita.inMano[0]) presi++;
      P.vai(0, [ciotola.x, 1.08 + 0.2, ciotola.z], 1, 0.3);
      const a = (k / 6) * Math.PI * 2 + 0.4;
      P.vai(0, [Math.cos(a) * 0.085, 1.08 + 0.09, -0.42 + Math.sin(a) * 0.085], 1, 0.6);
      P.fermo(0, 1, 0.15);
      P.fermo(0, 0, 0.7); // cade e si ferma
    }
    P.fermo(0, 0, 0.6);
    // i pezzi: nessuno dentro il banco o dentro l'impasto, nessuno dentro un altro
    const corpi = g.partita.mondo.corpi;
    let sotto = 0, dentro = 0;
    for (const c of corpi) {
      if (c.p[1] - c.ext < g.partita._suolo(c.p[0], c.p[2]) - 0.002) sotto++;
      for (const a of corpi) {
        if (a.id <= c.id || Math.abs(a.p[1] - c.p[1]) > (a.ext + c.ext) * 0.6) continue;
        if (Math.hypot(a.p[0] - c.p[0], a.p[2] - c.p[2]) < (a.r + c.r) * 0.6) dentro++;
      }
    }
    return {
      presi, prima, rimasti: nellaCiotola(), sulla: g.partita.conti.mozzarella || 0, fase: g.partita.fase, sotto, dentro,
      fermi: corpi.every((c) => c.fermo), alte: corpi.filter((c) => c.dati.sulla).map((c) => +(c.p[1] - 1.08).toFixed(4)),
    };
  });
  controlla('i pezzi si prendono dal mucchio', condita.presi === 6, `${condita.presi}/6, nella ciotola ${condita.prima} → ${condita.rimasti}`);
  controlla('cadono e si fermano sulla pizza', condita.sulla === 6 && condita.fase === 'inforna', `${condita.sulla}/6, fase ${condita.fase}`);
  controlla('nessun pezzo passa dentro il banco, l’impasto o un altro pezzo', condita.sotto === 0 && condita.dentro === 0 && condita.fermi, `sotto ${condita.sotto}, uno nell’altro ${condita.dentro}, altezze ${condita.alte.join(' ')}`);
  await foto(pagina, '4-condita');

  // un pezzo lanciato fuori non conta, e resta sul banco (o cade per terra) invece di sparire
  const lancio = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    const ciotola = g.stanza.ciotole[0].position;
    const quanti = g.partita.mondo.corpi.length;
    P.vai(0, [ciotola.x, 1.08 + 0.2, ciotola.z], 0, 0.35);
    P.vai(0, [ciotola.x, 1.08 + 0.045, ciotola.z], 0, 0.3);
    P.fermo(0, 1, 0.15);
    const corpo = g.partita.inMano[0]?.corpo;
    P.vai(0, [ciotola.x, 1.08 + 0.22, ciotola.z], 1, 0.3);
    P.vai(0, [0.05, 1.08 + 0.2, -0.2], 1, 0.22); // di slancio verso chi gioca
    P.fermo(0, 0, 1.6);
    return { preso: !!corpo, dove: corpo ? corpo.p.map((v) => +v.toFixed(2)) : null, sulla: g.partita.conti.mozzarella || 0, quanti, ora: g.partita.mondo.corpi.length };
  });
  controlla('un pezzo lanciato vola via e non conta', lancio.preso && lancio.sulla === 6 && lancio.ora === lancio.quanti && (lancio.dove[2] > -0.25 || lancio.dove[1] < 1), `finito in ${lancio.dove}`);

  // le mani non passano attraverso il banco e l'impasto
  const mani = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    P.vai(0, [0.02, 1.08 - 0.06, -0.4], 0, 0.4); // le dita «vere» sono sei centimetri sotto il marmo
    P.fermo(0, 0, 0.3);
    const m = g.mani.mani[0];
    let basso = 9;
    for (let k = 0; k < 21; k++) basso = Math.min(basso, m.visti[k * 3 + 1] - g.partita._suolo(m.visti[k * 3], m.visti[k * 3 + 2], true));
    P.vai(0, [0.3, 1.3, -0.3], 0, 0.4);
    return { basso, spinta: m.spinta };
  });
  controlla('la mano si ferma sulla pizza invece di passarci dentro', mani.basso > 0.004, `il punto più basso sta ${(mani.basso * 1000).toFixed(0)} mm sopra`);

  // 4 · inforna: il piatto va sotto la pizza, e niente passa attraverso niente
  await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const pala = g.stanza.pala;
    const v = pala.position.clone();
    /** Di quanto il piatto della pala è dentro la pizza del lavoro `l` (metri; 0 = non la tocca). */
    P.buca = (l) => {
      const gr = l.pizza.gruppo, imp = l.pizza.impasto;
      pala.updateMatrixWorld(true);
      gr.updateMatrixWorld(true);
      const inv = pala.matrixWorld.clone().invert();
      const r = imp.raggi.reduce((a, b) => a + b, 0) / imp.raggi.length;
      let peggio = 0;
      // fino a 2,5 cm dall'orlo: più in là c'è il cornicione tondo, e la punta smussata gli fa da cuneo
      for (let a = 0; a < 24; a++) for (const k of [0, 0.3, 0.6, 0.85]) {
        // un punto del fondo della pizza, visto dal piatto (che va da −4 a +6 mm, largo 35 cm)
        v.set(Math.cos(a * 0.2618) * r * k, 0, Math.sin(a * 0.2618) * r * k).applyMatrix4(gr.matrixWorld).applyMatrix4(inv);
        if (Math.abs(v.x) < 0.17 && v.z > -0.24 && v.z < 0.18) peggio = Math.max(peggio, Math.min(0.006 - v.y, v.y + 0.012 + 0.004));
      }
      return peggio;
    };
    /** Di quanto il piatto è dentro il banco o la soglia del forno. */
    P.affonda = () => {
      pala.updateMatrixWorld(true);
      let peggio = -1;
      for (const [x, z] of [[-0.175, -0.245], [0.175, -0.245], [-0.175, 0.185], [0.175, 0.185], [0, -0.245], [0, 0]]) {
        v.set(x, -0.004, z).applyMatrix4(pala.matrixWorld);
        const piano = v.z < -0.66 && Math.abs(v.x) < 0.42 ? 1.2 : 1.08;
        peggio = Math.max(peggio, piano - v.y);
      }
      return peggio;
    };
    /** Di quanto un angolo del piatto è dentro i piedritti della bocca (larga 54 cm, profonda da −0,80 a −0,96). */
    P.piedritti = () => {
      let peggio = 0;
      for (const [x, z] of [[-0.175, -0.245], [0.175, -0.245], [-0.175, 0.185], [0.175, 0.185]]) {
        v.set(x, 0, z).applyMatrix4(pala.matrixWorld);
        if (v.z < -0.8 && v.z > -0.96) peggio = Math.max(peggio, Math.abs(v.x) - 0.27);
      }
      return peggio;
    };
    P.peggio = { buca: 0, affonda: -1, piedritti: 0, dove: '', tappa: '' };
    P.guarda = () => {
      if (p.pala.mano < 0 && !p.pala.torna) return;
      for (const l of p.lavori) {
        if (!l.pizza || l.stato === 'servita' || l.stato === 'attesa') continue;
        const b = P.buca(l);
        if (b > P.peggio.buca) Object.assign(P.peggio, { buca: b, dove: `${P.peggio.tappa} (${l.ricetta.id}, ${l.stato})` });
      }
      // dalla parete alla mano la pala vola alta: il banco e la bocca si misurano da quando è arrivata
      if (p.pala.mano >= 0 && p.pala.presa >= 1) {
        const a = P.affonda(), b = P.piedritti();
        if (a > P.peggio.affonda) Object.assign(P.peggio, { affonda: a, doveAffonda: P.peggio.tappa });
        if (b > P.peggio.piedritti) Object.assign(P.peggio, { piedritti: b, dovePiedritti: P.peggio.tappa });
      }
    };
    /** La mano che porta il piatto sopra un posto del forno: il manico fa perno nella bocca. */
    P.manoPer = (posto, quanto = 1) => {
      const perno = -0.9;
      const lungo = Math.min(0.498, Math.hypot(posto.x, posto.z - perno)) * quanto;
      const hz = p.pala.zRif + (perno - lungo + 0.42) / 3.1;
      const giro = Math.atan2(posto.x, perno - posto.z);
      return [-Math.tan(giro) * Math.max(0.25, hz - perno), 1.32, hz];
    };
    /** La mano che tiene il piatto dritto a `z` (fuori dal forno o appena dentro la bocca). */
    P.manoA = (z) => [0, 1.32, p.pala.zRif + (z + 0.42) / 3.1];
  });
  await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const l = p.banco;
    P.peggio.tappa = 'il piatto va sotto la pizza sul banco';
    const presa = g.stanza.pala.userData.presa.toArray();
    P.pizzico(0, presa, 0);
    P.passi(4);
    P.fermo(0, 1, 0.2);
    const presaOk = p.pala.mano === 0 && p.pala.carico === l;
    // a metà dell'arrivo il piatto è per metà sotto: la pizza sta appoggiata, da una parte sul banco e dall'altra sul piatto
    P.vai(0, P.manoA(-0.42), 1, 0.3);
    const aMeta = { piega: l.pizza.gruppo.rotation.x, y: l.pizza.gruppo.position.y - 1.08, presa: p.pala.presa };
    P.memo = { l, presaOk, aMeta };
  });
  await foto(pagina, '4b-pala-sotto', { da: [0.5, 1.2, -0.2], a: [0, 1.09, -0.36], campo: 44 });
  await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const { l } = P.memo;
    P.fermo(0, 1, 0.9);
    const sullaPala = l.pizza.gruppo.position.toArray();
    const piatto = g.stanza.pala.position.toArray();
    P.peggio.tappa = 'dal banco alla bocca';
    P.vai(0, P.manoA(-0.86), 1, 1.0);
    P.peggio.tappa = 'dentro il forno, verso destra';
    P.vai(0, P.manoPer(p.postiForno[0]), 1, 1.0);
    P.fermo(0, 1, 0.3);
    const inFondo = { x: p.pala.x, z: p.pala.z, giro: p.pala.giro, mano: g.mani.mani[0].pizzico.toArray(), scarto: Math.hypot(p.pala.x - p.postiForno[0].x, p.pala.z - p.postiForno[0].z) };
    // la mano disegnata sta sul manico: le nocche a un dito dal suo asse, anche se la mano vera è altrove
    const m0 = g.mani.mani[0], pr = m0.presa;
    let dalManico = null;
    if (pr && pr.tipo === 'manico') {
      // la giuntura alla base del medio (9), distanza dall'asse del manico
      const q = [m0.visti[27] - pr.punto.x, m0.visti[28] - pr.punto.y, m0.visti[29] - pr.punto.z];
      const lungo = q[0] * pr.asse.x + q[1] * pr.asse.y + q[2] * pr.asse.z;
      dalManico = Math.hypot(q[0] - lungo * pr.asse.x, q[1] - lungo * pr.asse.y, q[2] - lungo * pr.asse.z);
    }
    Object.assign(P.memo, { sullaPala, piatto, inFondo, dalManico });
  });
  await foto(pagina, '4c-sulla-pala-in-forno', { da: [-0.12, 1.5, -0.62], a: [0.2, 1.21, -1.25], campo: 50 });
  await foto(pagina, '4d-mano-sul-manico', { da: [0.12, 1.56, -0.1], a: [-0.17, 1.3, -0.6], campo: 44 });
  const infornata = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const { l, presaOk, aMeta, sullaPala, piatto, inFondo, dalManico } = P.memo;
    P.peggio.tappa = 'la pala si ritira e lascia la pizza';
    P.vai(0, P.manoPer(p.postiForno[0], 0.55), 1, 0.7);
    P.fermo(0, 1, 0.5);
    const lasciata = { stato: l.stato, posto: l.posto, x: l.pizza.gruppo.position.x, z: l.pizza.gruppo.position.z, y: l.pizza.gruppo.position.y - 1.2 };
    P.vai(0, P.manoA(-0.5), 1, 0.9);
    // a mano aperta, vuota e fuori dal forno, la pala torna alla parete
    P.fermo(0, 0, 1.2);
    return { presaOk, aMeta, sullaPala, piatto, inFondo, dalManico, lasciata, posata: p.pala.mano < 0, banco: p.banco && p.banco.ricetta.id, fase: p.fase, peggio: { ...P.peggio } };
  });
  controlla('la pala si prende, e la pizza è sua', infornata.presaOk);
  controlla('il piatto le va sotto: a metà la pizza è appoggiata di sbieco, non attraversata', Math.abs(infornata.aMeta.piega) > 0.01 && infornata.aMeta.y > 0.003, `presa al ${(infornata.aMeta.presa * 100).toFixed(0)}%, inclinata di ${(infornata.aMeta.piega * 57.3).toFixed(1)}°, centro a ${(infornata.aMeta.y * 1000).toFixed(0)} mm`);
  controlla('la pizza sale sulla pala', Math.hypot(infornata.sullaPala[0] - infornata.piatto[0], infornata.sullaPala[2] - infornata.piatto[2]) < 0.03 && infornata.sullaPala[1] > 1.08 + 0.1, `a ${infornata.sullaPala.map((n) => n.toFixed(2))}`);
  controlla('mano a sinistra, piatto a destra: arriva sul posto di destra', infornata.inFondo.scarto < 0.04 && infornata.inFondo.mano[0] < -0.1, `piatto a (${infornata.inFondo.x.toFixed(2)}, ${infornata.inFondo.z.toFixed(2)}), mano a x ${infornata.inFondo.mano[0].toFixed(2)}`);
  controlla('la mano si disegna stretta sul manico della pala', infornata.dalManico != null && infornata.dalManico < 0.05, infornata.dalManico == null ? 'nessuna presa' : `nocche a ${(infornata.dalManico * 100).toFixed(1)} cm dall’asse`);
  controlla('tirando indietro la pizza resta sul cotto', infornata.lasciata.stato === 'forno' && infornata.lasciata.posto === 0 && Math.abs(infornata.lasciata.y) < 0.02, JSON.stringify(infornata.lasciata));
  controlla('a mano aperta la pala torna alla parete', infornata.posata);
  controlla('intanto sul banco è arrivata la comanda dopo', infornata.banco === 'prosciutto' && infornata.fase === 'stendi', `${infornata.banco}, ${infornata.fase}`);
  await foto(pagina, '5-in-forno', { da: [0, 1.5, -0.6], a: [0.1, 1.2, -1.3], campo: 50 });

  // il campanello: la comanda dopo arriva subito (fino a tre aperte), e alla quarta dice di no
  const squillo = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const aperte = () => p.lavori.filter((x) => x.stato !== 'servita').map((x) => `${x.ricetta.id}:${x.stato}`);
    const c = g.stanza.campanello.position;
    const prima = aperte();
    // un colpo dall'alto, a mano aperta: la mano vera scende dentro il campanello
    P.vai(0, [c.x, 1.08 + 0.2, c.z], 0, 0.4);
    P.vai(0, [c.x, 1.08 + 0.03, c.z], 0, 0.3);
    P.vai(0, [c.x, 1.08 + 0.2, c.z], 0, 0.3);
    const dopo = aperte();
    P.fermo(0, 0, 1.2);
    // e un pizzico sul pomello
    P.vai(0, [c.x, 1.08 + 0.09, c.z], 0, 0.3);
    P.pizzico(0, [c.x, 1.08 + 0.09, c.z], 1);
    P.passi(6);
    P.vai(0, [c.x, 1.08 + 0.25, c.z], 0, 0.3);
    const ancora = aperte();
    // si guardano le comande appese, a sinistra della lavagna
    g.testa.imbardata = 0.72;
    g.testa.beccheggio = 0.3;
    P.passi(2);
    return { prima, dopo, ancora, nota: p.nota, troppe: p.T.troppe };
  });
  controlla('un colpo sul campanello chiama subito un’altra comanda', squillo.prima.length === 2 && squillo.dopo.length === 3, `${squillo.prima.join(' ')} → ${squillo.dopo.join(' ')}`);
  controlla('con tre comande aperte il campanello dice di aspettare', squillo.ancora.length === 3 && squillo.nota === squillo.troppe, `${squillo.ancora.length} aperte, «${squillo.nota}»`);
  await foto(pagina, '5a-comande', { da: [-0.62, 1.82, -0.28], a: [-0.845, 1.9, -0.79], campo: 58 });
  await pagina.evaluate(() => {
    const { g } = window.__prova;
    g.testa.imbardata = 0;
    g.testa.beccheggio = -0.58;
  });

  // 5 · due pizze in forno: la seconda va a sinistra, senza passare sulla prima
  const due = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const l = p.banco;
    // la pala in mano, vuota, sopra il banco: la seconda pizza non è ancora pronta
    P.peggio.tappa = 'la seconda: la pala vuota aspetta sopra il banco';
    P.pizzico(0, g.stanza.pala.userData.presa.toArray(), 0);
    P.passi(4);
    P.fermo(0, 1, 0.2);
    P.vai(0, P.manoA(-0.42), 1, 0.8);
    const vuota = p.pala.mano === 0 && !p.pala.carico;
    // appena è pronta (stesa, sugo e pezzi li ha già provati la Margherita) il piatto arretra, scende e le va sotto
    P.sbriga(l);
    const pronta = l.fase;
    P.peggio.tappa = 'la seconda: dalla mano, sotto la pizza sul banco';
    // si spinge subito avanti, mentre il piatto le sta ancora andando sotto: la comanda dopo non le cade addosso
    P.fermo(0, 1, 0.2);
    P.vai(0, P.manoA(-0.95), 1, 0.4);
    const inCarico = { presa: p.pala.presa, avanti: p.pala.avanti, banco: p.banco ? p.banco.ricetta.id : null, inAttesa: p.lavori.filter((x) => x.stato === 'attesa').length };
    P.vai(0, P.manoA(-0.42), 1, 0.3);
    P.fermo(0, 1, 0.7);
    const caricata = p.pala.carico === l && p.pala.presa >= 1;
    // la mano che tiene la pala esce di vista: con l'altra aperta la pala resta dov'è, con la pizza sopra
    const qui = g.mani.mani[0].pizzico.toArray();
    const era = { x: p.pala.x, z: p.pala.z, zRif: p.pala.zRif };
    g.mani.finta(0, null);
    P.pizzico(1, qui, 0);
    P.passi(60);
    const ferma = { mano: p.pala.mano, carico: p.pala.carico === l, stato: l.stato, mossa: Math.hypot(p.pala.x - era.x, p.pala.z - era.z) };
    // se l'altra stringe sul manico, passa a lei senza saltare; poi torna alla prima
    P.pizzico(1, qui, 1);
    P.passi(20);
    const passata = { mano: p.pala.mano, carico: p.pala.carico === l, mossa: Math.hypot(p.pala.x - era.x, p.pala.z - era.z) };
    g.mani.finta(1, null);
    P.pizzico(0, qui, 1);
    P.passi(20);
    const tornata = { mano: p.pala.mano, carico: p.pala.carico === l, mossa: Math.hypot(p.pala.x - era.x, p.pala.z - era.z), zRif: Math.abs(p.pala.zRif - era.zRif) + Math.abs(p.pala.dx) + Math.abs(p.pala.dz) };
    // e un palmo più indietro lungo il manico: la prende lo stesso, e la pizza non parte
    const piu = [qui[0] - p.pala.x, 0, qui[2] - p.pala.z];
    const quanto = Math.hypot(piu[0], piu[2]) || 1;
    const dietro = [qui[0] + (piu[0] / quanto) * 0.12, qui[1], qui[2] + (piu[2] / quanto) * 0.12];
    g.mani.finta(0, null);
    P.pizzico(1, dietro, 1);
    P.passi(24);
    const lungo = { mano: p.pala.mano, carico: p.pala.carico === l, stato: l.stato, mossa: Math.hypot(p.pala.x - era.x, p.pala.z - era.z) };
    g.mani.finta(1, null);
    P.pizzico(0, qui, 1);
    P.passi(45);
    const infine = { mano: p.pala.mano, carico: p.pala.carico === l, zRif: Math.abs(p.pala.zRif - era.zRif) + Math.abs(p.pala.dx) + Math.abs(p.pala.dz), presa: p.pala.presa };
    P.peggio.tappa = 'la seconda: dal banco alla bocca';
    P.vai(0, P.manoA(-0.86), 1, 1.0);
    // sopra il posto di destra c'è già la Margherita: il piatto la scavalca, e lì non la lascia
    P.peggio.tappa = 'la seconda: sopra la prima, a destra (non la lascia)';
    P.vai(0, P.manoPer(p.postiForno[0]), 1, 1.0);
    P.fermo(0, 1, 0.3);
    const sopra = p.pala.alza;
    P.vai(0, P.manoPer(p.postiForno[0], 0.6), 1, 0.6);
    P.fermo(0, 1, 0.3);
    const rifiutata = { stato: l.stato, nota: p.nota, attesa: p.T.postoPreso };
    P.vai(0, P.manoA(-0.86), 1, 0.7);
    P.peggio.tappa = 'la seconda: dentro, verso sinistra, con la prima a destra';
    P.vai(0, P.manoPer(p.postiForno[1]), 1, 1.0);
    P.fermo(0, 1, 0.3);
    const alza = p.pala.alza;
    P.peggio.tappa = 'la seconda: la pala si ritira';
    P.vai(0, P.manoPer(p.postiForno[1], 0.55), 1, 0.7);
    P.fermo(0, 1, 0.5);
    g.testa.beccheggio = -0.16; // si guarda nel forno
    P.passi(2);
    const forno = p.forno.map((x) => x && { id: x.ricetta.id, x: x.pizza.gruppo.position.x, z: x.pizza.gruppo.position.z });
    return { vuota, pronta, caricata, inCarico, ferma, passata, tornata, lungo, infine, sopra, rifiutata, forno, alza, distanti: forno[0] && forno[1] ? Math.hypot(forno[0].x - forno[1].x, forno[0].z - forno[1].z) : 0, peggio: { ...P.peggio } };
  });
  controlla('la pala si prende anche vuota, mentre la seconda non è pronta', due.vuota);
  controlla('appena la seconda è pronta, la pala in mano la carica', due.pronta === 'inforna' && due.caricata, `${due.pronta}, caricata ${due.caricata}`);
  controlla('mentre il piatto le va sotto, la comanda dopo aspetta', due.inCarico.presa < 1 && due.inCarico.avanti < -0.74 && due.inCarico.banco === null && due.inCarico.inAttesa >= 1, JSON.stringify(due.inCarico));
  controlla('persa la mano, la pala resta dov’è con la pizza sopra (l’altra è aperta)', due.ferma.mano === 0 && due.ferma.carico && due.ferma.stato === 'pala' && due.ferma.mossa < 0.005, JSON.stringify(due.ferma));
  controlla('se l’altra stringe sul manico la pala passa a lei, senza saltare', due.passata.mano === 1 && due.passata.carico && due.passata.mossa < 0.01, JSON.stringify(due.passata));
  controlla('e torna alla prima, con la stessa corsa', due.tornata.mano === 0 && due.tornata.carico && due.tornata.mossa < 0.01 && due.tornata.zRif < 0.002, JSON.stringify(due.tornata));
  controlla('presa un palmo più indietro lungo il manico, la pizza resta dov’è', due.lungo.mano === 1 && due.lungo.carico && due.lungo.stato === 'pala' && due.lungo.mossa < 0.03 && due.infine.mano === 0 && due.infine.carico && due.infine.zRif < 0.002 && due.infine.presa >= 1, `${JSON.stringify(due.lungo)} ${JSON.stringify(due.infine)}`);
  controlla('sopra il posto occupato il piatto scavalca la pizza', due.sopra > 0.06, `${(due.sopra * 100).toFixed(1)} cm più su`);
  controlla('e lì non la lascia: lo dice la lavagna', due.rifiutata.stato === 'pala' && due.rifiutata.nota === due.rifiutata.attesa, `${due.rifiutata.stato}, «${due.rifiutata.nota}»`);
  controlla('due pizze nel forno, una per parte', !!due.forno[0] && !!due.forno[1] && due.forno[0].id === 'margherita' && due.forno[1].id === 'prosciutto' && due.forno[0].x > 0.2 && due.forno[1].x < -0.2, JSON.stringify(due.forno));
  controlla('non si toccano', due.distanti > 0.38, `${(due.distanti * 100).toFixed(0)} cm fra i centri`);
  controlla('andando al posto libero il piatto non ha bisogno di scavalcare l’altra', due.alza < 0.005, `${(due.alza * 1000).toFixed(0)} mm`);
  await foto(pagina, '5b-due-in-forno', { da: [0, 1.52, -0.62], a: [0, 1.2, -1.3], campo: 56 });
  // il momento più carico: due pizze in forno, la terza sul banco, tre comande appese
  const costo = await pagina.evaluate(() => {
    const { g } = window.__prova;
    const info = g.renderer.info;
    g.disegna = true;
    g.passo(0);
    info.autoReset = false;
    info.reset();
    g.passo(0);
    const uno = { chiamate: info.render.calls, triangoli: info.render.triangles, trame: info.memory.textures, programmi: info.programs.length };
    info.autoReset = true;
    g.disegna = false;
    return uno;
  });
  controlla('un fotogramma col forno pieno resta nel conto', costo.chiamate < 480 && costo.triangoli < 420000, `${costo.chiamate} disegni, ${costo.triangoli} triangoli, ${costo.trame} trame, ${costo.programmi} programmi`);
  if (arg('copertina')) {
    await pagina.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
    await pagina.addStyleTag({ content: '.mip-cartello,.mip-esci,.mip-stato{display:none!important}' });
    await pagina.evaluate(async () => {
      const { g } = window.__prova;
      await g.magazzino.tutto();
      window.dispatchEvent(new Event('resize'));
      g.testa.beccheggio = -0.3;
      // senza mani: si disegna il fotogramma, si nascondono mani e maniche, si ridisegna
      g.disegna = true;
      g.passo(0);
      const nascosti = [];
      g.mani.nodi.visible = g.mani.ossa.visible = false;
      for (const m of g.mani.mani) for (const o of [m.manica, ...Object.values(m.modelli).map((x) => x && x.radice)]) {
        if (o && o.visible) { o.visible = false; nascosti.push(o); }
      }
      for (const o of g.mani.ombre) if (o.visible) { o.visible = false; nascosti.push(o); }
      g.visore.render(g.stanza.scena, 0);
      g.visore.render(g.stanza.scena, 0);
      g.disegna = false;
      window.__prova.nascosti = nascosti;
    });
    await pagina.screenshot({ path: arg('copertina'), type: 'jpeg', quality: 84 });
    await pagina.evaluate(() => {
      const { g } = window.__prova;
      g.mani.nodi.visible = g.mani.ossa.visible = true;
      g.testa.beccheggio = -0.16;
    });
    await pagina.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    await pagina.evaluate(() => window.dispatchEvent(new Event('resize')));
    console.log(`  copertina scritta in ${arg('copertina')}`);
  }

  // 6 · cuoce: il fuoco è in fondo, a metà si gira, poi fuori nel cartone
  await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const l = p.forno[0];
    const cotta = 45; // COTTURA.cotta
    // il forno va avanti da solo fino a quando chiede di girarla
    let t = 0;
    P.via(0);
    while (l.avviso !== 'gira' && t < 60) { P.passi(6); t += 0.2; }
    const primaDelGiro = l.lati.slice();
    const avvisoGira = l.avviso;
    P.richiamo = g.partita.richiamo.visible;
    // la pala vuota: dritta nella bocca, poi di sbieco sotto la pizza di destra
    P.peggio.tappa = 'la pala vuota va sotto la pizza in forno';
    P.pizzico(0, g.stanza.pala.userData.presa.toArray(), 0);
    P.passi(4);
    P.fermo(0, 1, 0.2);
    P.vai(0, P.manoA(-0.5), 1, 0.6);
    P.vai(0, P.manoA(-0.86), 1, 0.8);
    P.vai(0, P.manoPer(p.postiForno[0], 0.1), 1, 0.6);
    const primaDiEntrare = { y: l.pizza.gruppo.position.y - 1.2, stato: l.stato };
    P.vai(0, P.manoPer(p.postiForno[0], 0.62), 1, 0.7);
    const aMeta = { piega: Math.hypot(l.pizza.gruppo.rotation.x, l.pizza.gruppo.rotation.z), stato: l.stato };
    P.memo = { l, primaDelGiro, avvisoGira, primaDiEntrare, aMeta };
  });
  await foto(pagina, '5c-pala-sotto-in-forno', { da: [-0.1, 1.42, -0.72], a: [0.24, 1.21, -1.28], campo: 44 });
  const sfornata = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    const { l, primaDelGiro, avvisoGira, primaDiEntrare, aMeta } = P.memo;
    let t = 0;
    P.vai(0, P.manoPer(p.postiForno[0]), 1, 0.6);
    P.fermo(0, 1, 0.4);
    const ripresaPerGirare = l.stato;
    const traccia = [{ ...p.pala.corsa, z: p.pala.avanti }];
    // verso la bocca, di nuovo in fondo, e via la pala: resta giù girata
    P.peggio.tappa = 'la pizza girata: avanti, indietro, e giù';
    P.vai(0, P.manoPer(p.postiForno[0], 0.35), 1, 0.7);
    traccia.push({ ...p.pala.corsa, z: p.pala.avanti });
    P.vai(0, P.manoPer(p.postiForno[0]), 1, 0.7);
    P.fermo(0, 1, 0.2);
    traccia.push({ ...p.pala.corsa, z: p.pala.avanti });
    P.vai(0, P.manoPer(p.postiForno[0], 0.55), 1, 0.6);
    traccia.push({ ...p.pala.corsa, z: p.pala.avanti, nota: p.nota });
    P.fermo(0, 1, 0.6);
    const girata = { stato: l.stato, giri: l.giri, giro: l.giroY, posto: l.posto };
    P.vai(0, P.manoA(-0.5), 1, 0.8);
    P.fermo(0, 0, 1.0);
    // l'altra metà recupera, e il forno dice «pronta»
    t = 0;
    P.via(0);
    while (l.avviso !== 'pronta' && t < 90) { P.passi(6); t += 0.2; }
    const lati = l.lati.slice();
    const avvisoPronta = l.avviso;
    // la pala la riprende e la tira fuori dalla bocca: va nel cartone
    P.peggio.tappa = 'la pala riprende la pizza cotta';
    P.pizzico(0, g.stanza.pala.userData.presa.toArray(), 0);
    P.passi(4);
    P.fermo(0, 1, 0.2);
    P.vai(0, P.manoA(-0.5), 1, 0.6);
    P.vai(0, P.manoA(-0.86), 1, 0.8);
    P.vai(0, P.manoPer(p.postiForno[0]), 1, 1.2);
    P.fermo(0, 1, 0.4);
    const ripresa = l.stato;
    P.peggio.tappa = 'fuori dalla bocca con la pizza cotta, e la seconda ancora dentro';
    P.vai(0, P.manoPer(p.postiForno[0], 0.2), 1, 0.9);
    P.vai(0, P.manoA(-0.7), 1, 0.5);
    P.vai(0, P.manoA(-0.5), 1, 0.6);
    const servita = l.stato;
    g.testa.imbardata = -0.5; // si guarda il cartone, a destra
    g.testa.beccheggio = -0.42;
    P.fermo(0, 0, 1.2);
    const nelCartone = l.pizza ? l.pizza.gruppo.position.toArray() : null;
    const cartone = g.passe.dentro.toArray();
    return {
      traccia, primaDelGiro, avvisoGira, primaDiEntrare, aMeta, ripresaPerGirare, girata, lati, avvisoPronta, ripresa, servita, nelCartone, cartone,
      voti: p.voti, altra: p.forno[1] && p.forno[1].ricetta.id, lavori: p.lavori.map((x) => `${x.ricetta.id}:${x.stato}`).join(' '), peggio: { ...P.peggio },
    };
  });
  controlla('il forno chiama davanti agli occhi', await pagina.evaluate(() => window.__prova.richiamo === true));
  controlla('la metà verso il fuoco cuoce prima, e il forno chiede di girarla', sfornata.avvisoGira === 'gira' && sfornata.primaDelGiro[0] > sfornata.primaDelGiro[1] * 1.5, `${sfornata.primaDelGiro.map((v) => v.toFixed(1)).join(' e ')} s`);
  controlla('finché il piatto non le arriva sotto, la pizza sta ferma sul cotto', sfornata.primaDiEntrare.stato === 'forno' && Math.abs(sfornata.primaDiEntrare.y - 0.002) < 0.001, JSON.stringify(sfornata.primaDiEntrare));
  controlla('col piatto sotto a metà si solleva da una parte', sfornata.aMeta.piega > 0.01, `${(sfornata.aMeta.piega * 57.3).toFixed(1)}°, ${sfornata.aMeta.stato}`);
  controlla('ripresa e rimessa giù, la pizza si gira', sfornata.ripresaPerGirare === 'pala' && sfornata.girata.stato === 'forno' && sfornata.girata.giri === 1 && sfornata.girata.posto === 0, JSON.stringify(sfornata.girata) + JSON.stringify(sfornata.traccia));
  controlla('girata, cuoce pari e il forno dice «pronta»', sfornata.avvisoPronta === 'pronta' && Math.abs(sfornata.lati[0] - sfornata.lati[1]) < 12, `${sfornata.lati.map((v) => v.toFixed(1)).join(' e ')} s`);
  controlla('la pala la riprende', sfornata.ripresa === 'pala');
  controlla('fuori dalla bocca è servita: va nel cartone', sfornata.servita === 'servita' && sfornata.nelCartone && Math.hypot(sfornata.nelCartone[0] - sfornata.cartone[0], sfornata.nelCartone[2] - sfornata.cartone[2]) < 0.03, `${sfornata.servita}, pizza a ${sfornata.nelCartone && sfornata.nelCartone.map((n) => n.toFixed(2))}, cartone a ${sfornata.cartone.map((n) => n.toFixed(2))}`);
  controlla('la seconda intanto è rimasta nel forno', sfornata.altra === 'prosciutto', sfornata.lavori);
  if (sfornata.voti) {
    controlla('cottura pari e giusta: almeno 90', sfornata.voti.cottura >= 90, `${sfornata.voti.cottura} (${sfornata.voti.cottura_stato})`);
    controlla('una pizza fatta bene prende almeno 80', sfornata.voti.totale >= 80, `totale ${sfornata.voti.totale}`);
  } else controlla('la pizza servita ha i voti', false);
  await foto(pagina, '6-sfornata', { da: [0.36, 1.56, -0.2], a: [0.614, 1.27, -0.56], campo: 50 });
  const cartello = await pagina.evaluate(() => document.querySelector('[data-cartello-titolo]').textContent);
  controlla('il cartello sullo schermo dice il voto', /\d/.test(cartello), cartello);

  // niente attraverso niente, in tutta la partita: sono le misure prese a ogni passo
  const peggio = sfornata.peggio;
  controlla('il piatto della pala non entra mai in una pizza', peggio.buca < 0.0015, `al massimo ${(peggio.buca * 1000).toFixed(1)} mm${peggio.dove ? `, ${peggio.dove}` : ''}`);
  controlla('né nel banco o nella soglia del forno', peggio.affonda < 0.0005, `${(peggio.affonda * 1000).toFixed(1)} mm${peggio.affonda > 0 ? `, ${peggio.doveAffonda}` : ' (negativo = sta sopra)'}`);
  controlla('né nei piedritti della bocca', peggio.piedritti < 0.002, `${(peggio.piedritti * 1000).toFixed(1)} mm${peggio.piedritti > 0 ? `, ${peggio.dovePiedritti}` : ''}`);

  // il cartone pieno si chiude e parte, e ne arriva uno vuoto
  const comande = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P, p = g.partita;
    P.guarda = null;
    const pieno = !g.passe.libero;
    P.via(0);
    let t = 0;
    while (!g.passe.libero && t < 14) { P.passi(6); t += 0.2; }
    g.testa.imbardata = 0;
    g.testa.beccheggio = -0.3;
    P.passi(2);
    return {
      pieno, liberoDopo: t, servizio: p.servizio, lavori: p.lavori.map((x) => `${x.ricetta.id}:${x.stato}`).join(' '),
      meglio: localStorage.getItem('manipasta:meglio'),
    };
  });
  controlla('il cartone pieno parte, e ne arriva uno vuoto', comande.pieno && comande.liberoDopo > 2 && comande.liberoDopo < 13, `pieno ${comande.pieno}, libero dopo ${comande.liberoDopo.toFixed(1)} s`);
  controlla('il servizio conta le pizze uscite e quanto hanno aspettato', comande.servizio.fatte === 1 && comande.servizio.somma > 0 && comande.servizio.attesa > 60, `${JSON.stringify(comande.servizio)}; ${comande.lavori}`);
  controlla('il meglio resta in memoria', !!comande.meglio, comande.meglio || '');
  controlla('nessun errore in pagina', errori.length === 0, errori.slice(0, 3).join(' | '));
  await pagina.close();

  console.log('Il banco: le ciotole delle ricette, e niente dentro niente');
  {
    const { pagina, errori } = await apri('?prova');
    const merel = await pagina.evaluate(async () => {
      const g = window.__manipasta;
      await g.magazzino.tutto();
      g.partita.nuova('merel');
      g.passo(1 / 30);
      return { ciotole: g.stanza.ciotole.filter((c) => c.visible).map((c) => c.userData.tipo), pezzi: g.partita.mondo.corpi.length };
    });
    controlla('Merel: quattro ciotole, come nel menù', merel.ciotole.join() === 'mozzarella,salame,tonno,carciofi', `${merel.ciotole.join()}, ${merel.pezzi} pezzi`);
    await foto(pagina, '7-merel');
    // la pizza bianca del menù: niente pelati, quindi niente passo del pomodoro
    const bianca = await pagina.evaluate(() => {
      const g = window.__manipasta, p = g.partita;
      p.nuova('paradiso');
      g.passo(1 / 30);
      const ciotole = g.stanza.ciotole.filter((c) => c.visible).map((c) => c.userData.tipo);
      // stesa fatta (le regole della stesa le ha già provate la Margherita): cosa viene dopo?
      const l = p.banco;
      const imp = l.pizza.impasto;
      for (let i = 0; i < imp.raggi.length; i++) imp.raggi[i] = 0.165;
      g.mani.finta(0, { palmo: [0, 1.3, -0.3], chiusa: 0 });
      for (let i = 0; i < 4; i++) g.passo(1 / 30);
      const dopoStesa = p.fase;
      // i pezzi della ricetta sulla pizza, lasciati cadere; poi dal forno al voto
      const c0 = l.pizza.gruppo.position;
      let n = 0;
      for (const c of l.ricetta.condimenti) {
        for (const b of p.mondo.corpi.filter((k) => k.dati && k.dati.tipo === c.tipo).slice(0, c.pezzi)) {
          const a = n * 2.39996, rr = 0.025 + 0.1 * Math.sqrt(((n * 7) % 19) / 19);
          b.p[0] = c0.x + rr * Math.cos(a); b.p[2] = c0.z + rr * Math.sin(a); b.p[1] = 1.08 + 0.06 + 0.004 * n;
          b.v[0] = b.v[1] = b.v[2] = 0; b.fermo = false; b.tFermo = 0;
          n++;
        }
      }
      g.mani.nascondi?.(0);
      for (let i = 0; i < 200 && p.fase === 'condisci'; i++) g.passo(1 / 60);
      const dopoCondita = p.fase, conti = { ...l.conti };
      const sugo = l.pizza._terreno;
      p._raccogli(l);
      p.banco = null;
      l.stato = 'pala';
      l.lati[0] = 52; l.lati[1] = 50; l.giri = 1; l.tForno = 51;
      p._servi(l);
      for (let i = 0; i < 90; i++) g.passo(1 / 30);
      return { ciotole, dopoStesa, dopoCondita, conti, voti: p.voti, sugo, nota: g.partita.T.bianca };
    });
    controlla('Paradiso: tre ciotole, come nel menù', bianca.ciotole.join() === 'mozzarella,mele,gorgonzola', bianca.ciotole.join());
    controlla('Paradiso: è bianca, dopo la stesa si condisce (niente pomodoro)', bianca.dopoStesa === 'condisci' && !bianca.sugo, `dopo la stesa: ${bianca.dopoStesa}`);
    controlla('Paradiso: coi pezzi a posto si va al forno', bianca.dopoCondita === 'inforna', `${bianca.dopoCondita}, ${JSON.stringify(bianca.conti)}`);
    controlla('Paradiso: il voto non conta il pomodoro', bianca.voti && bianca.voti.sugo === null && bianca.voti.totale > 60, JSON.stringify(bianca.voti));
    await foto(pagina, '7b-paradiso');
    const banco = await pagina.evaluate(() => {
      const g = window.__manipasta;
      g.partita.nuova('4stagioni');
      g.stanza.campanello.visible = true; // c'è anche lui, alla fine
      g.passo(1 / 30);
      const corpi = g.partita.mondo.corpi;
      let fuori = 0, sotto = 0;
      for (const c of corpi) {
        const ciotola = g.stanza.ciotole.find((k) => k.visible && Math.hypot(c.p[0] - k.position.x, c.p[2] - k.position.z) < 0.0755);
        if (!ciotola) fuori++;
        if (c.p[1] - c.ext < g.partita._suolo(c.p[0], c.p[2]) - 0.002) sotto++;
      }
      return {
        ciotole: g.stanza.ciotole.filter((c) => c.visible).map((c) => c.userData.tipo), ingombri: g.stanza.ingombri(),
        pezzi: corpi.length, fuori, sotto, alti: Math.max(...corpi.map((c) => c.p[1] + c.ext - 1.08)),
      };
    });
    controlla('4 Stagioni: cinque ciotole', banco.ciotole.length === 5, banco.ciotole.join());
    controlla('i mucchi stanno nelle ciotole', banco.fuori === 0 && banco.sotto === 0, `${banco.pezzi} pezzi, fuori ${banco.fuori}, sotto il legno ${banco.sotto}, il più alto a ${(banco.alti * 100).toFixed(1)} cm`);
    // le impronte: a due a due non si toccano, stanno sul banco, e gli oggetti veri ci stanno dentro
    const contorno = (o, gonfia = 0) => {
      const punti = [];
      if (o.tondo) for (let k = 0; k < 40; k++) punti.push([o.x + Math.cos(k * 0.157) * (o.r + gonfia), o.z + Math.sin(k * 0.157) * (o.r + gonfia)]);
      else {
        const c = Math.cos(o.giro || 0), s = Math.sin(o.giro || 0);
        for (let k = 0; k < 40; k++) {
          const t = (k % 10) / 10, lato = Math.floor(k / 10);
          const lx = (lato === 0 ? -1 + 2 * t : lato === 1 ? 1 : lato === 2 ? 1 - 2 * t : -1) * (o.mx + gonfia);
          const lz = (lato === 0 ? -1 : lato === 1 ? -1 + 2 * t : lato === 2 ? 1 : 1 - 2 * t) * (o.mz + gonfia);
          punti.push([o.x + lx * c + lz * s, o.z - lx * s + lz * c]);
        }
      }
      return punti;
    };
    const dentro = (o, [x, z]) => {
      if (o.tondo) return Math.hypot(x - o.x, z - o.z) < o.r;
      const c = Math.cos(o.giro || 0), s = Math.sin(o.giro || 0);
      const dx = x - o.x, dz = z - o.z;
      return Math.abs(dx * c - dz * s) < o.mx && Math.abs(dx * s + dz * c) < o.mz;
    };
    const impasto = { nome: 'impasto steso al massimo', tondo: true, x: 0, z: -0.42, r: 0.19 };
    const tutte = [...banco.ingombri, impasto];
    const toccano = [];
    for (let a = 0; a < tutte.length; a++) {
      for (let b = a + 1; b < tutte.length; b++) {
        const A = tutte[a], B = tutte[b];
        if (A.sopra === B.nome || B.sopra === A.nome) continue;
        if (contorno(A).some((q) => dentro(B, q)) || contorno(B).some((q) => dentro(A, q))) toccano.push(`${A.nome} / ${B.nome}`);
      }
    }
    const accanto = await pagina.evaluate(() => {
      const g = window.__manipasta, p = g.partita;
      const passi = (n) => { for (let i = 0; i < n; i++) g.passo(1 / 30); };
      // quanto dista il pizzico dal palmo nella mano finta, aperta e chiusa
      const scarto = {};
      for (const chiusa of [0, 1]) {
        g.mani.finta(0, { palmo: [0, 1.5, -0.3], chiusa });
        passi(8);
        scarto[chiusa] = g.mani.mani[0].pizzico.clone().sub(g.mani.mani[0].palmo).toArray();
      }
      const metti = (q, chiusa) => g.mani.finta(0, { palmo: q.map((v, k) => v - scarto[chiusa][k]), chiusa });
      const c = g.stanza.ciotole[2].position, b = g.stanza.campanello.position;
      const prima = { lavori: p.lavori.length, squillo: p._tCampanello };
      // un pizzico nella ciotola più vicina al campanello, dalla parte del campanello
      const q = [c.x - 0.03, 1.08 + 0.05, c.z + (b.z > c.z ? 0.03 : -0.03)];
      for (let k = 0; k <= 8; k++) {
        metti([q[0], q[1] + 0.12 * (1 - k / 8), q[2]], 0);
        passi(1);
      }
      metti(q, 1);
      passi(6);
      const esito = { lavori: p.lavori.length, suonato: p._tCampanello !== prima.squillo, nellaCiotola: !!p._dallaCiotola(g.mani.mani[0].pizzico), dalCampanello: Math.hypot(q[0] - b.x, q[2] - b.z) };
      g.mani.finta(0, null);
      passi(15);
      // una mano aperta che lo attraversa bassa, di lato (va alle ciotole): non è un colpo
      let dentro = 0;
      for (let k = 0; k <= 14; k++) {
        metti([b.x - 0.2 + 0.4 * (k / 14), 1.08 + 0.04, b.z], 0);
        passi(1);
        dentro = Math.max(dentro, g.mani.mani[0].spinta);
      }
      esito.passata = { suonato: p._tCampanello !== prima.squillo, lavori: p.lavori.length, spinta: dentro };
      g.mani.finta(0, null);
      passi(15);
      // e il colpo dall'alto lo suona ancora
      for (let k = 0; k <= 8; k++) {
        metti([b.x, 1.08 + 0.25 - 0.21 * (k / 8), b.z], 0);
        passi(1);
      }
      passi(3);
      esito.colpo = { suonato: p._tCampanello !== prima.squillo, lavori: p.lavori.length };
      g.mani.finta(0, null);
      passi(15);
      return { prima, ...esito };
    });
    controlla('prendere un pezzo dalla ciotola accanto non suona il campanello', !accanto.suonato && accanto.lavori === accanto.prima.lavori && accanto.nellaCiotola && accanto.dalCampanello < 0.14, JSON.stringify(accanto));
    controlla('una mano che attraversa bassa il campanello non lo suona, un colpo dall’alto sì', !accanto.passata.suonato && accanto.passata.spinta > 0.02 && accanto.colpo.suonato && accanto.colpo.lavori === accanto.prima.lavori + 1, `${JSON.stringify(accanto.passata)} ${JSON.stringify(accanto.colpo)}`);
    controlla('sul banco niente tocca niente', toccano.length === 0, toccano.join(', ') || `${tutte.length} impronte`);
    const sporgono = banco.ingombri.filter((o) => o.nome !== 'soglia' && contorno(o).some(([x, z]) => x < -0.8 || x > 0.8 || z < -0.8 || z > -0.05)).map((o) => o.nome);
    controlla('tutto sta sul banco, davanti al muro', sporgono.length === 0, sporgono.join(', '));
    const larghi = [];
    for (const o of banco.ingombri) {
      if (!o.vero || o.nome === 'manici') continue;
      const [x0, z0, x1, z1, alto] = o.vero;
      const fuori = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].filter(([x, z]) => !o.tondo && !dentro({ ...o, mx: o.mx + 0.004, mz: o.mz + 0.004 }, [x, z])).length;
      const largo = o.tondo && o.nome !== 'pentola' ? Math.max(x1 - x0, z1 - z0) / 2 - o.r : 0;
      if (fuori || largo > 0.004 || alto > o.alto + 0.006) larghi.push(`${o.nome} (${fuori} angoli fuori, ${(largo * 1000).toFixed(0)} mm più largo, alto ${(alto * 100).toFixed(1)} invece di ${(o.alto * 100).toFixed(1)} cm)`);
    }
    const visti = banco.ingombri.filter((o) => o.vero).length;
    controlla('gli oggetti veri stanno nelle loro impronte', larghi.length === 0 && visti >= 9, larghi.join('; ') || `${visti} oggetti misurati`);
    await foto(pagina, '7b-quattro-stagioni');
    controlla('nessun errore in pagina', errori.length === 0, errori.slice(0, 3).join(' | '));
    await pagina.close();
  }

  // ------------------------------------------------------------ a caso: mani che fanno di tutto
  const passiACaso = Number(arg('caso') || 0);
  if (passiACaso > 0) {
    const seme = Number(arg('seme') || 1);
    console.log(`A caso: ${passiACaso} passi di mani che fanno di tutto col forno acceso (seme ${seme})`);
    const { pagina, errori } = await apri('?prova');
    const esito = await pagina.evaluate(async (N, seme) => {
      const g = window.__manipasta, p = g.partita;
      await g.magazzino.tutto();
      g.disegna = false;
      p.nuova('margherita');
      const dt = 1 / 30;
      let s = seme >>> 0;
      const caso = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
      const fra = (a, b) => a + (b - a) * caso();
      const pala = g.stanza.pala;
      const v = pala.position.clone();
      const guai = [];
      const conta = { pronte: 0, caricate: 0, infornate: 0, riprese: 0, servite: 0, rifiuti: 0, cambiMano: 0 };
      const peggio = { buca: 0, affonda: -1, piedritti: 0, brace: 9, dove: '', sopra: 9, doveSopra: '' };
      let passo = 0;
      const finito = (o) => [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w].every(Number.isFinite);
      const buca = (l) => {
        const gr = l.pizza.gruppo, imp = l.pizza.impasto;
        pala.updateMatrixWorld(true);
        gr.updateMatrixWorld(true);
        const inv = pala.matrixWorld.clone().invert();
        const r = imp.raggi.reduce((a, b) => a + b, 0) / imp.raggi.length;
        let m = 0;
        for (let a = 0; a < 24; a++) for (const k of [0, 0.3, 0.6, 0.85]) {
          v.set(Math.cos(a * 0.2618) * r * k, 0, Math.sin(a * 0.2618) * r * k).applyMatrix4(gr.matrixWorld).applyMatrix4(inv);
          if (Math.abs(v.x) < 0.17 && v.z > -0.24 && v.z < 0.18) m = Math.max(m, Math.min(0.006 - v.y, v.y + 0.012 + 0.004));
        }
        return m;
      };
      const stati = new Map();
      let manoPrima = -1;
      const controllo = () => {
        const P = p.pala;
        if (!finito(pala)) guai.push(`${passo}: la pala non ha più un posto`);
        p.forno.forEach((l, i) => { if (l && (l.stato !== 'forno' || l.posto !== i)) guai.push(`${passo}: nel posto ${i} del forno c'è una pizza «${l.stato}» (posto ${l.posto})`); });
        for (const l of p.lavori) if (l.stato === 'forno' && p.forno.indexOf(l) < 0) guai.push(`${passo}: una pizza «in forno» non sta in nessun posto`);
        const sulBanco = p.lavori.filter((l) => l.stato === 'banco'), sullaPala = p.lavori.filter((l) => l.stato === 'pala');
        if (sulBanco.length > 1 || (sulBanco[0] || null) !== (p.banco || null)) guai.push(`${passo}: sul banco ${sulBanco.length} pizze, e la partita ne conosce ${p.banco ? 1 : 0}`);
        if (sullaPala.length > 1 || (sullaPala[0] || null) !== (P.carico || null)) guai.push(`${passo}: sulla pala ${sullaPala.length} pizze, e la pala ne porta ${P.carico ? 1 : 0}`);
        if (!!P.carico !== !!P.corsa) guai.push(`${passo}: carico e corsa non vanno in coppia`);
        if (p.lavori.filter((l) => l.stato !== 'servita').length > 3) guai.push(`${passo}: più di tre comande aperte`);
        for (const l of p.lavori) {
          // (quella servita se ne va col suo cartone: non si guarda più)
          if (l.pizza && l.stato !== 'servita' && (!finito(l.pizza.gruppo) || l.pizza.gruppo.position.y < 1.07 || l.pizza.gruppo.position.y > 1.75)) guai.push(`${passo}: la pizza ${l.ricetta.id} (${l.stato}) è a quota ${l.pizza.gruppo.position.y}`);
          const prima = stati.get(l);
          if (prima !== l.stato) {
            if (prima === 'banco' && l.stato === 'pala') conta.caricate++;
            if (prima === 'pala' && l.stato === 'forno') conta.infornate++;
            if (prima === 'forno' && l.stato === 'pala') conta.riprese++;
            if (l.stato === 'servita') conta.servite++;
            stati.set(l, l.stato);
          }
        }
        if (P.mano >= 0 && manoPrima >= 0 && P.mano !== manoPrima) conta.cambiMano++;
        manoPrima = P.mano;
        if (p.forno[0] && p.forno[1] && p.forno[0].pizza && p.forno[1].pizza) {
          const a = p.forno[0].pizza.gruppo.position, b = p.forno[1].pizza.gruppo.position;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 0.3) guai.push(`${passo}: due pizze una sull'altra nel forno (${Math.hypot(a.x - b.x, a.z - b.z).toFixed(2)} m fra i centri)`);
        }
        if (P.mano >= 0 && (P.presa >= 1 || P.raccoglie)) {
          for (const l of p.lavori) {
            if (!l.pizza || l.stato === 'servita' || l.stato === 'attesa') continue;
            const b = buca(l);
            if (b > peggio.buca) Object.assign(peggio, { buca: b, dove: `passo ${passo}, ${l.ricetta.id} ${l.stato} in (${l.cx.toFixed(3)}, ${l.cz.toFixed(3)}) a quota ${(l.pizza.gruppo.position.y - 1.2).toFixed(4)}, ${l.sottoPala || 'libera'}${l === P.lasciata ? ', appena lasciata' : ''}; piatto (${P.x.toFixed(3)}, ${P.z.toFixed(3)}) giro ${P.giro.toFixed(2)} alto ${P.alza.toFixed(3)} pende ${P.pende.toFixed(3)} presa ${P.presa}${P.raccoglie ? ' raccoglie' : ''} mano ${P.mano} vista ${g.mani.mani[P.mano].visibile} raggio ${p._raggio(l).toFixed(4)} oggetto (${pala.position.x.toFixed(3)}, ${(pala.position.y - 1.2).toFixed(4)}, ${pala.position.z.toFixed(3)}) torna ${P.torna} t ${p.t.toFixed(2)} animazioni ${(p._animazioni || []).length}${P.carico ? ` porta ${P.carico.ricetta.id}` : ''}` });
          }
        }
        if (P.mano >= 0 && P.presa >= 1) {
          pala.updateMatrixWorld(true);
          for (const [x, z] of [[-0.175, -0.245], [0.175, -0.245], [-0.175, 0.185], [0.175, 0.185], [0, -0.245], [0, 0]]) {
            v.set(x, -0.004, z).applyMatrix4(pala.matrixWorld);
            peggio.affonda = Math.max(peggio.affonda, (v.z < -0.66 && Math.abs(v.x) < 0.42 ? 1.2 : 1.08) - v.y);
            if (x !== 0 || z !== 0) {
              if (z > 0 || x !== 0) { if (v.z < -0.8 && v.z > -0.96) peggio.piedritti = Math.max(peggio.piedritti, Math.abs(v.x) - 0.27); }
              if (z < 0) peggio.brace = Math.min(peggio.brace, Math.hypot(v.x, v.z + 1.74));
            }
          }
        }
        // la pizza sulla pala passa sopra quelle ferme nel forno: quando si accavallano di più di due dita, quanto è più su
        if (P.carico && P.carico.pizza) {
          const a = P.carico.pizza.gruppo.position;
          for (const l of p.forno) {
            if (!l || !l.pizza) continue;
            const b = l.pizza.gruppo.position;
            const accavalla = 0.165 * 2 - Math.hypot(a.x - b.x, a.z - b.z);
            if (accavalla > 0.02 && a.y - b.y < peggio.sopra) Object.assign(peggio, { sopra: a.y - b.y, doveSopra: `passo ${passo}, accavallate di ${(accavalla * 100).toFixed(1)} cm` });
          }
        }
        if (p.nota === p.T.postoPreso && !controllo.rifiuto) conta.rifiuti++;
        controllo.rifiuto = p.nota === p.T.postoPreso;
      };
      const avanti = (d = dt) => { g.passo(d); passo++; controllo(); };
      // quanto dista il pizzico dal palmo nella mano finta, aperta e chiusa
      const scarto = {};
      for (const chiusa of [0, 1]) {
        for (const i of [0, 1]) g.mani.finta(i, { palmo: [0.2 * (i ? 1 : -1), 1.45, -0.25], chiusa });
        for (let k = 0; k < 8; k++) avanti();
        scarto[chiusa] = [0, 1].map((i) => g.mani.mani[i].pizzico.clone().sub(g.mani.mani[i].palmo).toArray());
      }
      const metti = (i, q, chiusa) => g.mani.finta(i, { palmo: q.map((x, k) => x - scarto[chiusa][i][k]), chiusa });
      // la pizza sul banco arriva a «inforna» per la via breve (stesa, sugo e pezzi li prova la partita guidata)
      const sbriga = (l) => {
        const imp = l.pizza.impasto;
        for (let i = 0; i < imp.raggi.length; i++) imp.raggi[i] = 0.165;
        for (let i = 0; i < 6 && l.fase === 'stendi'; i++) avanti();
        if (l.fase === 'sugo') {
          for (let k = 0; k < 60; k++) l.pizza.versaSugo(0.125 * Math.sqrt(k / 60) * Math.cos(k * 2.39996), 0.125 * Math.sqrt(k / 60) * Math.sin(k * 2.39996), 1.5);
          p._copertura = 1;
          p._fase(l, 'condisci');
        }
        const c0 = l.pizza.gruppo.position;
        let n = 0;
        for (const c of l.ricetta.condimenti) {
          for (const b of p.mondo.corpi.filter((k) => k.dati && k.dati.tipo === c.tipo).slice(0, c.pezzi)) {
            const a = n * 2.39996, rr = 0.025 + 0.1 * Math.sqrt(((n * 7) % 19) / 19);
            b.p[0] = c0.x + rr * Math.cos(a); b.p[2] = c0.z + rr * Math.sin(a); b.p[1] = 1.08 + 0.06 + 0.004 * n;
            b.v[0] = b.v[1] = b.v[2] = 0; b.fermo = false; b.tFermo = 0;
            n++;
          }
        }
        for (let i = 0; i < 240 && l.fase === 'condisci'; i++) avanti(1 / 60);
        if (l.fase === 'inforna') conta.pronte++;
      };
      const perno = -0.9;
      const manoPer = (posto, quanto) => {
        const lungo = Math.min(0.498, Math.hypot(posto.x, posto.z - perno)) * quanto;
        const hz = p.pala.zRif + (perno - lungo + 0.42) / 3.1;
        const giro = Math.atan2(posto.x, perno - posto.z) + fra(-0.12, 0.12);
        return [-Math.tan(giro) * Math.max(0.25, hz - perno), 1.32 + fra(-0.04, 0.06), hz];
      };
      // ogni mano fa un tratto alla volta: da dove sta a un punto, in tot passi, aperta o chiusa (o nascosta)
      const tratti = [null, null];
      const dove = [[-0.2, 1.45, -0.25], [0.2, 1.45, -0.25]];
      const nuovoTratto = (i) => {
        const P = p.pala;
        let a = dove[i].slice(), chiusa = 0, n = Math.round(fra(4, 28)), via = false;
        const tiene = P.mano === i;
        const c = caso();
        if (tiene) {
          chiusa = 1;
          if (c < 0.42) a = manoPer(p.postiForno[caso() < 0.5 ? 0 : 1], fra(0.3, 1.06));
          else if (c < 0.8) a = [fra(-0.03, 0.03), 1.32 + fra(-0.04, 0.06), P.zRif + (fra(-1.02, -0.4) + 0.42) / 3.1];
          else if (c < 0.9) a = [fra(-0.35, 0.35), 1.32 + fra(-0.08, 0.12), P.zRif + fra(-0.36, 0.06)];
          else if (c < 0.95) chiusa = 0; // apre la mano dov'è: vuota e fuori dal forno, la pala torna al muro
          else via = true; // esce di vista per un po'
        } else if (P.mano < 0 && !P.torna && i === 0 && c < 0.7) {
          a = pala.userData.presa.toArray(); // va a prendere la pala
          chiusa = 1;
          n = 8;
        } else if (c < 0.3) via = true;
        else if (c < 0.42) {
          const b = g.stanza.campanello.position; // un colpo sul campanello, dall'alto
          a = [b.x, 1.08 + (dove[i][1] > 1.25 && Math.hypot(dove[i][0] - b.x, dove[i][2] - b.z) < 0.03 ? 0.04 : 0.3), b.z];
        } else if (c < 0.6) {
          const k = g.stanza.ciotole.filter((x) => x.visible); // un pizzico in una ciotola
          const q = k[Math.floor(caso() * k.length)] || g.stanza.campanello;
          a = [q.position.x + fra(-0.03, 0.03), 1.08 + 0.05, q.position.z + fra(-0.03, 0.03)];
          chiusa = caso() < 0.6 ? 1 : 0;
        } else if (c < 0.8 && P.mano >= 0) {
          a = [P.hx + fra(-0.1, 0.1), P.hy + fra(-0.05, 0.05), P.hz + fra(-0.1, 0.15)]; // stringe vicino al manico
          chiusa = 1;
        } else a = [fra(-0.5, 0.5), 1.08 + fra(0.02, 0.35), fra(-0.75, -0.08)]; // dove capita, sul banco
        tratti[i] = { da: dove[i].slice(), a, n, k: 0, chiusa, via };
      };
      while (passo < N) {
        const l = p.banco;
        if (l && l.fase !== 'inforna' && l.pizza) sbriga(l);
        for (const i of [0, 1]) {
          if (!tratti[i] || tratti[i].k >= tratti[i].n) nuovoTratto(i);
          const t = tratti[i];
          t.k++;
          if (t.via) g.mani.finta(i, null);
          else {
            const f = t.k / t.n;
            dove[i] = t.da.map((x, k) => x + (t.a[k] - x) * f);
            metti(i, dove[i], t.chiusa);
          }
        }
        avanti();
      }
      return { guai: guai.slice(0, 6), quanti: guai.length, conta, peggio, secondi: Math.round(p.t), aperte: p.lavori.map((x) => `${x.ricetta.id}:${x.stato}`).join(' ') };
    }, passiACaso, seme);
    const m = esito.peggio;
    controlla('nessuno stato impossibile', esito.quanti === 0, esito.guai.join(' | ') || `${esito.secondi} s di gioco; ${JSON.stringify(esito.conta)}`);
    controlla('il forno ha lavorato davvero', esito.conta.infornate >= 2 && esito.conta.riprese >= 1, `${JSON.stringify(esito.conta)}; alla fine ${esito.aperte}`);
    controlla('il piatto non entra mai in una pizza', m.buca < 0.0015, `al massimo ${(m.buca * 1000).toFixed(1)} mm${m.buca >= 0.0015 ? `, ${m.dove}` : ''}`);
    controlla('né nel banco, nella soglia, nei piedritti o nella brace', m.affonda < 0.0005 && m.piedritti < 0.002 && m.brace > 0.29, `banco/soglia ${(m.affonda * 1000).toFixed(1)} mm, piedritti ${(m.piedritti * 1000).toFixed(1)} mm, dalla brace ${(m.brace * 100).toFixed(1)} cm`);
    controlla('la pizza sulla pala passa sopra quelle ferme, non attraverso', m.sopra > 0.03, m.sopra > 8 ? 'non si sono mai accavallate' : `la più bassa a ${(m.sopra * 100).toFixed(1)} cm sopra l’altra (${m.doveSopra})`);
    controlla('nessun errore in pagina', errori.length === 0, errori.slice(0, 3).join(' | '));
    await pagina.close();
  }

  // ------------------------------------------------------------ il visore: due occhi
  console.log('Il visore: due occhi, lenti corrette');
  for (const [nome, coda] of [['8-visore', '?prova&modo=visore'], ['9-visore-senza-lenti', '?prova&modo=visore&lenti=0']]) {
    const { pagina, errori } = await apri(coda, 915, 412, browser, 2); // un telefono da 6,3 pollici, sdraiato
    const occhi = await pagina.evaluate((senzaLenti) => {
      const g = window.__manipasta;
      if (senzaLenti) g.visore.imposta({ lenti: false });
      for (let i = 0; i < 5; i++) {
        g.mani.finta(0, { palmo: [-0.12, 1.16, -0.4], chiusa: 0 });
        g.mani.finta(1, { palmo: [0.12, 1.16, -0.4], chiusa: 0 });
        g.passo(1 / 30);
      }
      return { modo: g.visore.modo, lenti: g.visore.lenti, cx: g.visore._cxSx };
    }, coda.includes('lenti=0'));
    controlla(`${nome}: modo visore`, occhi.modo === 'visore', `asse della lente a ${(occhi.cx * 100).toFixed(0)}% della metà schermo`);
    await foto(pagina, nome);
    controlla('nessun errore in pagina', errori.length === 0, errori.slice(0, 3).join(' | '));
    await pagina.close();
  }

  // ------------------------------------------------------------ le mani vere, da un video
  if (arg('fotocamera')) {
    console.log('La fotocamera: MediaPipe riconosce le mani del video');
    const conVideo = await puppeteer.launch({
      executablePath: CHROME,
      headless: 'new',
      args: [
        ...GRAFICA, '--ignore-gpu-blocklist', '--mute-audio',
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        `--use-file-for-fake-video-capture=${arg('fotocamera')}`,
      ],
    });
    try {
      const { pagina, errori } = await apri('?prova&mani=camera', 1280, 720, conVideo);
      await pagina.waitForFunction('["pronta","errore"].includes(window.__manipasta.mani.stato)', { timeout: 120000 });
      const stato = await pagina.evaluate(() => ({ stato: window.__manipasta.mani.stato, sorgente: window.__manipasta.mani.sorgente, errore: String(window.__manipasta.mani.errore || '') }));
      controlla('il riconoscimento si accende', stato.stato === 'pronta' && stato.sorgente === 'fotocamera', `${stato.stato} ${stato.errore}`);
      let viste = null;
      for (let giro = 0; giro < 150; giro++) {
        viste = await pagina.evaluate(() => {
          const g = window.__manipasta;
          g.passo(1 / 30);
          return g.mani.mani.filter((m) => m.visibile).map((m) => ({
            palmo: m.palmo.toArray().map((v) => +v.toFixed(3)),
            lontana: +m.palmo.distanceTo(g.testa.oggetto.position).toFixed(3),
            pizzico: m.pizzicoAttivo,
          }));
        });
        if (viste.length >= 2 && giro > 20) break;
        await new Promise((ok) => setTimeout(ok, 40));
      }
      controlla('vede le mani del video', viste.length >= 1, JSON.stringify(viste));
      controlla('a una distanza da braccio', viste.every((m) => m.lontana > 0.15 && m.lontana < 1.2), viste.map((m) => `${m.lontana} m`).join(', '));
      await foto(pagina, '10-mani-vere');
      controlla('nessun errore in pagina', errori.length === 0, errori.slice(0, 3).join(' | '));
    } finally {
      await conVideo.close();
    }
  }
} catch (e) {
  rosse++;
  console.error(e);
} finally {
  await browser.close();
  server?.close();
}

console.log(rosse ? `\n${rosse} cose non tornano.` : '\nTutto torna.');
process.exit(rosse ? 1 : 0);
