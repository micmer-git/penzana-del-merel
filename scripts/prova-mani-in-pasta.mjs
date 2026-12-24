// Prova dal vivo di «Mani in pasta»: apre la pagina costruita in un Chrome senza
// finestra, gioca una pizza intera con due mani finte e controlla che ogni passo
// arrivi in fondo. Poi fotografa il visore a due occhi.
//
//   npm run build && node scripts/prova-mani-in-pasta.mjs [--foto cartella] [--url http://...] [--copertina file.jpg]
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
  await pagina.waitForFunction('window.__manipasta && window.__manipasta.partita', { timeout: 60000 });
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

  // 2 · pomodoro: prende il mestolo e fa una spirale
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
    let t = 0;
    while (g.partita.fase === 'sugo' && g.partita.manoMestolo === 0 && t < 30) {
      const a = t * 4.2, r = 0.118 * Math.min(1, t / 9);
      P.pizzico(0, [Math.cos(a) * r + m.x, 1.08 + 0.02 + m.y, -0.42 + Math.sin(a) * r + m.z], 1);
      g.passo(P.dt);
      t += P.dt;
    }
    P.passi(20);
    return { preso, t, fase: g.partita.fase, copertura: g.partita._copertura };
  });
  controlla('il mestolo si prende pizzicando', sugo.preso);
  controlla('il pomodoro copre il disco', sugo.fase === 'condisci', `${sugo.t.toFixed(1)} s, copertura ${(sugo.copertura * 100).toFixed(0)}%`);
  await foto(pagina, '3-pomodoro');

  // 3 · condisci: sei pezzi, a giro
  const condita = await pagina.evaluate(() => {
    const P = window.__prova, { g } = P;
    const ciotola = g.stanza.ciotole[0].position;
    const sopra = [ciotola.x, 1.08 + 0.05, ciotola.z];
    let presi = 0;
    for (let k = 0; k < 6 && g.partita.fase === 'condisci'; k++) {
      P.pizzico(0, sopra, 0);
      P.passi(3);
      P.vai(0, sopra, 0, 0.3);
      P.fermo(0, 1, 0.15);
      if (g.partita.inMano[0]) presi++;
      const a = (k / 6) * Math.PI * 2 + 0.4;
      P.vai(0, [Math.cos(a) * 0.085, 1.08 + 0.07, -0.42 + Math.sin(a) * 0.085], 1, 0.6);
      P.fermo(0, 0, 0.4);
    }
    // un pezzo lasciato sul banco non conta
    return { presi, posati: g.partita.posati.length, fase: g.partita.fase };
  });
  controlla('i pezzi si prendono dalla ciotola', condita.presi === 6, `${condita.presi}/6`);
  controlla('e finiscono sulla pizza', condita.posati === 6 && condita.fase === 'inforna', `${condita.posati}/6, fase ${condita.fase}`);
  await foto(pagina, '4-condita');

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
    P.fermo(0, 1, 5);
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
    P.fermo(0, 1, 5.2);
    const cotta = g.partita.infornata.tForno;
    P.vai(0, [0.02, 1.32, -0.58], 1, 1.2);
    P.fermo(0, 1, 0.3);
    const ripresa = g.partita.fase;
    P.vai(0, [0.02, 1.3, -0.26], 1, 1.4);
    P.fermo(0, 1, 0.9);
    g.testa.beccheggio = -0.52;
    P.passi(30);
    return { cotta, ripresa, fase: g.partita.fase, voti: g.partita.voti, pizza: g.partita.pizza.gruppo.position.toArray() };
  });
  controlla('la pizza cuoce', sfornata.cotta > 9 && sfornata.cotta < 14, `${sfornata.cotta.toFixed(1)} s di forno`);
  controlla('la pala la riprende', sfornata.ripresa === 'sforna');
  controlla('e torna sul banco con i voti', sfornata.fase === 'fine' && sfornata.voti && Math.abs(sfornata.pizza[2] - -0.42) < 0.02, JSON.stringify(sfornata.voti));
  if (sfornata.voti) {
    controlla('cottura giusta = 100', sfornata.voti.cottura === 100, `${sfornata.voti.cottura_stato}`);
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
    return { fase: g.partita.fase, meglio: localStorage.getItem('manipasta:meglio') };
  });
  controlla('il campanello fa ripartire', altra.fase === 'stendi');
  controlla('il meglio resta in memoria', !!altra.meglio, altra.meglio || '');
  controlla('nessun errore in pagina', errori.length === 0, errori.slice(0, 3).join(' | '));
  await pagina.close();

  // ------------------------------------------------------------ la Merel, guardando le ciotole
  console.log('La Merel: quattro ciotole');
  {
    const { pagina, errori } = await apri('?prova');
    const merel = await pagina.evaluate(() => {
      const g = window.__manipasta;
      g.partita.nuova('merel');
      g.passo(1 / 30);
      return { ciotole: g.stanza.ciotole.filter((c) => c.visible).map((c) => c.userData.tipo), rimasti: g.partita.rimasti };
    });
    controlla('quattro ciotole, come nel menù', merel.ciotole.join() === 'mozzarella,salame,tonno,carciofi', merel.ciotole.join());
    await foto(pagina, '7-merel');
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
