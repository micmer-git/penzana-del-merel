// Mani in pasta — le tele dei condimenti: per ogni tipo un colore e un rilievo (la
// mappa delle normali), al massimo 256×256, dipinti a macchina con un seme fisso.
// Qui dentro non c'è niente che si crei all'importazione: le tele nascono quando
// ingredienti.js le chiede, perché in Node (i test) un `document` non c'è.
//
// Le coordinate dei pittori sono quelle delle UV: u verso destra, v verso l'alto.

import { creaRumore } from './trame.js';

const TAU = Math.PI * 2;
const mescola = (a, b, t) => a + (b - a) * t;
const stringi = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const scalino = (a, b, x) => {
  const t = stringi((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function tela(n) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return c;
}

/**
 * Rumore su una grata che si ripete con due periodi diversi (al più 64 celle): serve
 * per le fibre, lunghe da una parte e fitte dall'altra, che devono chiudersi ai bordi.
 */
function creaGrata(seme) {
  const caso = creaRumore(seme).caso;
  const T = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) T[i] = caso();
  return (x, y, px, py) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
    const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const a = T[y0 * 64 + x0], b = T[y0 * 64 + x1], c = T[y1 * 64 + x0], d = T[y1 * 64 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

/**
 * Celle di Voronoi che si ripetono ai bordi: `n` celle per lato. La funzione che torna
 * riempie `o` con la distanza dal seme più vicino (d1), dal secondo (d2) e con il
 * numero a caso della cella (id). Le distanze sono in celle.
 */
function creaCelle(seme, n) {
  const caso = creaRumore(seme).caso;
  const px = new Float32Array(n * n), py = new Float32Array(n * n), id = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { px[i] = caso(); py[i] = caso(); id[i] = caso(); }
  return (u, v, o) => {
    const x = u * n, y = v * n;
    const xi = Math.floor(x), yi = Math.floor(y);
    let d1 = 99, d2 = 99, chi = 0;
    for (let j = -1; j <= 1; j++) {
      const cy = yi + j, ry = ((cy % n) + n) % n;
      for (let i = -1; i <= 1; i++) {
        const cx = xi + i, k = ry * n + (((cx % n) + n) % n);
        const dx = cx + px[k] - x, dy = cy + py[k] - y;
        const d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; chi = id[k]; } else if (d < d2) d2 = d;
      }
    }
    o.d1 = Math.sqrt(d1); o.d2 = Math.sqrt(d2); o.id = chi;
  };
}

/**
 * Dipinge colore e altezza insieme: `fn(u, v, px)` scrive r, g, b (0..255) e in px[3]
 * l'altezza (0..1). Torna la tela del colore e quella delle normali ricavate
 * dall'altezza: `forza` è quanti pixel è alto il rilievo pieno, `ripete` dice se i
 * bordi si richiudono (una piastrella) o no (un disegno intero). Con `lucido` il
 * pittore scrive in px[4] anche quanto è asciutto quel punto (1 = ruvido pieno,
 * verso 0 = bagnato) e torna una terza tela, da usare come mappa del ruvido.
 */
function dipingi(n, fn, { forza = 2, ripete = true, lucido = false } = {}) {
  const colore = tela(n), rilievo = tela(n);
  const ctxC = colore.getContext('2d'), ctxR = rilievo.getContext('2d');
  const imgC = ctxC.createImageData(n, n), imgR = ctxR.createImageData(n, n);
  const telaL = lucido ? tela(n) : null;
  const ctxL = telaL && telaL.getContext('2d');
  const imgL = ctxL && ctxL.createImageData(n, n);
  const alt = new Float32Array(n * n);
  const px = [0, 0, 0, 0.5, 1];
  for (let y = 0, k = 0; y < n; y++) {
    const v = 1 - (y + 0.5) / n;
    for (let x = 0; x < n; x++, k += 4) {
      px[3] = 0.5; px[4] = 1;
      fn((x + 0.5) / n, v, px);
      imgC.data[k] = px[0]; imgC.data[k + 1] = px[1]; imgC.data[k + 2] = px[2]; imgC.data[k + 3] = 255;
      alt[k >> 2] = px[3];
      if (imgL) { imgL.data[k] = imgL.data[k + 1] = imgL.data[k + 2] = stringi(px[4]) * 255; imgL.data[k + 3] = 255; }
    }
  }
  const dove = ripete ? (i) => (i + n) % n : (i) => Math.min(n - 1, Math.max(0, i));
  for (let y = 0, k = 0; y < n; y++) {
    const su = dove(y - 1) * n, giu = dove(y + 1) * n;
    for (let x = 0; x < n; x++, k += 4) {
      const du = (alt[y * n + dove(x + 1)] - alt[y * n + dove(x - 1)]) * 0.5 * forza;
      const dv = (alt[su + x] - alt[giu + x]) * 0.5 * forza; // la riga sopra ha v più grande
      const l = 1 / Math.hypot(du, dv, 1);
      imgR.data[k] = (-du * l * 0.5 + 0.5) * 255;
      imgR.data[k + 1] = (-dv * l * 0.5 + 0.5) * 255;
      imgR.data[k + 2] = (l * 0.5 + 0.5) * 255;
      imgR.data[k + 3] = 255;
    }
  }
  ctxC.putImageData(imgC, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  if (ctxL) ctxL.putImageData(imgL, 0, 0);
  return telaL ? { colore, rilievo, lucido: telaL } : { colore, rilievo };
}

// ---------------------------------------------------------------- le forme che servono anche alla geometria

/** La mezza larghezza di una foglia di basilico lungo la costa: t = 0 al picciolo, 1 in punta. Massimo 1. */
export function profiloFoglia(t) {
  const x = stringi(t);
  return Math.pow(x, 0.5) * Math.pow(1 - x, 0.68) / 0.4472;
}

/** Una spezzata per punti [x, y] con x crescente. */
function spezzata(punti, x) {
  if (x <= punti[0][0]) return punti[0][1];
  for (let i = 0; i < punti.length - 1; i++) {
    const a = punti[i], b = punti[i + 1];
    if (x <= b[0]) return mescola(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
  }
  return punti[punti.length - 1][1];
}

/**
 * La fetta di champignon, in unità di mezzo cappello: x da −1 a 1, y da −1,02 (il piede
 * del gambo) a 0,82 (la cima). `FUNGO.uv(x, y)` dice dove sta quel punto nella tela.
 */
export const FUNGO = {
  cima: 0.82,
  piede: -1.02,
  cuore: [0, 0.15],
  uv: (x, y) => [0.5 + x * 0.47, 0.5 + (y + 0.1) * 0.5],
  /** La linea sotto il cappello, dove finiscono le lamelle (ax = |x|). */
  sotto: (ax) => spezzata([[0.3, -0.22], [0.34, -0.2], [0.48, -0.14], [0.7, -0.2], [0.9, -0.27], [1, -0.27]], ax),
  /** Il contorno: 32 punti in senso orario partendo dalla cima. */
  contorno() {
    const destra = [];
    for (let i = 1; i <= 6; i++) {
      const a = (90 - i * 15) * Math.PI / 180;
      destra.push([Math.cos(a), 0.82 * Math.sin(a)]);
    }
    destra.push([0.99, -0.13], [0.9, -0.27], [0.7, -0.2], [0.48, -0.14], [0.34, -0.2],
      [0.3, -0.5], [0.31, -0.78], [0.29, -0.93], [0.18, -1.0]);
    const giro = [[0, 0.82], ...destra, [0, -1.02]];
    for (let i = destra.length - 1; i >= 0; i--) giro.push([-destra[i][0], destra[i][1]]);
    return giro;
  },
};

/**
 * Lo spicchio di carciofo: quanto è grosso lungo l'asse (t = 0 al torsolo, 1 in punta), da 0 a 1,
 * e le due metà della sua tela: a sinistra le brattee di fuori, a destra la faccia tagliata.
 */
export const CARCIOFO = {
  profilo: (t) => spezzata([[0, 0.62], [0.06, 0.86], [0.18, 1], [0.36, 0.97], [0.54, 0.82], [0.72, 0.58], [0.88, 0.3], [1, 0.08]], stringi(t)),
  /** La forma di una brattea: mezza larghezza (0..1) a `cy` della sua lunghezza. */
  brattea: (cy) => Math.pow(Math.max(0, 1 - cy * cy), 0.7),
};

// ---------------------------------------------------------------- i pittori

/**
 * Fior di latte strappato: bianco appena crema, coi fili della pasta filata per il
 * lungo (lungo u) a fasci, i solchi fra un filo e l'altro più gialli di siero, la
 * grana fine della cagliata e qualche occhio. È bagnato a chiazze: dove c'è il velo di
 * latte (e in fondo ai solchi) luccica, altrove è asciutto e opaco.
 */
function mozzarella(n) {
  const g = creaGrata(301), r = creaRumore(302);
  const occhi = creaCelle(303, 8);
  const o = { d1: 0, d2: 0, id: 0 };
  return dipingi(n, (u, v, px) => {
    const vv = v + (r.strati(u, v, 3, 2) - 0.5) * 0.14; // i fili non sono dritti
    const fascio = g(u * 2 + 0.5, vv * 9, 2, 9);
    const filo = g(u * 4, vv * 30, 4, 30);
    const fino = g(u * 8 + 3, vv * 64, 8, 64);
    const grana = r(u * 110, v * 110, 110);
    const nuvola = r.strati(u + 0.3, v + 0.6, 4, 3);
    const velo = scalino(0.44, 0.6, r.strati(u + 0.9, v + 0.15, 3, 3));
    let h = fascio * 0.42 + filo * 0.36 + fino * 0.22;
    const solco = 1 - scalino(0.3, 0.52, h);
    occhi(u, v, o);
    const occhio = o.id < 0.3 ? 1 - scalino(0.05, 0.12, o.d1) : 0;
    const l = 0.965 + 0.05 * grana;
    let R = mescola(247, 241, nuvola * 0.5) * l, G = mescola(248, 241, nuvola * 0.5) * l, B = mescola(247, 235, nuvola * 0.5) * l;
    const giallo = Math.min(1, solco * 0.7 + occhio);
    R = mescola(R, 233, giallo); G = mescola(G, 229, giallo); B = mescola(B, 210, giallo);
    px[0] = R; px[1] = G; px[2] = B;
    h = mescola(h, 0.5, velo * 0.45); // il velo riempie i solchi
    px[3] = 0.5 + (h - 0.5) * 0.9 + (grana - 0.5) * 0.12 * (1 - velo) - occhio * 0.3;
    px[4] = Math.min(mescola(1, 0.32, velo), mescola(1, 0.45, solco)) * (0.9 + 0.1 * grana);
  }, { forza: 3, lucido: true });
}

/**
 * La foglia di basilico svolta in un rettangolo: u dal picciolo alla punta, v da un
 * orlo all'altro. La metà alta della tela è la pagina di sopra (verde pieno, le vene
 * sono solchi e fra una vena e l'altra la lamina si gonfia), la metà bassa è il
 * rovescio (più chiaro, opaco, con le vene in rilievo).
 */
function basilico(n) {
  const r = creaRumore(307);
  const maglie = creaCelle(308, 22);
  const o = { d1: 0, d2: 0, id: 0 };
  return dipingi(n, (u, v, px) => {
    const sopra = v >= 0.5;
    const s = stringi((((sopra ? v - 0.5 : v) * 2 - 0.5) * 2) / 0.92, -1, 1);
    const as = Math.abs(s);
    const z = as * profiloFoglia(u) * 0.34; // quanto si è lontani dalla costa, in lunghezze di foglia
    // le vene secondarie partono dalla costa e piegano verso la punta
    const q = u - z * 0.7 - z * z * 4.4;
    const passo = 0.152;
    const kk = Math.max(-0.4, (q - 0.085) / passo);
    const fr = kk - Math.floor(kk);
    const d = Math.min(fr, 1 - fr) * passo;
    const sv = 0.0036 * (1 - 0.6 * as) + 0.001;
    const vena = Math.exp(-(d * d) / (sv * sv)) * (1 - scalino(0.82, 1, as)) * scalino(-0.4, 0, kk);
    const sc = 0.011 * (1 - 0.8 * u) + 0.0016;
    const costa = Math.exp(-(z * z) / (sc * sc));
    const cuscino = Math.pow(Math.sin(Math.PI * fr), 0.6) * scalino(0.02, 0.28, as) * (1 - scalino(0.75, 1, as)) * scalino(0, 0.08, u) * (1 - scalino(0.88, 1, u));
    maglie(u, (sopra ? v - 0.5 : v) * 2, o);
    const rete = (1 - scalino(0, 0.1, o.d2 - o.d1)) * (1 - vena) * (1 - costa);
    const fine = r(u * 64 + 3, v * 128 + 7, 128);
    const macchia = r.strati(u, v, 5, 3);
    const nerv = Math.max(vena * 0.42, costa * 0.8);
    if (sopra) {
      const l = 0.78 + 0.3 * macchia + 0.14 * cuscino;
      px[0] = mescola(30 * l, 112, nerv) + rete * 5;
      px[1] = mescola(96 * l, 160, nerv) + rete * 8;
      px[2] = mescola(24 * l, 66, nerv);
      px[3] = 0.42 + 0.46 * cuscino - 0.22 * vena - 0.4 * costa - 0.06 * rete + (fine - 0.5) * 0.04;
    } else {
      const l = 0.9 + 0.18 * macchia;
      px[0] = mescola(98 * l, 164, nerv) + rete * 14;
      px[1] = mescola(140 * l, 192, nerv) + rete * 12;
      px[2] = mescola(72 * l, 118, nerv) + rete * 6;
      px[3] = 0.55 - 0.36 * cuscino + 0.3 * vena + 0.44 * costa + 0.1 * rete + (fine - 0.5) * 0.08;
    }
  }, { forza: 7, ripete: false });
}

/**
 * L'impasto di un salame affettato, da ripetere: un mosaico di carne magra di toni
 * diversi, i lardelli spigolosi (grossi, medi e minuti), qualche grano di pepe.
 * `grana`, `medi`, `minuti` sono quante celle per lato: meno celle, pezzi più grossi.
 */
function impastoSalame(n, { seme, grana, medi, minuti, lardo, pepe, magro, chiaro, grasso }) {
  const A = creaCelle(seme, grana), B = creaCelle(seme + 1, medi), C = creaCelle(seme + 2, minuti), P = creaCelle(seme + 3, 5);
  const r = creaRumore(seme + 4);
  const o = { d1: 0, d2: 0, id: 0 };
  return dipingi(n, (u, v, px) => {
    const sformato = r.strati(u, v, 28, 2) - 0.5;
    const nuvola = r.strati(u + 0.4, v + 0.1, 5, 3);
    const fine = r(u * 120, v * 120, 120);
    A(u, v, o);
    const tonoA = o.id;
    let gr = o.id < lardo ? scalino(0.05, 0.22, o.d2 - o.d1 + sformato * 0.3) * (1 - scalino(0.42, 0.6, o.d1 + sformato * 0.2)) : 0;
    const giunta = 1 - scalino(0, 0.1, o.d2 - o.d1);
    B(u, v, o);
    const tonoB = o.id;
    if (o.id < 0.22) gr = Math.max(gr, scalino(0.06, 0.24, o.d2 - o.d1 + sformato * 0.36) * (1 - scalino(0.4, 0.58, o.d1 + sformato * 0.2)));
    C(u, v, o);
    if (o.id < 0.22) gr = Math.max(gr, 1 - scalino(0.16, 0.36, o.d1 + sformato * 0.3));
    P(u, v, o);
    const pp = o.id < pepe ? 1 - scalino(0.05, 0.08, o.d1 + sformato * 0.06) : 0;
    const t = stringi(tonoA * 0.55 + tonoB * 0.3 + nuvola * 0.5 - 0.15);
    const l = 0.9 + 0.2 * fine;
    let R = mescola(magro[0], chiaro[0], t) * l, G = mescola(magro[1], chiaro[1], t) * l, B2 = mescola(magro[2], chiaro[2], t) * l;
    // fra un pezzo e l'altro la pasta è più chiara
    R = mescola(R, chiaro[0] * 1.05, giunta * 0.35); G = mescola(G, chiaro[1] * 1.3, giunta * 0.35); B2 = mescola(B2, chiaro[2] * 1.3, giunta * 0.35);
    // il grasso: avorio, un filo rosa dove tocca la carne
    const pieno = scalino(0.5, 1, gr);
    const lg = 0.94 + 0.08 * nuvola;
    R = mescola(R, mescola(grasso[0] * 0.97, grasso[0], pieno) * lg, gr);
    G = mescola(G, mescola(grasso[1] * 0.84, grasso[1], pieno) * lg, gr);
    B2 = mescola(B2, mescola(grasso[2] * 0.84, grasso[2], pieno) * lg, gr);
    px[0] = mescola(R, 34, pp); px[1] = mescola(G, 26, pp); px[2] = mescola(B2, 24, pp);
    px[3] = 0.5 + (fine - 0.5) * 0.24 * (1 - gr) - gr * 0.14 + pp * 0.3 - giunta * 0.06;
  }, { forza: 3 });
}

const salame = (n) => impastoSalame(n, {
  seme: 311, grana: 13, medi: 23, minuti: 38, lardo: 0.19, pepe: 0.1,
  magro: [80, 17, 25], chiaro: [134, 38, 46], grasso: [230, 204, 196],
});

const salamino = (n) => impastoSalame(n, {
  seme: 321, grana: 19, medi: 31, minuti: 46, lardo: 0.14, pepe: 0.03,
  magro: [118, 18, 14], chiaro: [190, 50, 28], grasso: [242, 194, 158],
});

/**
 * Prosciutto cotto: u gira (la fetta è lunga), v va da un fianco all'altro. Il grasso
 * è una riga avorio di un paio di millimetri su un fianco solo (in basso), dal confine
 * mosso; la carne è rosa a muscoli di toni diversi, con le giunte e le venature più
 * chiare del connettivo.
 */
function prosciutto(n) {
  const muscoli = creaCelle(331, 3), vene = creaCelle(334, 9);
  const g = creaGrata(332), r = creaRumore(333);
  const o = { d1: 0, d2: 0, id: 0 };
  return dipingi(n, (u, v, px) => {
    const onda = (g(u * 4, 0.5, 4, 4) - 0.5) * 0.05 + (g(u * 11, 1.5, 11, 4) - 0.5) * 0.025;
    const confine = 0.075 + onda;
    const banda = 1 - scalino(confine - 0.012, confine + 0.012, v);
    muscoli(u, v, o);
    const tono = o.id;
    const giunta = (1 - scalino(0.0, 0.05, o.d2 - o.d1 + (r(u * 30, v * 30, 30) - 0.5) * 0.04)) * (1 - banda);
    // le venature: fili chiari e storti, a tratti
    const piega = (r.strati(u, v, 3, 2) - 0.5) * 0.2;
    vene(u + piega, v - piega, o);
    const filo = (1 - scalino(0.0, 0.07, o.d2 - o.d1)) * scalino(0.35, 0.6, r.strati(u + 0.5, v + 0.3, 5, 2)) * (1 - banda);
    const nuvola = r.strati(u + 0.2, v + 0.5, 5, 3);
    const grana = r.strati(u + 0.7, v + 0.1, 36, 2);
    const t = stringi(tono * 0.6 + nuvola * 0.7 - 0.15);
    const l = 0.93 + 0.1 * grana;
    let R = mescola(210, 238, t) * l, G = mescola(110, 158, t) * l, B = mescola(128, 170, t) * l;
    const chiaro = Math.min(1, giunta * 0.34 + filo * 0.4);
    R = mescola(R, 248, chiaro); G = mescola(G, 204, chiaro); B = mescola(B, 204, chiaro);
    // il grasso: avorio, più rosa dove tocca la carne
    const vicino = scalino(confine - 0.04, confine, v);
    const lg = 0.95 + 0.06 * nuvola;
    R = mescola(R, mescola(250, 246, vicino) * lg, banda); G = mescola(G, mescola(240, 216, vicino) * lg, banda); B = mescola(B, mescola(228, 210, vicino) * lg, banda);
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = 0.5 + (grana - 0.5) * 0.3 * (1 - banda) - giunta * 0.14 + filo * 0.08 + banda * 0.06 + (nuvola - 0.5) * 0.2;
  }, { forza: 2.2 });
}

/** La fetta di champignon intera: polpa bianca, la pelle nocciola del cappello, le lamelle brune sotto. */
function funghi(n) {
  const r = creaRumore(341);
  return dipingi(n, (u, v, px) => {
    const x = (u - 0.5) / 0.47, y = (v - 0.5) / 0.5 - 0.1;
    const ax = Math.abs(x);
    const cupola = FUNGO.cima * Math.sqrt(Math.max(0, 1 - ax * ax));
    const sotto = FUNGO.sotto(ax);
    const spesse = 0.27 * Math.pow(Math.sin(Math.PI * stringi((ax - 0.31) / 0.63)), 0.75);
    const macchia = r.strati(u, v, 6, 3);
    const nuvola = r.strati(u + 0.4, v + 0.7, 3, 3);
    const fine = r(u * 100, v * 100, 100);
    const gambo = (1 - scalino(0.27, 0.37, ax)) * (1 - scalino(-0.3, -0.14, y));
    // la polpa: bianca; più bagnata e grigia in una riga sotto la pelle, nel midollo del gambo e a chiazze
    const sottoPelle = scalino(cupola - 0.2, cupola - 0.1, y) * (1 - scalino(cupola - 0.1, cupola - 0.05, y)) * scalino(-0.2, 0.1, y);
    const midollo = gambo * (1 - scalino(0.02, 0.12, ax + (r(3.3, v * 14, 16) - 0.5) * 0.08));
    const livido = scalino(0.48, 0.75, nuvola);
    const acqua = Math.min(1, livido * 0.55 + sottoPelle * 0.55 + midollo * 0.6);
    const l = 0.94 + 0.08 * macchia;
    let R = mescola(238, 212, acqua) * l, G = mescola(228, 194, acqua) * l, B = mescola(202, 162, acqua) * l;
    let h = 0.55 + (fine - 0.5) * 0.12 + (macchia - 0.5) * 0.2 - acqua * 0.08;
    // le fibre del gambo
    const fibra = r(u * 80, v * 6, 80);
    R -= gambo * fibra * 12; G -= gambo * fibra * 13; B -= gambo * fibra * 15;
    h += gambo * (fibra - 0.5) * 0.24;
    // le lamelle: un pettine bruno fra il gambo e l'orlo del cappello
    const lam = scalino(0.31, 0.35, ax) * (1 - scalino(0.9, 0.95, ax)) * (1 - scalino(sotto + spesse - 0.025, sotto + spesse + 0.015, y));
    // sopra le lamelle la polpa è rosata
    const rosa = scalino(0.31, 0.4, ax) * (1 - scalino(0.85, 0.95, ax)) * (1 - scalino(sotto + spesse, sotto + spesse + 0.09, y)) * (1 - lam);
    R = mescola(R, 226, rosa * 0.6); G = mescola(G, 196, rosa * 0.6); B = mescola(B, 172, rosa * 0.6);
    if (lam > 0) {
      const pettine = Math.sin(x * 170 + y * 20) * 0.5 + 0.5;
      const fondo = scalino(sotto + spesse * 0.15, sotto + spesse, y); // più chiare dove attaccano la polpa
      const lr = mescola(108, 172, fondo * 0.7) - pettine * 40, lv = mescola(66, 118, fondo * 0.7) - pettine * 32, lb = mescola(60, 106, fondo * 0.7) - pettine * 26;
      R = mescola(R, lr, lam); G = mescola(G, lv, lam); B = mescola(B, lb, lam);
      h = mescola(h, 0.28 + pettine * 0.34, lam);
    }
    // la pelle del cappello: una riga nocciola lungo la cupola e sull'orlo, con qualche squama più scura
    const pelle = Math.max(scalino(cupola - 0.11, cupola - 0.045, y) * scalino(-0.3, -0.12, y), scalino(0.89, 0.95, ax) * scalino(-0.34, -0.2, y));
    const squama = r.strati(u * 2 + 0.1, v * 2 + 0.4, 9, 2);
    R = mescola(R, 184 - squama * 52, pelle * 0.92); G = mescola(G, 142 - squama * 52, pelle * 0.92); B = mescola(B, 96 - squama * 44, pelle * 0.92);
    // il gambo ha la buccia chiara, appena segnata
    const buccia = gambo * scalino(0.24, 0.3, ax);
    R = mescola(R, 220, buccia * 0.65); G = mescola(G, 200, buccia * 0.65); B = mescola(B, 168, buccia * 0.65);
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = h;
  }, { forza: 2.5, ripete: false });
}

/** Oliva nera: viola quasi nero a chiazze; le grinze corrono lungo v e si vedono solo quando cuoce. */
function olive(n) {
  const g = creaGrata(351), r = creaRumore(352);
  return dipingi(n, (u, v, px) => {
    const chiazza = r.strati(u, v, 4, 3);
    const grinza = g(u * 22, v * 3, 22, 3) * 0.6 + g(u * 44, v * 6, 44, 6) * 0.4;
    const poro = r(u * 60, v * 60, 60);
    const t = scalino(0.3, 0.8, chiazza);
    px[0] = mescola(26, 58, t); px[1] = mescola(14, 26, t); px[2] = mescola(26, 44, t);
    px[3] = 0.5 + (grinza - 0.5) * 0.7 + (chiazza - 0.5) * 0.2 + (poro - 0.5) * 0.05;
  }, { forza: 3.5 });
}

/**
 * Lo spicchio di carciofo sott'olio, due metà. A sinistra (u < 0,5) la parte di fuori:
 * le brattee a embrice, quelle più vicine al torsolo sopra le altre, ognuna con le sue
 * fibre, l'orlo più scuro e l'ombra che lascia su quella sotto; u gira attorno, v va
 * dal torsolo alla punta. A destra la faccia tagliata: il cuore pieno in basso e le
 * foglie in sezione, una dentro l'altra (u dallo spigolo alla buccia).
 */
function carciofi(n) {
  const g = creaGrata(361), r = creaRumore(362);
  const PASSO = 0.19, LUNGA = 0.5, PASSO_U = 0.4, MEZZA = 0.27;
  const casoDi = (i, j) => r(i * 7.31 + 3.7, j * 5.17 + 1.3);
  return dipingi(n, (u, v, px) => {
    const fibra = g(u * 48, v * 3, 48, 3) * 0.6 + g(u * 24 + 3, v * 2, 24, 2) * 0.4;
    const nuvola = r.strati(u, v, 4, 3);
    if (u < 0.5) {
      const uu = u * 2;
      let orlo = 1, punta = 0, tono = 0.5, fuori = 9, livello = 0;
      for (let riga = -3; riga <= 5; riga++) {
        const cy = (v - riga * PASSO + 0.03 * (riga & 1)) / LUNGA;
        if (cy < 0 || cy > 1) continue;
        const sf = riga & 1 ? 0.5 : 0;
        const i0 = Math.round(uu / PASSO_U - sf);
        let dentro = -9, chi = 0;
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          const cx = (uu - (i + sf) * PASSO_U) / (MEZZA * (0.9 + 0.2 * casoDi(i, riga)));
          const e = CARCIOFO.brattea(cy) - Math.abs(cx);
          if (e > dentro) { dentro = e; chi = i; }
        }
        if (dentro > 0) { orlo = dentro; punta = cy; tono = casoDi(chi + 11, riga + 5); livello = riga; break; }
        fuori = Math.min(fuori, -dentro);
      }
      const ombra = 1 - 0.5 * (1 - scalino(0, 0.22, fuori)); // sotto l'orlo della brattea che sta sopra
      const riga = 1 - scalino(0.0, 0.07, orlo);
      const versoPunta = scalino(0.55, 1, punta);
      const l = (0.86 + 0.18 * fibra) * (0.9 + 0.2 * tono) * ombra;
      let R = mescola(148, 174, nuvola) * l, G = mescola(170, 190, nuvola) * l, B = mescola(100, 128, nuvola) * l;
      // verso la punta più verde scura, a volte viola
      R = mescola(R, 100 + tono * 44, versoPunta * 0.5); G = mescola(G, 122, versoPunta * 0.5); B = mescola(B, 72 + tono * 34, versoPunta * 0.5);
      R = mescola(R, 84, riga * 0.7); G = mescola(G, 88, riga * 0.7); B = mescola(B, 40, riga * 0.7);
      px[0] = R; px[1] = G; px[2] = B;
      px[3] = 0.3 + 0.4 * Math.sqrt(stringi(orlo * 2.5)) - livello * 0.03 + (fibra - 0.5) * 0.2;
      return;
    }
    const s = (u - 0.5) * 2;
    const lam = s / Math.max(0.08, CARCIOFO.profilo(v));
    const kk = lam * 5.2 + (r(v * 6 + 2.2, lam * 2 + 4.1) - 0.5) * 0.5;
    const fr = kk - Math.floor(kk);
    const cuore = 1 - scalino(0.1, 0.3, v - 0.12 * lam);
    const linea = (1 - scalino(0.0, 0.16, Math.min(fr, 1 - fr))) * (1 - cuore);
    const strato = casoDi(Math.floor(kk), 3);
    const fuoriV = scalino(0.75, 1, lam);
    const barba = (1 - scalino(0.1, 0.3, lam)) * scalino(0.2, 0.32, v) * (1 - scalino(0.6, 0.8, v)); // il fieno, vicino allo spigolo
    const l = (0.9 + 0.14 * fibra) * (0.94 + 0.12 * strato);
    let R = mescola(202, 174, fuoriV) * l, G = mescola(206, 192, fuoriV) * l, B = mescola(150, 122, fuoriV) * l;
    R = mescola(R, 220, cuore * 0.6); G = mescola(G, 216, cuore * 0.6); B = mescola(B, 166, cuore * 0.6);
    R = mescola(R, 232, barba * 0.5 * fibra); G = mescola(G, 220, barba * 0.5 * fibra); B = mescola(B, 164, barba * 0.5 * fibra);
    R = mescola(R, 120, linea * 0.75); G = mescola(G, 124, linea * 0.75); B = mescola(B, 62, linea * 0.75);
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = 0.55 - linea * 0.35 + (fibra - 0.5) * 0.2 + cuore * 0.05;
  }, { forza: 3, ripete: false });
}

/** Tonno sott'olio: fibre fitte rosa-beige (lungo u), a fasci, con qualche tratto di muscolo più scuro. */
function tonno(n) {
  const g = creaGrata(365), r = creaRumore(366);
  return dipingi(n, (u, v, px) => {
    const piega = (r.strati(u, v, 3, 2) - 0.5) * 0.12;
    const fascio = g(u * 2, (v + piega) * 9, 2, 9);
    const fibra = g(u * 5 + 1, (v + piega) * 38, 5, 38) * 0.6 + g(u * 9, (v + piega) * 62, 9, 62) * 0.4;
    const fine = r(u * 110, v * 110, 110);
    const scuro = scalino(0.62, 0.86, r.strati(u * 0.5 + 0.2, v + 0.6, 4, 3)); // il muscolo rosso, a tratti
    const solco = 1 - scalino(0, 0.16, Math.abs(fascio - 0.5) * 2); // fra due fasci
    const l = 0.82 + 0.3 * fibra + 0.05 * (fine - 0.5);
    let R = mescola(210, 186, fascio) * l, G = mescola(174, 146, fascio) * l, B = mescola(176, 150, fascio) * l;
    R = mescola(R, 146, scuro * 0.5); G = mescola(G, 94, scuro * 0.5); B = mescola(B, 98, scuro * 0.5);
    R -= solco * 40; G -= solco * 42; B -= solco * 38;
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = 0.5 + (fibra - 0.5) * 0.7 - solco * 0.35 + (fine - 0.5) * 0.1;
  }, { forza: 3.5 });
}

/**
 * Il filetto d'acciuga: u dalla testa alla coda. La metà alta della tela è la carne
 * (bruna, col solco scuro della lisca e le fibre appena oblique), la metà bassa è la
 * pelle: argento, il dorso blu scuro, a tratti consumata.
 */
function acciughe(n) {
  const r = creaRumore(382), g = creaGrata(383);
  return dipingi(n, (u, v, px) => {
    const sopra = v >= 0.5;
    const s = stringi(((sopra ? v - 0.5 : v) * 2 - 0.04) / 0.92);
    const c = Math.abs(s - 0.5) * 2; // 0 sulla lisca, 1 agli orli
    const macchia = r.strati(u, v, 6, 3);
    const carne = (out) => {
      const lisca = 1 - scalino(0.02, 0.1, c + (r(u * 40, 2.2, 40) - 0.5) * 0.05);
      const fibra = g(u * 34 - c * 3, s * 5, 64, 8);
      const l = 0.78 + 0.34 * macchia + 0.12 * (fibra - 0.5);
      const orlo = scalino(0.5, 1, c);
      out[0] = mescola(mescola(124, 98, orlo), 62, lisca * 0.8) * l;
      out[1] = mescola(mescola(54, 42, orlo), 24, lisca * 0.8) * l;
      out[2] = mescola(mescola(46, 38, orlo), 24, lisca * 0.8) * l;
      out[3] = 0.5 - lisca * 0.3 + (fibra - 0.5) * 0.22 + (macchia - 0.5) * 0.2;
    };
    if (sopra) {
      carne(px);
    } else {
      const dorso = scalino(0.5, 0.95, s), ventre = scalino(0.5, 0.05, s);
      const squama = Math.sin((u * 46 + s * 9) * TAU) * Math.sin((u * 46 - s * 9) * TAU);
      const lampo = 0.9 + 0.06 * squama + 0.2 * (macchia - 0.5);
      let R = mescola(mescola(128, 36, dorso), 178, ventre * 0.8) * lampo;
      let G = mescola(mescola(150, 52, dorso), 194, ventre * 0.8) * lampo;
      let B = mescola(mescola(176, 84, dorso), 212, ventre * 0.8) * lampo;
      // dove la pelle se n'è andata si vede la carne
      const via = scalino(0.68, 0.78, r.strati(u * 0.7 + 0.2, v * 2 + 0.4, 6, 3));
      if (via > 0) {
        carne(px);
        R = mescola(R, px[0], via); G = mescola(G, px[1], via); B = mescola(B, px[2], via);
      }
      px[0] = R; px[1] = G; px[2] = B;
      px[3] = 0.5 + squama * 0.06 * (1 - via) - via * 0.15 + (macchia - 0.5) * 0.15;
    }
  }, { forza: 2.5, ripete: false });
}

/**
 * Il ciliegino tagliato a metà. La faccia tagliata è un disco grande in mezzo alla
 * tela (raggio 0,47): la parete di polpa, il setto col torsolo chiaro, le due logge
 * col gel e i semi. Tutto il resto (gli angoli) è la buccia: la cupola ne usa un
 * tondo piccolo attorno a (0,07 0,07), con le righe che scendono dal picciolo.
 */
function pomodorini(n) {
  const r = creaRumore(371), g = creaGrata(372);
  const semi = [];
  for (const lato of [-1, 1]) {
    const quanti = 6 + Math.floor(r.caso() * 2);
    for (let i = 0; i < quanti; i++) {
      const a = (0.1 + 0.8 * (i + 0.5 + (r.caso() - 0.5) * 0.6) / quanti) * Math.PI;
      const d = 0.3 + r.caso() * 0.22;
      const x = -Math.cos(a) * d * 1.15, y = lato * (0.15 + Math.sin(a) * d * 0.8);
      const verso = Math.atan2(y - lato * 0.05, x) + (r.caso() - 0.5) * 0.7;
      semi.push({ x, y, c: Math.cos(verso), s: Math.sin(verso), k: 0.8 + r.caso() * 0.35 });
    }
  }
  return dipingi(n, (u, v, px) => {
    const x = (u - 0.5) / 0.47, y = (v - 0.5) / 0.47;
    const rr = Math.hypot(x, y), th = Math.atan2(y, x);
    const fine = r(u * 90, v * 90, 90);
    if (rr > 1.03) {
      // la buccia: rosso pieno, con le righe chiare che scendono dal picciolo
      const bx = u - 0.07, by = v - 0.07;
      const giro = Math.atan2(by, bx) / TAU + 0.5, dal = Math.hypot(bx, by) / 0.06;
      const riga = g(giro * 24, dal * 2, 24, 8) * 0.6 + g(giro * 48, dal * 3, 48, 8) * 0.4;
      const nuvola = r.strati(u * 4, v * 4, 4, 2);
      px[0] = 204 + 24 * nuvola + riga * 6; px[1] = 22 + 16 * nuvola + riga * 8; px[2] = 16 + 8 * nuvola;
      px[3] = 0.5 + (riga - 0.5) * 0.6 + (nuvola - 0.5) * 0.3;
      return;
    }
    const mosso = (r(Math.cos(th) * 2 + 4.4, Math.sin(th) * 2 + 9.1) - 0.5) * 2;
    const parete = 0.78 + 0.045 * mosso;
    // il setto: storto, stretto verso le pareti e gonfio nel mezzo, dove c'è il torsolo
    const storto = (r(x * 2 + 5.5, 7.5) - 0.5) * 0.14;
    const setto = 0.04 + 0.13 * Math.exp(-(x * x) / 0.1) + 0.03 * (r(x * 5 + 1.5, 2.5) - 0.5);
    const mPar = scalino(parete - 0.03, parete + 0.025, rr);
    const mSet = 1 - scalino(setto - 0.015, setto + 0.035, Math.abs(y - storto));
    const carne = Math.max(mPar, mSet);
    const torsolo = (1 - scalino(0.02, 0.2, Math.hypot(x * 0.75, y - storto))) * mSet;
    let seme = 0, alone = 0, cima = 0;
    for (const q of semi) {
      const dx = x - q.x, dy = y - q.y;
      const a = (dx * q.c + dy * q.s) / (0.072 * q.k), b = (-dx * q.s + dy * q.c) / (0.04 * q.k);
      const e = Math.hypot(a, b);
      if (e < 2.4) {
        const dentro = 1 - scalino(0.75, 1.0, e);
        if (dentro > seme) { seme = dentro; cima = 1 - scalino(0, 0.9, e); }
        alone = Math.max(alone, 1 - scalino(1, 2.4, e));
      }
    }
    const fuori = scalino(0.5, 0.97, rr);
    const vena = r(Math.cos(th) * 8 + 2.2, Math.sin(th) * 8 + 6.1); // i raggi della polpa nella parete
    let R = mescola(226, 206, fuori), G = mescola(64, 30, fuori) + vena * 16 * fuori, B = mescola(52, 26, fuori);
    R = mescola(R, 230, mSet * 0.35); G = mescola(G, 92, mSet * 0.35); B = mescola(B, 78, mSet * 0.35);
    R = mescola(R, 238, torsolo * 0.6); G = mescola(G, 160, torsolo * 0.6); B = mescola(B, 130, torsolo * 0.6);
    // il gel delle logge: rosso bagnato, più dorato attorno ai semi
    const gr = mescola(178, 198, alone), gg = mescola(40, 116, alone), gb = mescola(18, 38, alone);
    R = mescola(gr, R, carne); G = mescola(gg, G, carne); B = mescola(gb, B, carne);
    const sm = seme * (1 - carne);
    R = mescola(R, mescola(206, 236, cima), sm); G = mescola(G, mescola(160, 204, cima), sm); B = mescola(B, mescola(92, 140, cima), sm);
    // la buccia in sezione: un filo rosso scuro
    const buccia = scalino(0.945, 0.985, rr);
    R = mescola(R, 160, buccia); G = mescola(G, 14, buccia); B = mescola(B, 12, buccia);
    const l = 0.95 + 0.1 * fine;
    px[0] = R * l; px[1] = G * l; px[2] = B * l;
    px[3] = 0.34 + carne * 0.3 + sm * (0.16 + 0.2 * cima) + alone * (1 - carne) * 0.08 + (fine - 0.5) * 0.05 - buccia * 0.1;
  }, { forza: 3.5, ripete: false });
}

/**
 * La fettina d'aglio, intera: u lungo lo spicchio (la radice a sinistra, la punta a
 * destra), v di traverso. Avorio, con le fibre per il lungo, l'anima (il germoglio)
 * giallo-verde nel mezzo e il callo bruno della radice.
 */
function aglio(n) {
  const g = creaGrata(391), r = creaRumore(392);
  return dipingi(n, (u, v, px) => {
    const x = (u - 0.5) / 0.47, z = (v - 0.5) / 0.47;
    const fibra = g(u * 5, v * 46, 5, 46) * 0.6 + g(u * 9 + 2, v * 23, 9, 23) * 0.4;
    const nuvola = r.strati(u + 0.2, v + 0.4, 4, 3);
    // l'anima: un fuso lungo l'asse, più largo verso la radice
    const fuso = 0.15 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x * 0.5 + 0.12) * 2, 2)), 0.8) * (1 - 0.3 * x);
    const dz = Math.abs(z + 0.03 * Math.sin(x * 3));
    const anima = fuso > 0 ? 1 - scalino(fuso * 0.55, fuso, dz) : 0;
    const orloAnima = fuso > 0 ? (1 - scalino(0, 0.035, Math.abs(dz - fuso))) : 0;
    const callo = 1 - scalino(0.0, 0.2, Math.hypot((x + 0.98) * 1.4, z));
    const l = 0.95 + 0.07 * fibra;
    let R = mescola(236, 246, nuvola) * l, G = mescola(228, 240, nuvola) * l, B = mescola(200, 218, nuvola) * l;
    R = mescola(R, 232, anima * 0.75); G = mescola(G, 226, anima * 0.75); B = mescola(B, 150, anima * 0.75);
    R = mescola(R, 196, orloAnima * 0.4); G = mescola(G, 186, orloAnima * 0.4); B = mescola(B, 130, orloAnima * 0.4);
    R = mescola(R, 176, callo * 0.8); G = mescola(G, 142, callo * 0.8); B = mescola(B, 92, callo * 0.8);
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = 0.5 + (fibra - 0.5) * 0.3 - orloAnima * 0.2 + anima * 0.06 + (nuvola - 0.5) * 0.15;
  }, { forza: 2, ripete: false });
}

/**
 * Il cappero: u gira attorno al bocciolo, v va dal picciolo alla punta. Verde oliva
 * spento a chiazze, con gli orli dei sepali che si accavallano e le grinze della salamoia.
 */
function capperi(n) {
  const g = creaGrata(395), r = creaRumore(396);
  return dipingi(n, (u, v, px) => {
    const chiazza = r.strati(u, v, 5, 3);
    const grinza = g(u * 14, v * 5, 14, 5) * 0.6 + g(u * 28 + 1, v * 9, 28, 9) * 0.4;
    const punto = r(u * 44, v * 44, 44);
    // tre sepali: l'orlo di ognuno sale storto dal picciolo alla punta
    const giro = u * 3 + v * 0.9 + (r(v * 5 + 1.7, 3.1, 8) - 0.5) * 0.25;
    const fr = giro - Math.floor(giro);
    const orlo = (1 - scalino(0, 0.06, fr)) * scalino(0.06, 0.2, v);
    const sopra = scalino(0.06, 0.4, fr) * (1 - scalino(0.6, 1, fr)); // il sepalo che sta sopra è appena gonfio
    const t = scalino(0.25, 0.8, chiazza);
    let R = mescola(92, 136, t), G = mescola(108, 142, t), B = mescola(48, 70, t);
    const chiaro = scalino(0.78, 0.95, punto) * 0.2;
    R = mescola(R, 176, chiaro); G = mescola(G, 178, chiaro); B = mescola(B, 110, chiaro);
    R = mescola(R, 58, orlo * 0.7); G = mescola(G, 66, orlo * 0.7); B = mescola(B, 28, orlo * 0.7);
    const picciolo = 1 - scalino(0.02, 0.1, v);
    R = mescola(R, 150, picciolo * 0.6); G = mescola(G, 140, picciolo * 0.6); B = mescola(B, 84, picciolo * 0.6);
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = 0.45 + (grinza - 0.5) * 0.5 + sopra * 0.12 - orlo * 0.3 + (chiazza - 0.5) * 0.2;
  }, { forza: 3 });
}

/**
 * Gorgonzola: pasta avorio, molle e granulosa, con le vene di muffa verde-azzurra che
 * corrono storte (più larghe a tratti, fino a farsi macchia) e qualche occhio.
 */
function gorgonzola(n) {
  const r = creaRumore(411);
  const occhi = creaCelle(412, 7);
  const o = { d1: 0, d2: 0, id: 0 };
  return dipingi(n, (u, v, px) => {
    const a = r.strati(u, v, 6, 3), b = r.strati(u + 0.37, v + 0.71, 7, 3);
    const grana = r(u * 100, v * 100, 100);
    // le vene seguono le linee di livello di un rumore
    const largo = 0.02 + 0.07 * scalino(0.4, 0.7, b);
    const vena = 1 - scalino(largo * 0.4, largo, Math.abs(a - 0.5));
    const macchia = scalino(0.56, 0.72, b) * scalino(0.3, 0.6, r.strati(u + 0.9, v + 0.2, 12, 2));
    const muffa = Math.min(1, vena + macchia * 0.8);
    occhi(u, v, o);
    const occhio = o.id < 0.35 ? 1 - scalino(0.06, 0.14, o.d1) : 0;
    const l = 0.95 + 0.07 * grana;
    let R = mescola(240, 232, b) * l, G = mescola(232, 222, b) * l, B = mescola(200, 180, b) * l;
    R = mescola(R, mescola(96, 56, grana), muffa * 0.85); G = mescola(G, mescola(130, 96, grana), muffa * 0.85); B = mescola(B, mescola(120, 100, grana), muffa * 0.85);
    R = mescola(R, 204, occhio * 0.5); G = mescola(G, 190, occhio * 0.5); B = mescola(B, 140, occhio * 0.5);
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = 0.5 + (grana - 0.5) * 0.25 - muffa * 0.18 - occhio * 0.3;
  }, { forza: 2.5 });
}

/** La polpa della mela: crema chiara, a grana fine, con le vene appena segnate e qualche chiazza già ossidata. */
function mele(n) {
  const g = creaGrata(401), r = creaRumore(402);
  return dipingi(n, (u, v, px) => {
    const grana = r(u * 90, v * 90, 90);
    const nuvola = r.strati(u, v, 4, 3);
    const vena = g(u * 30, v * 4, 30, 4);
    const l = 0.95 + 0.06 * grana;
    const bruno = scalino(0.6, 0.85, nuvola) * 0.25;
    let R = mescola(248, 240, vena * 0.5) * l, G = mescola(242, 230, vena * 0.5) * l, B = mescola(206, 184, vena * 0.5) * l;
    R = mescola(R, 226, bruno); G = mescola(G, 200, bruno); B = mescola(B, 140, bruno);
    px[0] = R; px[1] = G; px[2] = B;
    px[3] = 0.5 + (grana - 0.5) * 0.25 + (vena - 0.5) * 0.15;
  }, { forza: 2 });
}

const PITTORI = { mozzarella, basilico, salame, salamino, prosciutto, funghi, olive, carciofi, tonno, acciughe, pomodorini, aglio, capperi, gorgonzola, mele };

/** Le due tele di un tipo: `{ colore, rilievo }`. Si chiamano una volta sola, da `risorse()`. */
export function teleIngrediente(tipo, n = 256) {
  const pittore = PITTORI[tipo];
  if (!pittore) throw new Error(`Mani in pasta: nessuna tela per «${tipo}»`);
  return pittore(Math.min(256, n));
}
