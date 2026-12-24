// Mani in pasta — i materiali veri.
// Scarica superfici, oggetti, luce e mani da librerie libere (tutte CC0, tranne la
// mano che è MIT) e li porta nelle misure che servono al gioco. Si lancia a mano
// quando si cambia la scelta: il risultato sta in public/mani-in-pasta/ ed è
// versionato, il build non scarica niente.
//
//   node scripts/materiali-mani.mjs [--solo mattoni,pentola] [--cache cartella]
//
// Fonti:
//   Poly Haven   https://polyhaven.com        superfici, oggetti, ambiente di luce (CC0)
//   ambientCG    https://ambientcg.com        marmo, cartone (CC0)
//   WebXR Input Profiles (generic-hand)       la mano con le ossa (MIT)
//
// Ogni mappa esce in due misure: «grande» per il computer, «piccola» per il telefono,
// dove la memoria della scheda grafica è poca e ogni occhio ha comunque pochi pixel.
// Le normali restano in JPEG 4:4:4: il WebP dimezza il colore, e nelle normali il
// colore è la pendenza.

import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import sharp from 'sharp';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const USCITA = join(radice, 'public', 'mani-in-pasta');
const arg = (nome) => {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 ? process.argv[i + 1] : null;
};
const CACHE = arg('cache') || join(radice, 'node_modules', '.cache', 'materiali-mani');
const SOLO = arg('solo') ? new Set(arg('solo').split(',')) : null;
const AGENTE = 'asset-fetch/1.0';

/** [grande, piccola] in pixel per lato. */
const M = (colore, normale, arm) => ({ colore, normale, arm });
const MATERIALI = {
  // nome        fonte                           lato vero in metri        misure
  mattoni:    { ph: 'brick_wall_001',       metri: 3.0,  interi: true, ...M([2048, 1024], [2048, 1024], [1024, 512]) },
  intonaco:   { ph: 'painted_plaster_wall', metri: 2.0,  ...M([1024, 512], [1024, 512], [512, 256]) },
  cotto:      { ph: 'patio_tiles',          metri: 2.15, ...M([1024, 1024], [1024, 512], [512, 512]) },
  volta:      { ph: 'red_bricks_04',        metri: 2.5,  ...M([1024, 512], [1024, 512], [512, 256]) },
  pavimento:  { ph: 'brown_floor_tiles',    metri: 1.7,  ...M([1024, 512], [512, 512], [512, 256]) },
  legno:      { ph: 'oak_veneer_01',        metri: 1.83, ...M([1024, 512], [512, 512], [512, 256]) },
  legnoScuro: { ph: 'wood_table_worn',      metri: 0.55, ...M([1024, 512], [1024, 512], [512, 256]) },
  corteccia:  { ph: 'bark_brown_02',        metri: 1.0,  ...M([512, 512], [512, 512], [256, 256]) },
  brace:      { ph: 'burned_ground_01',     metri: 1.0,  ...M([512, 512], [512, 512], [256, 256]) },
  tovaglia:   { ph: 'fabric_pattern_07',    metri: 0.4,  tinta: 'col_1', ...M([512, 512], [512, 512], [256, 256]) },
  banco:      { acg: 'Marble016',           metri: 1.4,  ...M([2048, 1024], [1024, 512], [512, 256]) },
  cartone:    { acg: 'Cardboard004',        metri: 0.6,  ...M([512, 512], [512, 256], [256, 256]) },
};

/** Gli oggetti: lato delle loro mappe [grande, piccola]. */
const OGGETTI = {
  pentola:   { ph: 'brass_pot_02', lato: [1024, 512] },
  ciotola:   { ph: 'wooden_bowl_02', lato: [1024, 512] },
  cucchiaio: { ph: 'wooden_spoon', lato: [512, 256] },
  tagliere:  { ph: 'wooden_cutting_board', lato: [1024, 512] },
  lampada:   { ph: 'hanging_industrial_lamp', lato: [512, 256] },
  lume:      { ph: 'vintage_oil_lamp', lato: [512, 256] },
  brocca:    { ph: 'metal_jug', lato: [512, 256] },
  bottiglie: { ph: 'wine_bottles_01', lato: [1024, 512] },
};

const AMBIENTE = { ph: 'fireplace', ris: '1k' };
const MANO = 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles/generic-hand/';

// ------------------------------------------------------------------ attrezzi

async function prendi(url, nome) {
  const file = join(CACHE, nome);
  if (existsSync(file) && (await stat(file)).size > 0) return readFile(file);
  let ultimo;
  for (let giro = 0; giro < 4; giro++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': AGENTE }, redirect: 'follow' });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const dati = Buffer.from(await r.arrayBuffer());
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, dati);
      return dati;
    } catch (e) {
      ultimo = e;
      await new Promise((ok) => setTimeout(ok, 1500 * (giro + 1)));
    }
  }
  throw ultimo;
}
const prendiJson = async (url, nome) => JSON.parse((await prendi(url, nome)).toString('utf8'));

/** Apre uno zip in memoria: torna { nome: () => Buffer }. Solo «store» e «deflate». */
function apriZip(buf) {
  let p = buf.length - 22;
  while (p >= 0 && buf.readUInt32LE(p) !== 0x06054b50) p--;
  if (p < 0) throw new Error('zip senza indice');
  const n = buf.readUInt16LE(p + 10);
  let q = buf.readUInt32LE(p + 16);
  const voci = {};
  for (let i = 0; i < n; i++) {
    const metodo = buf.readUInt16LE(q + 10), compresso = buf.readUInt32LE(q + 20);
    const lNome = buf.readUInt16LE(q + 28), lExtra = buf.readUInt16LE(q + 30), lNota = buf.readUInt16LE(q + 32);
    const locale = buf.readUInt32LE(q + 42);
    const nome = buf.toString('utf8', q + 46, q + 46 + lNome);
    voci[nome] = () => {
      const inizio = locale + 30 + buf.readUInt16LE(locale + 26) + buf.readUInt16LE(locale + 28);
      const dati = buf.subarray(inizio, inizio + compresso);
      return metodo === 0 ? dati : inflateRawSync(dati);
    };
    q += 46 + lNome + lExtra + lNota;
  }
  return voci;
}

const scrivi = async (file, dati) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, dati);
  return dati.length;
};
const colore = (buf, lato) => sharp(buf).resize(lato, lato, { fit: 'fill', kernel: 'lanczos3' }).webp({ quality: 84, effort: 5 }).toBuffer();
const dati = (buf, lato) => sharp(buf).resize(lato, lato, { fit: 'fill', kernel: 'lanczos3' }).webp({ quality: 82, effort: 5 }).toBuffer();
const normale = (buf, lato) => sharp(buf).resize(lato, lato, { fit: 'fill', kernel: 'lanczos3' })
  .jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();

/** Scrive una mappa nelle due misure; se sono uguali ne scrive una sola. */
async function dueMisure(cartella, nome, est, fai, buf, [grande, piccola]) {
  let peso = await scrivi(join(cartella, `${nome}.${est}`), await fai(buf, grande));
  if (piccola !== grande) peso += await scrivi(join(cartella, `${nome}-p.${est}`), await fai(buf, piccola));
  return peso;
}

// ------------------------------------------------------------------ superfici

/**
 * I mattoni interi di un muro fotografato: dove stanno, in 0..1 della fotografia.
 * Servono per l'arco del forno, dove ogni concio è un mattone solo. Le fughe si
 * leggono dalla mappa dell'occlusione (canale rosso): la malta sta in un solco, ed
 * è più scura. Prima le fughe orizzontali, che danno i corsi; poi, corso per corso,
 * quelle verticali.
 */
async function mattoniInteri(arm) {
  const N = 512;
  const px = await sharp(arm).resize(N, N, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const ao = (x, y) => px[(((y % N) + N) % N * N + ((x % N) + N) % N) * 3];
  const minimi = (profilo, largo, sotto) => {
    const n = profilo.length;
    const liscio = profilo.map((v, i) => (profilo[(i - 1 + n) % n] + v + profilo[(i + 1) % n]) / 3);
    const media = liscio.reduce((a, b) => a + b) / n;
    const esito = [];
    for (let i = 0; i < n; i++) {
      if (liscio[i] > media - sotto) continue;
      let ok = true;
      for (let d = -largo; d <= largo && ok; d++) if (liscio[(i + d + n) % n] < liscio[i]) ok = false;
      if (ok && (!esito.length || i - esito[esito.length - 1] > largo)) esito.push(i);
    }
    return esito;
  };
  const righe = [];
  for (let y = 0; y < N; y++) {
    let somma = 0;
    for (let x = 0; x < N; x++) somma += ao(x, y);
    righe.push(somma / N);
  }
  const fughe = minimi(righe, 8, 6);
  const mattoni = [];
  for (let r = 0; r + 1 < fughe.length; r++) {
    const y0 = fughe[r] + 7, y1 = fughe[r + 1] - 7; // dentro il corso, via la malta
    if (y1 - y0 < 12) continue;
    const colonne = [];
    for (let x = 0; x < N; x++) {
      let somma = 0;
      for (let y = y0; y <= y1; y++) somma += ao(x, y);
      colonne.push(somma / (y1 - y0 + 1));
    }
    const giunti = minimi(colonne, 10, 8);
    for (let k = 0; k + 1 < giunti.length; k++) {
      const x0 = giunti[k] + 8, x1 = giunti[k + 1] - 8;
      // un mattone vero è lungo almeno il doppio di quanto è alto
      if (x1 - x0 < (y1 - y0) * 1.9 || x1 - x0 > (y1 - y0) * 5) continue;
      // e dentro non deve avere solchi: né una fuga sfuggita, né una crepa larga
      let buio = 255;
      for (let x = x0; x <= x1; x += 2) {
        let colonna = 0;
        for (let y = y0; y <= y1; y++) colonna += ao(x, y);
        buio = Math.min(buio, colonna / (y1 - y0 + 1));
      }
      if (buio < 205) continue;
      mattoni.push([x0 / N, y0 / N, x1 / N, y1 / N].map((v) => +v.toFixed(4)));
    }
  }
  return mattoni;
}

async function superficie(nome, m) {
  const cartella = join(USCITA, 'materiali', nome);
  const serve = Math.max(m.colore[0], m.normale[0]) > 1024 ? '2k' : '1k';
  let sorgenti;
  let fonte;
  if (m.ph) {
    const f = await prendiJson(`https://api.polyhaven.com/files/${m.ph}`, `ph/${m.ph}.json`);
    const una = async (chiave) => prendi(f[chiave][serve].jpg.url, `ph/${m.ph}_${chiave}_${serve}.jpg`);
    // le stoffe hanno più tinte (col_1, col_2…) al posto di «Diffuse»: `tinta` dice quale
    sorgenti = { colore: await una(f.Diffuse ? 'Diffuse' : m.tinta || 'col_1'), normale: await una('nor_gl'), arm: await una('arm') };
    fonte = `Poly Haven · ${m.ph} · CC0 · https://polyhaven.com/a/${m.ph}`;
  } else {
    const ris = serve.toUpperCase();
    const zip = apriZip(await prendi(`https://ambientcg.com/get?file=${m.acg}_${ris}-JPG.zip`, `acg/${m.acg}_${ris}-JPG.zip`));
    const una = (tipo) => zip[`${m.acg}_${ris}-JPG_${tipo}.jpg`]?.();
    const ruvido = una('Roughness');
    const { width, height } = await sharp(ruvido).metadata();
    const canale = async (buf, pieno) => (buf
      ? sharp(buf).resize(width, height).greyscale().raw().toBuffer()
      : Buffer.alloc(width * height, pieno));
    // ambientCG dà le mappe sciolte: qui si impacchettano come fa Poly Haven (occlusione, ruvido, metallo)
    const [ao, ru, me] = await Promise.all([canale(una('AmbientOcclusion'), 255), canale(ruvido, 128), canale(una('Metalness'), 0)]);
    const arm = Buffer.alloc(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      arm[i * 3] = ao[i];
      arm[i * 3 + 1] = ru[i];
      arm[i * 3 + 2] = me[i];
    }
    sorgenti = { colore: una('Color'), normale: una('NormalGL'), arm: await sharp(arm, { raw: { width, height, channels: 3 } }).png().toBuffer() };
    fonte = `ambientCG · ${m.acg} · CC0 · https://ambientcg.com/a/${m.acg}`;
  }
  let peso = 0;
  peso += await dueMisure(cartella, 'colore', 'webp', colore, sorgenti.colore, m.colore);
  peso += await dueMisure(cartella, 'normale', 'jpg', normale, sorgenti.normale, m.normale);
  peso += await dueMisure(cartella, 'arm', 'webp', dati, sorgenti.arm, m.arm);
  const doppia = (k) => m[k][0] !== m[k][1];
  const voce = { metri: m.metri, fonte, piccole: { colore: doppia('colore'), normale: doppia('normale'), arm: doppia('arm') } };
  if (m.interi) voce.interi = await mattoniInteri(sorgenti.arm);
  return { peso, voce };
}

// ------------------------------------------------------------------ oggetti

async function oggetto(nome, o) {
  const cartella = join(USCITA, 'oggetti', nome);
  const f = await prendiJson(`https://api.polyhaven.com/files/${o.ph}`, `ph/${o.ph}.json`);
  const g = f.gltf['1k'].gltf;
  const gltf = JSON.parse((await prendi(g.url, `ph/${o.ph}_1k.gltf`)).toString('utf8'));
  let peso = 0;
  const uri = {}; // dal nome nel gltf ai due nomi nuovi
  for (const [via, voce] of Object.entries(g.include)) {
    const buf = await prendi(voce.url, `ph/${o.ph}/${via.replace(/\//g, '_')}`);
    if (via.endsWith('.bin')) {
      peso += await scrivi(join(cartella, via), buf);
      continue;
    }
    const eNormale = /_nor_/.test(via);
    const eColore = /_diff_/.test(via);
    const corto = eNormale ? 'normale' : eColore ? 'colore' : via.replace(/^.*_(\w+)_1k\.\w+$/, '$1');
    const est = eNormale ? 'jpg' : 'webp';
    const fai = eNormale ? normale : eColore ? colore : dati;
    peso += await dueMisure(cartella, corto, est, fai, buf, o.lato);
    uri[via] = [`${corto}.${est}`, o.lato[0] !== o.lato[1] ? `${corto}-p.${est}` : `${corto}.${est}`];
  }
  for (const [k, coda] of [[0, ''], [1, '-p']]) {
    const copia = structuredClone(gltf);
    for (const im of copia.images || []) {
      if (uri[im.uri]) {
        im.mimeType = uri[im.uri][k].endsWith('.jpg') ? 'image/jpeg' : 'image/webp';
        im.uri = uri[im.uri][k];
      }
    }
    peso += await scrivi(join(cartella, `${nome}${coda}.gltf`), Buffer.from(JSON.stringify(copia)));
  }
  const triangoli = (gltf.accessors || []).length ? gltf.meshes.reduce((n, me) => n + me.primitives.reduce((k, p) => k + (gltf.accessors[p.indices]?.count || 0) / 3, 0), 0) : 0;
  return { peso, voce: { fonte: `Poly Haven · ${o.ph} · CC0 · https://polyhaven.com/a/${o.ph}`, triangoli: Math.round(triangoli) } };
}

// ------------------------------------------------------------------ via

const vuoi = (nome) => !SOLO || SOLO.has(nome);
const elencoFile = join(USCITA, 'materiali', 'elenco.json');
const elenco = existsSync(elencoFile) ? JSON.parse(await readFile(elencoFile, 'utf8')) : { superfici: {}, oggetti: {} };
let totale = 0;
const riga = (cosa, nome, peso, nota = '') => console.log(`  ${cosa.padEnd(9)} ${nome.padEnd(12)} ${(peso / 1024).toFixed(0).padStart(6)} KB  ${nota}`);

for (const [nome, m] of Object.entries(MATERIALI)) {
  if (!vuoi(nome)) continue;
  const { peso, voce } = await superficie(nome, m);
  elenco.superfici[nome] = voce;
  totale += peso;
  riga('superficie', nome, peso, m.ph || m.acg);
}
for (const [nome, o] of Object.entries(OGGETTI)) {
  if (!vuoi(nome)) continue;
  const { peso, voce } = await oggetto(nome, o);
  elenco.oggetti[nome] = voce;
  totale += peso;
  riga('oggetto', nome, peso, `${o.ph}, ${voce.triangoli} triangoli`);
}
if (vuoi('ambiente')) {
  const f = await prendiJson(`https://api.polyhaven.com/files/${AMBIENTE.ph}`, `ph/${AMBIENTE.ph}.json`);
  const hdr = await prendi(f.hdri[AMBIENTE.ris].hdr.url, `ph/${AMBIENTE.ph}_${AMBIENTE.ris}.hdr`);
  const peso = await scrivi(join(USCITA, 'luce', 'ambiente.hdr'), hdr);
  elenco.ambiente = { fonte: `Poly Haven · ${AMBIENTE.ph} · CC0 · https://polyhaven.com/a/${AMBIENTE.ph}` };
  totale += peso;
  riga('luce', 'ambiente', peso, AMBIENTE.ph);
}
if (vuoi('mani')) {
  for (const [lato, nome] of [['left', 'sinistra'], ['right', 'destra']]) {
    const glb = await prendi(`${MANO}${lato}.glb`, `mano/${lato}.glb`);
    const peso = await scrivi(join(USCITA, 'mani', `${nome}.glb`), glb);
    totale += peso;
    riga('mano', nome, peso);
  }
  elenco.mani = { fonte: 'WebXR Input Profiles · generic-hand · MIT · https://github.com/immersive-web/webxr-input-profiles' };
}
await scrivi(elencoFile, Buffer.from(`${JSON.stringify(elenco, null, 1)}\n`));
console.log(`\n${(totale / 1024 / 1024).toFixed(1)} MB scritti in public/mani-in-pasta/ (le due misure insieme).`);
