// Prova dal vivo di «Mani in pasta»: apre la pagina costruita in un Chrome senza
// finestra, gioca una pizza intera con due mani finte e controlla che ogni passo
// arrivi in fondo. Poi fotografa il visore a due occhi.
//
//   npm run build && node scripts/prova-mani-in-pasta.mjs [--foto cartella [--vicino]] [--url http://...] [--copertina file.jpg]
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
const foto = async (pagina, nome) => {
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
  await pagina.evaluate(() => {
    const g = window.__manipasta;
    const vera = g.visore.mono;
    const v = (g._vicino = g._vicino || new vera.constructor(40, vera.aspect, 0.02, 30));
    const p = g.partita.pizza.gruppo.position;
    v.position.set(p.x + 0.07, p.y + 0.22, p.z + 0.27);
    v.lookAt(p.x, p.y + 0.01, p.z);
    v.updateMatrixWorld(true);
    g.visore.mono = v;
    g.disegna = true;
    g.passo(0);
    g.passo(0);
    g.disegna = false;
    g.visore.mono = vera;
  });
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
    P.passi = (n) => {
      for (let i = 0; i < n; i++) g.passo(P.dt);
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
      }
    };
    P.fermo = (i, chiusa, secondi) => P.vai(i, g.mani.mani[i].pizzico.toArray(), chiusa, secondi);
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
  const sugo = await pagina.evaluate(() => {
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
    return { preso, altoNonCola, versato, mucchio, t, tuffi, fase: g.partita.fase, copertura: g.partita._copertura, misura: g.partita.pizza && window.__prova.misura?.() };
  });
  controlla('il mestolo si prende pizzicando', sugo.preso);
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

  // 4 · inforna
  const infornata = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    const presa = g.stanza.pala.userData.presa.toArray();
    P.pizzico(0, presa, 0);
    P.passi(4);
    P.fermo(0, 1, 0.2);
    const presaOk = g.partita.manoPala === 0;
    P.vai(0, [0.05, 1.3, -0.3], 1, 0.8);
    P.fermo(0, 1, 0.5);
    const sullaPala = g.partita.pizza.gruppo.position.toArray();
    P.vai(0, [0.02, 1.32, -0.58], 1, 1.5);
    P.fermo(0, 1, 0.3);
    const inFondo = g.partita._zPala;
    P.vai(0, [0.02, 1.32, -0.4], 1, 0.8);
    P.fermo(0, 1, 0.4);
    return { presaOk, sullaPala, inFondo, fase: g.partita.fase, pizzaZ: g.partita.pizza.gruppo.position.z };
  });
  controlla('la pala si prende', infornata.presaOk);
  controlla('la pizza sale sulla pala', Math.abs(infornata.sullaPala[2] - -0.48) < 0.12, `z ${infornata.sullaPala[2].toFixed(2)}`);
  controlla('la pala arriva in fondo al forno', infornata.inFondo < -1.15, `z ${infornata.inFondo.toFixed(2)}`);
  controlla('tirando indietro la pizza resta dentro', infornata.fase === 'cuoci' && infornata.pizzaZ < -1.05, `fase ${infornata.fase}, pizza a z ${infornata.pizzaZ.toFixed(2)}`);

  // 5 · cuoce e sforna
  await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    g.testa.beccheggio = -0.16; // si guarda nel forno
    P.fermo(0, 1, 4.2);
  });
  await foto(pagina, '5-in-forno');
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
  const sfornata = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    // a metà la riprende, la porta verso la bocca e la rimette giù: si gira
    const primaDelGiro = g.partita.infornata.lati.slice();
    P.vai(0, [0.02, 1.32, -0.58], 1, 0.9);
    P.fermo(0, 1, 0.3);
    const ripresaPerGirare = g.partita.fase;
    P.vai(0, [0.02, 1.32, -0.5], 1, 0.5);
    P.vai(0, [0.02, 1.32, -0.6], 1, 0.5);
    P.vai(0, [0.02, 1.32, -0.4], 1, 0.7);
    P.fermo(0, 1, 0.6);
    const girata = { fase: g.partita.fase, giri: g.partita.infornata.giri, giro: g.partita.pizza.gruppo.rotation.y };
    // l'altro lato recupera
    let attesa = 0;
    while (g.partita.infornata.lati[1] < 10.2 && attesa < 12) { P.fermo(0, 1, 0.2); attesa += 0.2; }
    const lati = g.partita.infornata.lati.slice();
    P.vai(0, [0.02, 1.32, -0.6], 1, 1.0);
    P.fermo(0, 1, 0.3);
    const ripresa = g.partita.fase;
    P.vai(0, [0.02, 1.3, -0.26], 1, 1.2);
    P.fermo(0, 1, 0.9);
    g.testa.beccheggio = -0.52;
    P.passi(30);
    return { primaDelGiro, ripresaPerGirare, girata, lati, ripresa, fase: g.partita.fase, voti: g.partita.voti, pizza: g.partita.pizza.gruppo.position.toArray() };
  });
  controlla('il lato verso il fuoco cuoce prima', sfornata.primaDelGiro[0] > sfornata.primaDelGiro[1] * 1.5, `${sfornata.primaDelGiro.map((v) => v.toFixed(1)).join(' e ')} s`);
  controlla('ripresa e rimessa giù, la pizza si gira', sfornata.ripresaPerGirare === 'sforna' && sfornata.girata.fase === 'cuoci' && sfornata.girata.giri === 1 && Math.abs(sfornata.girata.giro - Math.PI) < 0.01, JSON.stringify(sfornata.girata));
  controlla('girata, cuoce pari', Math.abs(sfornata.lati[0] - sfornata.lati[1]) < 2.5, `${sfornata.lati.map((v) => v.toFixed(1)).join(' e ')} s`);
  controlla('la pala la riprende', sfornata.ripresa === 'sforna');
  controlla('e torna sul banco con i voti', sfornata.fase === 'fine' && sfornata.voti && Math.abs(sfornata.pizza[2] - -0.42) < 0.02, JSON.stringify(sfornata.voti));
  if (sfornata.voti) {
    controlla('cottura pari e giusta: almeno 90', sfornata.voti.cottura >= 90, `${sfornata.voti.cottura} (${sfornata.voti.cottura_stato})`);
    controlla('una pizza fatta bene prende almeno 80', sfornata.voti.totale >= 80, `totale ${sfornata.voti.totale}`);
  }
  await foto(pagina, '6-sfornata');
  const cartello = await pagina.evaluate(() => document.querySelector('[data-cartello-titolo]').textContent);
  controlla('il cartello sullo schermo dice il voto', /\d/.test(cartello), cartello);

  // il campanello: un'altra
  const altra = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    const c = g.stanza.campanello.position;
    P.vai(0, [c.x, 1.08 + 0.07, c.z], 0, 0.6);
    P.fermo(0, 1, 0.2);
    P.passi(5);
    return { fase: g.partita.fase, ricetta: g.partita.ricetta.id, ciotole: g.stanza.ciotole.filter((x) => x.visible).map((x) => x.userData.tipo).join(), meglio: localStorage.getItem('manipasta:meglio') };
  });
  controlla('il campanello porta la comanda dopo', altra.fase === 'stendi' && altra.ricetta === 'prosciutto', `${altra.ricetta}, ciotole ${altra.ciotole}`);
  controlla('il meglio resta in memoria', !!altra.meglio, altra.meglio || '');
  controlla('nessun errore in pagina', errori.length === 0, errori.slice(0, 3).join(' | '));
  await pagina.close();

  // ------------------------------------------------------------ le ciotole, e niente che tocchi niente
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
      const imp = p.pizza.impasto;
      for (let i = 0; i < imp.raggi.length; i++) imp.raggi[i] = 0.165;
      g.mani.finta(0, { palmo: [0, 1.3, -0.3], chiusa: 0 });
      for (let i = 0; i < 4; i++) g.passo(1 / 30);
      const dopoStesa = p.fase;
      // i pezzi della ricetta sulla pizza, lasciati cadere; poi dal forno al voto
      const c0 = p.pizza.gruppo.position;
      let n = 0;
      for (const c of p.ricetta.condimenti) {
        for (const b of p.mondo.corpi.filter((k) => k.dati && k.dati.tipo === c.tipo).slice(0, c.pezzi)) {
          const a = n * 2.39996, rr = 0.025 + 0.1 * Math.sqrt(((n * 7) % 19) / 19);
          b.p[0] = c0.x + rr * Math.cos(a); b.p[2] = c0.z + rr * Math.sin(a); b.p[1] = 1.08 + 0.06 + 0.004 * n;
          b.v[0] = b.v[1] = b.v[2] = 0; b.fermo = false; b.tFermo = 0;
          n++;
        }
      }
      g.mani.nascondi?.(0);
      for (let i = 0; i < 200 && p.fase === 'condisci'; i++) g.passo(1 / 60);
      const dopoCondita = p.fase, conti = { ...p.conti };
      p._raccogli();
      p.infornata = p.infornata || { lati: [12, 12], giri: 1, tForno: 24 };
      p.infornata.lati[0] = 12; p.infornata.lati[1] = 11.5; p.infornata.giri = 1;
      p._servi();
      for (let i = 0; i < 90; i++) g.passo(1 / 30);
      return { ciotole, dopoStesa, dopoCondita, conti, voti: p.voti, sugo: p.pizza._terreno, nota: g.partita.T.bianca };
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
