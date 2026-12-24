// Mani in pasta — i condimenti veri. Ogni tipo ha qualche forma diversa, costruita a
// macchina con un seme fisso (niente è lasciato al caso: ogni partita vede gli stessi
// pezzi), una tela sua (trame-ingredienti.js) e una seconda forma, quella cotta, che
// il forno fa affiorare a poco a poco: la mozzarella si affloscia, il salame fa la
// coppetta, il basilico si accartoccia.
//
// Le misure sono in metri, +Y è in alto. L'origine di ogni geometria è il centro
// della scatola che contiene il pezzo crudo, appoggiato sul tavolo: chi lo posa deve
// alzarlo di `fisica.mezzoAlto`. La forma cotta poggia sullo stesso piano.
//
// All'importazione non si crea niente che abbia bisogno di una pagina: l'elenco
// INGREDIENTI si legge anche in Node. Geometrie, tele e materiali nascono alla prima
// `risorse(tipo)`.

import * as THREE from 'three';
import { creaRumore, trama, tramaRilievo } from './trame.js';
import { teleIngrediente, profiloFoglia, FUNGO, CARCIOFO } from './trame-ingredienti.js';

// ---------------------------------------------------------------- l'elenco

/**
 * I condimenti del menù. `forma` dice come cade e come rotola il pezzo, `massa` è in
 * chili, `rimbalzo` e `attrito` vanno da 0 a 1, `fonde` è dei formaggi che la pizza
 * cotta si disegna da sé, `suono` è il rumore che fa quando tocca.
 */
export const INGREDIENTI = {
  mozzarella: { nome: { it: 'mozzarella', en: 'mozzarella' }, forma: 'grumo', varianti: 4, massa: 0.012, rimbalzo: 0.12, attrito: 0.9, fonde: true, suono: 'molle' },
  basilico: { nome: { it: 'basilico', en: 'basil' }, forma: 'foglia', varianti: 4, massa: 0.0004, rimbalzo: 0.02, attrito: 0.7, fonde: false, suono: 'foglia' },
  salame: { nome: { it: 'salame', en: 'salami' }, forma: 'disco', varianti: 4, massa: 0.003, rimbalzo: 0.08, attrito: 0.8, fonde: false, suono: 'molle' },
  salamino: { nome: { it: 'salamino piccante', en: 'spicy salami' }, forma: 'disco', varianti: 3, massa: 0.0018, rimbalzo: 0.1, attrito: 0.75, fonde: false, suono: 'molle' },
  prosciutto: { nome: { it: 'prosciutto cotto', en: 'cooked ham' }, forma: 'foglia', varianti: 4, massa: 0.006, rimbalzo: 0.03, attrito: 0.9, fonde: false, suono: 'molle' },
  funghi: { nome: { it: 'funghi', en: 'mushrooms' }, forma: 'disco', varianti: 4, massa: 0.0025, rimbalzo: 0.12, attrito: 0.7, fonde: false, suono: 'secco' },
  olive: { nome: { it: 'olive', en: 'olives' }, forma: 'sfera', varianti: 3, massa: 0.0035, rimbalzo: 0.35, attrito: 0.45, fonde: false, suono: 'secco' },
  carciofi: { nome: { it: 'carciofi', en: 'artichokes' }, forma: 'grumo', varianti: 3, massa: 0.009, rimbalzo: 0.08, attrito: 0.85, fonde: false, suono: 'molle' },
  tonno: { nome: { it: 'tonno', en: 'tuna' }, forma: 'grumo', varianti: 3, massa: 0.006, rimbalzo: 0.05, attrito: 0.9, fonde: false, suono: 'molle' },
  acciughe: { nome: { it: 'acciughe', en: 'anchovies' }, forma: 'filetto', varianti: 3, massa: 0.003, rimbalzo: 0.04, attrito: 0.85, fonde: false, suono: 'molle' },
  pomodorini: { nome: { it: 'pomodorini', en: 'cherry tomatoes' }, forma: 'grumo', varianti: 4, massa: 0.006, rimbalzo: 0.18, attrito: 0.65, fonde: false, suono: 'molle' },
  aglio: { nome: { it: 'aglio', en: 'garlic' }, forma: 'disco', varianti: 4, massa: 0.0006, rimbalzo: 0.1, attrito: 0.7, fonde: false, suono: 'secco' },
  capperi: { nome: { it: 'capperi', en: 'capers' }, forma: 'sfera', varianti: 3, massa: 0.0005, rimbalzo: 0.3, attrito: 0.5, fonde: false, suono: 'secco' },
  gorgonzola: { nome: { it: 'gorgonzola', en: 'gorgonzola' }, forma: 'grumo', varianti: 3, massa: 0.008, rimbalzo: 0.1, attrito: 0.9, fonde: true, suono: 'molle' },
  mele: { nome: { it: 'mele', en: 'apple' }, forma: 'disco', varianti: 3, massa: 0.004, rimbalzo: 0.1, attrito: 0.7, fonde: false, suono: 'molle' },
};

/**
 * Come si veste e come cuoce ogni tipo. `ruvido` e `rilievo` sono [crudo, cotto],
 * `cotto` è la tinta che moltiplica tutto a cottura giusta (i colori veri stanno nei
 * vertici della forma cotta), `forma` è l'intervallo di cottura in cui la forma cambia.
 */
const VESTE = {
  mozzarella: { ruvido: [0.62, 0.3], rilievo: [1.5, 0.35], riflesso: 1.3, luce: 0x2e2a22, cotto: [1, 1, 1], forma: [0, 0.5], ripete: true },
  basilico: { ruvido: [0.4, 0.5], rilievo: [1, 1.4], riflesso: 1, luce: 0x020601, cotto: [1, 1, 1], forma: [0.05, 0.85], ripete: false },
  salame: { ruvido: [0.5, 0.28], rilievo: [0.7, 1.1], riflesso: 1, luce: 0, cotto: [1, 1, 1], forma: [0.15, 0.95], ripete: true },
  salamino: { ruvido: [0.48, 0.25], rilievo: [0.7, 1.1], riflesso: 1, luce: 0, cotto: [1, 1, 1], forma: [0.12, 0.9], ripete: true },
  prosciutto: { ruvido: [0.34, 0.46], rilievo: [0.9, 1.1], riflesso: 1, luce: 0x140808, cotto: [1, 1, 1], forma: [0.1, 0.95], ripete: true },
  funghi: { ruvido: [0.6, 0.42], rilievo: [1.3, 1.4], riflesso: 0.9, luce: 0, cotto: [1, 1, 1], forma: [0.1, 0.95], ripete: false },
  olive: { ruvido: [0.16, 0.3], rilievo: [0.25, 1.5], riflesso: 1.3, luce: 0, cotto: [0.92, 0.86, 0.8], forma: [0.2, 1], ripete: true },
  carciofi: { ruvido: [0.3, 0.5], rilievo: [1, 1.3], riflesso: 1.1, luce: 0, cotto: [1, 1, 1], forma: [0.1, 0.95], ripete: true, dueFacce: true },
  tonno: { ruvido: [0.46, 0.78], rilievo: [0.9, 1.3], riflesso: 1, luce: 0, cotto: [1, 1, 1], forma: [0.1, 0.95], ripete: true },
  acciughe: { ruvido: [0.3, 0.42], rilievo: [0.7, 1.1], riflesso: 1.1, luce: 0, cotto: [0.7, 0.6, 0.55], forma: [0.1, 0.95], ripete: false },
  pomodorini: { ruvido: [0.2, 0.34], rilievo: [0.5, 1.8], riflesso: 1.2, luce: 0x1c0300, cotto: [1, 1, 1], forma: [0.1, 0.95], ripete: false },
  aglio: { ruvido: [0.36, 0.5], rilievo: [0.6, 0.9], riflesso: 1, luce: 0x121008, cotto: [1, 1, 1], forma: [0.1, 0.9], ripete: false },
  capperi: { ruvido: [0.44, 0.58], rilievo: [0.9, 1.6], riflesso: 0.9, luce: 0, cotto: [0.86, 0.8, 0.7], forma: [0.15, 1], ripete: true },
  gorgonzola: { ruvido: [0.5, 0.3], rilievo: [0.9, 0.4], riflesso: 1, luce: 0x1c180e, cotto: [1, 1, 1], forma: [0, 0.5], ripete: true },
  mele: { ruvido: [0.42, 0.34], rilievo: [0.5, 0.9], riflesso: 1, luce: 0x141208, cotto: [1, 1, 1], forma: [0.1, 0.9], ripete: true },
};

/** Il carbone: quello che resta di tutto oltre la cottura giusta. */
const CARBONE = [0.06, 0.042, 0.03];

// ---------------------------------------------------------------- arnesi

const TAU = Math.PI * 2;
const mescola = (a, b, t) => a + (b - a) * t;
const stringi = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const scalino = (a, b, x) => {
  const t = stringi((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mesc3 = (a, b, t) => [mescola(a[0], b[0], t), mescola(a[1], b[1], t), mescola(a[2], b[2], t)];
const per = (a, f) => [a[0] * f, a[1] * f, a[2] * f];
/** Rumore nello spazio, fatto con tre fette del rumore piano: −1..1 circa. */
const rumore3 = (r, x, y, z) => ((r(x + 31.7, y + 11.3) + r(y + 5.1, z + 47.9) + r(z + 73.3, x + 19.4)) / 3 - 0.5) * 3.2;

/** Una sfera a triangoli tutti uguali (un icosaedro suddiviso): i punti stanno sul raggio 1. */
function icosfera(passi) {
  const t = (1 + Math.sqrt(5)) / 2;
  const punti = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .map((p) => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; });
  let facce = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < passi; s++) {
    const mezzi = new Map();
    const mezzo = (a, b) => {
      const chiave = a < b ? a * 4096 + b : b * 4096 + a;
      let i = mezzi.get(chiave);
      if (i === undefined) {
        const p = punti[a], q = punti[b];
        const m = [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
        const l = Math.hypot(m[0], m[1], m[2]);
        i = punti.push([m[0] / l, m[1] / l, m[2] / l]) - 1;
        mezzi.set(chiave, i);
      }
      return i;
    };
    const nuove = [];
    for (const [a, b, c] of facce) {
      const ab = mezzo(a, b), bc = mezzo(b, c), ca = mezzo(c, a);
      nuove.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    facce = nuove;
  }
  return { punti, facce };
}

/** Le normali lisce di una maglia; i vertici di `pari` (doppioni lungo una cucitura) prendono la stessa. */
function normali(P, tri, pari) {
  const N = new Float32Array(P.length);
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    N[a] += nx; N[a + 1] += ny; N[a + 2] += nz;
    N[b] += nx; N[b + 1] += ny; N[b + 2] += nz;
    N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
  }
  for (const [i, j] of pari) {
    const a = i * 3, b = j * 3;
    for (let k = 0; k < 3; k++) { const s = N[a + k] + N[b + k]; N[a + k] = s; N[b + k] = s; }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    if (l > 1e-12) { N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } else { N[i] = 0; N[i + 1] = 1; N[i + 2] = 0; }
  }
  return N;
}

/**
 * Il cantiere di una geometria: si mettono i vertici (ognuno con la posizione cruda e
 * quella cotta, la tinta cruda e quella cotta, le UV) e i triangoli; `chiudi()` fa i
 * conti: centra la scatola, calcola le normali delle due forme e misura l'ingombro.
 * Le tinte sono moltiplicatori lineari del colore della tela (1 = com'è dipinta).
 */
class Cantiere {
  constructor() {
    this.p = []; this.q = []; this.c = []; this.k = []; this.uv = []; this.tri = []; this.pari = [];
  }

  punto(p, q, c, k, u, v) {
    this.p.push(p[0], p[1], p[2]);
    this.q.push(q[0], q[1], q[2]);
    this.c.push(c[0], c[1], c[2]);
    this.k.push(k[0], k[1], k[2]);
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  }

  /** Una striscia fra due file di vertici: la faccia guarda verso (da `a` a `b`) × (lungo la fila). */
  striscia(a, b, gira = false, chiusa = false) {
    const n = chiusa ? a.length : a.length - 1;
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % a.length;
      if (gira) this.tri.push(a[j], b[j1], b[j], a[j], a[j1], b[j1]);
      else this.tri.push(a[j], b[j], b[j1], a[j], b[j1], a[j1]);
    }
  }

  /** Un ventaglio attorno a un vertice: la faccia guarda verso (dal centro alla fila) × (lungo la fila). */
  ventaglio(centro, fila, gira = false, chiusa = false) {
    const n = chiusa ? fila.length : fila.length - 1;
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % fila.length;
      if (gira) this.tri.push(centro, fila[j1], fila[j]);
      else this.tri.push(centro, fila[j], fila[j1]);
    }
  }

  /** `tonda` = il pezzo in pianta è un cerchio (dischi e sfere): raggio e lungo sono lo stesso numero. */
  chiudi(tonda = false) {
    const n = this.p.length / 3;
    const P = new Float32Array(this.p), Q = new Float32Array(this.q);
    const scatola = () => {
      const m = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) {
          const x = P[i * 3 + k];
          if (x < m[k]) m[k] = x;
          if (x > m[k + 3]) m[k + 3] = x;
        }
      }
      return m;
    };
    let m = scatola();
    // le forme lunghe si mettono lungo X
    if (!tonda && m[5] - m[2] > m[3] - m[0]) {
      for (const A of [P, Q]) {
        for (let i = 0; i < n; i++) { const x = A[i * 3], z = A[i * 3 + 2]; A[i * 3] = z; A[i * 3 + 2] = -x; }
      }
      m = scatola();
    }
    const cx = (m[0] + m[3]) / 2, cy = (m[1] + m[4]) / 2, cz = (m[2] + m[5]) / 2;
    let sotto = Infinity;
    for (let i = 0; i < n; i++) sotto = Math.min(sotto, Q[i * 3 + 1]);
    let giro = 0;
    for (let i = 0; i < n; i++) {
      P[i * 3] -= cx; P[i * 3 + 1] -= cy; P[i * 3 + 2] -= cz;
      Q[i * 3] -= cx; Q[i * 3 + 1] += m[1] - sotto - cy; Q[i * 3 + 2] -= cz; // la forma cotta poggia dove poggiava la cruda
      giro = Math.max(giro, Math.hypot(P[i * 3], P[i * 3 + 2]));
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(this.tri);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normali(P, this.tri, this.pari), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.morphAttributes.position = [new THREE.BufferAttribute(Q, 3)];
    g.morphAttributes.normal = [new THREE.BufferAttribute(normali(Q, this.tri, this.pari), 3)];
    g.morphAttributes.color = [new THREE.BufferAttribute(new Float32Array(this.k), 3)];
    g.morphTargetsRelative = false;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const lungo = tonda ? giro : (m[3] - m[0]) / 2;
    g.userData.fisica = { raggio: tonda ? giro : (m[5] - m[2]) / 2, mezzoAlto: (m[4] - m[1]) / 2, lungo };
    g.userData.triangoli = this.tri.length / 3;
    return g;
  }
}

// ---------------------------------------------------------------- mozzarella

/**
 * Fior di latte strappato a mano: un tocco molle e bitorzoluto, con la pelle tonda sui
 * fianchi, uno o due solchi bassi per il lungo (la pasta filata ha un verso) e,
 * soprattutto, lo strappo: da una parte il pezzo è stato tirato via e scende di colpo
 * a un piano più basso, lungo una linea storta. Sopra è una griglia (due righe stanno
 * proprio sul ciglio dello strappo), attorno una gonna che rientra, sotto un piano.
 * Cotta si affloscia presto: una pozza larga e bassa, senza più niente di tutto questo.
 */
function faiMozzarella(k) {
  const r = creaRumore(1301 + k * 41), caso = r.caso;
  const NW = 10, NL = 10;
  const taglia = [1, 0.8, 1.1, 0.9][k % 4];
  const Lx = (0.035 + 0.008 * caso()) * taglia, Wz = (0.024 + 0.006 * caso()) * taglia, H = (0.0125 + 0.003 * caso()) * taglia;
  const solchi = [[4], [3, 7], [6], [2, 6]][k % 4];
  const quanti = solchi.length + 1;
  const fascioDi = (j) => { let f = 0; for (const s of solchi) if (j > s) f++; return f; };
  const alto = [], corto = [[], []];
  for (let f = 0; f < quanti; f++) {
    alto.push(0.8 + 0.2 * caso());
    corto[0].push(0.03 + 0.12 * caso()); corto[1].push(0.03 + 0.12 * caso());
  }
  // lo strappo: da che parte, dove, e quanto resta alto il pezzo oltre il ciglio
  const lato = caso() < 0.5 ? -1 : 1, dove = 0.12 + 0.3 * caso(), basso = 0.38 + 0.14 * caso();
  const RIGHE = [-1, -0.94, -0.78, -0.5, -0.2, dove - 0.08, dove + 0.08, (dove + 0.94) / 2, 0.86, 0.96, 1];
  const storto = [], bassoDi = [];
  const fs = caso() * TAU, fianco = caso() < 0.5 ? -1 : 1, fin = 0.5 + 0.4 * caso();
  for (let j = 0; j <= NW; j++) {
    storto.push(0.2 * Math.sin(j * 0.7 + fs) + 0.06 * (caso() - 0.5) * 2); // il ciglio è una linea storta
    // lo strappo parte da un fianco e si spegne prima dell'altro: lì il pezzo resta intero
    const intero = scalino(fin - 0.2, fin + 0.2, (fianco * ((j / NW) * 2 - 1)) * 0.5 + 0.5);
    bassoDi.push(mescola(basso * (0.75 + 0.5 * caso()), 1, intero));
  }
  const curva = (caso() - 0.5) * 0.25, pende = (caso() - 0.5) * 0.3;
  const fj = [], o1 = caso() * 30, o2 = caso() * 30;
  for (let j = 0; j <= NW; j++) fj.push(caso() * TAU);
  const tu = caso(), tv = caso();
  const c = new Cantiere();
  const righe = [];
  for (let i = 0; i <= NL; i++) {
    const ii = lato > 0 ? i : NL - i; // le righe vanno sempre da −x a +x
    const riga = [];
    for (let j = 0; j <= NW; j++) {
      const sulCiglio = ii === 5 || ii === 6;
      const a = lato * (RIGHE[ii] + (sulCiglio ? storto[j] : ii === 4 || ii === 7 ? storto[j] * 0.5 : 0));
      const capo = a < 0 ? 0 : 1, aa = Math.abs(a);
      const cj = (j / NW) * 2 - 1;
      const inSolco = solchi.includes(j);
      const f = fascioDi(j);
      let accorcia, h;
      if (inSolco) {
        accorcia = Math.max(corto[capo][f], corto[capo][f + 1]) + 0.04;
        h = Math.min(alto[f], alto[f + 1]) * mescola(0.94, 0.7, Math.pow(aa, 1.6));
      } else {
        accorcia = corto[capo][f];
        h = alto[f];
      }
      const strappato = ii >= 6;
      if (strappato) h *= bassoDi[j];
      const giro = Math.sqrt(1 - 0.5 * cj * cj);
      const x = a * (Lx / 2) * giro * (1 - accorcia);
      const z = cj * (Wz / 2) * (0.8 + 0.2 * (1 - a * a)) + 0.0007 * Math.sin(a * 2.3 + fj[j]) + curva * a * a * (Wz / 2);
      const E = 0.36 + 0.64 * Math.pow(1 - Math.pow(Math.abs(cj), 2.6), 0.5);
      const T = 0.3 + 0.7 * Math.pow(Math.max(0, 1 - Math.pow(aa, 2.4)), 0.5);
      const mosso = 1 + 0.2 * (r(j * 0.45 + o1, i * 0.4 + o2) - 0.5) * 2;
      const y = H * E * T * h * mosso * (1 + pende * a);
      // cotta: la pozza. In pianta si allarga e i capi si ricompongono, in altezza resta un terzo
      const xq = 1.7 * (0.45 * x + 0.55 * a * (Lx / 2) * giro * 0.9);
      const zq = 1.7 * (0.45 * z + 0.55 * cj * (Wz / 2) * Math.sqrt(1 - 0.5 * a * a));
      const yq = 0.36 * H * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(cj), 2.2)), 0.6) * Math.pow(Math.max(0, 1 - Math.pow(aa, 2.2)), 0.6) * (0.88 + 0.12 * mosso);
      // crudo: la pelle bianca; nei solchi, ai piedi dello strappo e sulla pasta strappata un filo di crema
      const tolto = 1 - bassoDi[j]; // quanto manca qui: dove non manca niente non c'è strappo
      const siero = Math.min(1, (inSolco ? 0.3 + 0.2 * aa : 0) + (ii === 6 ? 1.2 : strappato ? 0.5 : 0) * tolto + 0.25 * Math.pow(aa, 3));
      const tinta = mesc3([1, 1, 1], [0.92, 0.9, 0.82], siero);
      const bordo = Math.max(Math.pow(Math.abs(cj), 3), Math.pow(aa, 3));
      const dorata = per(mesc3([1, 0.96, 0.84], [1, 0.84, 0.56], bordo * 0.7), 0.97 + 0.03 * mosso);
      riga.push(c.punto([x, y, z], [xq, yq, zq], tinta, dorata, (x + lato * y * 0.7) / 0.055 + tu, z / 0.055 + tv));
    }
    righe.push(riga);
  }
  for (let i = 0; i < NL; i++) c.striscia(righe[i], righe[i + 1], true);
  // la gonna: dal giro di sopra scende e rientra fino al piano
  const giroSu = [];
  for (let j = 0; j <= NW; j++) giroSu.push(righe[0][j]);
  for (let i = 1; i <= NL; i++) giroSu.push(righe[i][NW]);
  for (let j = NW - 1; j >= 0; j--) giroSu.push(righe[NL][j]);
  for (let i = NL - 1; i >= 1; i--) giroSu.push(righe[i][0]);
  const giroGiu = giroSu.map((iv) => {
    const x = c.p[iv * 3], y = c.p[iv * 3 + 1], z = c.p[iv * 3 + 2];
    const l = Math.hypot(x, z) || 1, rientra = Math.min(0.0032, y * 0.7);
    const q = [c.q[iv * 3] * 0.985, 0, c.q[iv * 3 + 2] * 0.985];
    const p = [x * (1 - rientra / l), 0, z * (1 - rientra / l)];
    return c.punto(p, q, [0.78, 0.75, 0.66], [0.95, 0.76, 0.48], p[0] / 0.055 + tu, p[2] / 0.055 + tv + y / 0.055);
  });
  c.striscia(giroSu, giroGiu, false, true);
  c.ventaglio(c.punto([0, 0, 0], [0, 0, 0], [0.7, 0.68, 0.6], [0.9, 0.74, 0.5], tu, tv), giroGiu, true, true);
  return c.chiudi();
}

// ---------------------------------------------------------------- basilico

/**
 * Una foglia di basilico: due pagine (sopra verde pieno, il rovescio chiaro) cucite
 * sull'orlo, la lamina larga e molle, a barchetta o a cucchiaio rovesciato attorno
 * alla costa, la punta che scende, un mozzicone di picciolo. Cotta appassisce: si
 * restringe, gli orli si arrotolano e tutto raggrinza.
 */
function faiBasilico(k) {
  const r = creaRumore(2203 + k * 41), caso = r.caso;
  const L = 0.04 + 0.01 * caso();
  const W = L * (0.3 + 0.07 * caso());
  const NT = 14, NS = 6;
  const verso = k % 2 === 0 ? 1 : -1; // orli in su (barchetta) o in giù (cucchiaio rovesciato)
  const rollo = verso * (0.2 + 0.32 * caso()), rolloCotto = verso * (1.3 + 0.7 * caso());
  const guance = 0.05 + 0.08 * caso();
  const arco = 0.01 + 0.03 * caso();
  const torci = (caso() - 0.5) * 0.8;
  const piegaLato = (caso() - 0.5) * 0.2;
  const f1 = caso() * TAU, f2 = caso() * TAU, o = caso() * 30;
  const asim = (caso() - 0.5) * 0.16;
  const forma = (t, s, cotto) => {
    const pr = profiloFoglia(t);
    const w = W * pr * (1 + asim * Math.sign(s)) * (cotto ? 0.8 : 1);
    const len = L * (cotto ? 0.84 : 1);
    const a = Math.abs(s);
    const fi = (cotto ? rolloCotto : rollo) * (0.75 + 0.5 * r(t * 3 + o, s > 0 ? 1.5 : 7.5));
    let z = w * Math.sin(s * fi) / fi;
    let y = w * (1 - Math.cos(s * fi)) / fi;
    y += guance * w * Math.sin(Math.PI * a) * (cotto ? 0.4 : 1);
    y += W * a * a * (cotto ? 0.13 : 0.07) * Math.sin(t * (cotto ? 9 : 7) + (s > 0 ? f1 : f2));
    if (cotto) y += W * 0.13 * (r(t * 5 + o, s * 2.5 + o) - 0.5) * 2 * pr;
    const tau = torci * (t - 0.35) * (cotto ? 1.6 : 1);
    const zc = z * Math.cos(tau) - y * Math.sin(tau), yc = z * Math.sin(tau) + y * Math.cos(tau);
    const e = 2 * t - 1;
    const ya = cotto ? arco * len * e * e * 0.6 : -arco * len * e * e - 0.045 * len * Math.pow(Math.max(0, t - 0.7) / 0.3, 2);
    z = zc + piegaLato * len * e * e;
    return [t * len, yc + ya, z];
  };
  // la pagina di sotto sta un terzo di millimetro più in basso, lungo la normale
  const sottoDi = (t, s, cotto) => {
    const p = forma(t, s, cotto);
    const e = 0.004;
    const a = forma(Math.min(1, t + e), s, cotto), b = forma(Math.max(0, t - e), s, cotto);
    const cc = forma(t, Math.min(1, s + e), cotto), d = forma(t, Math.max(-1, s - e), cotto);
    const tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2];
    const sx = cc[0] - d[0], sy = cc[1] - d[1], sz = cc[2] - d[2];
    let nx = sy * tz - sz * ty, ny = sz * tx - sx * tz, nz = sx * ty - sy * tx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const as = Math.abs(s);
    const sp = 0.00035 * (1 - as * as * as) * Math.min(1, profiloFoglia(t) * 3);
    nx /= l; ny /= l; nz /= l;
    return [p[0] - nx * sp, p[1] - ny * sp, p[2] - nz * sp];
  };
  const c = new Cantiere();
  const pagina = (sopra) => {
    const file = [];
    for (let i = 0; i <= NT; i++) {
      const t = i / NT;
      const fila = [];
      for (let j = 0; j <= NS; j++) {
        const s = (j / NS) * 2 - 1, as = Math.abs(s);
        const macchia = 0.9 + 0.2 * r(t * 5 + o, s * 2 + o + (sopra ? 0 : 9));
        const orlo = stringi(scalino(0.5, 1, as) + scalino(0.75, 1, t));
        // cotta: verde scuro, bruna e secca sugli orli e in punta
        const cotta = mesc3(per(sopra ? [0.8, 0.5, 0.42] : [0.5, 0.38, 0.3], macchia), sopra ? [2.1, 0.46, 0.3] : [0.7, 0.3, 0.14], orlo * 0.8);
        const tinta = [macchia, macchia, macchia];
        const u = stringi(t, 0.012, 0.988), v = (sopra ? 0.52 : 0.02) + 0.46 * (s * 0.5 + 0.5);
        fila.push(sopra
          ? c.punto(forma(t, s, false), forma(t, s, true), tinta, cotta, u, v)
          : c.punto(sottoDi(t, s, false), sottoDi(t, s, true), tinta, cotta, u, v));
      }
      file.push(fila);
    }
    for (let i = 0; i < NT; i++) c.striscia(file[i], file[i + 1], sopra);
  };
  pagina(true);
  pagina(false);
  // il picciolo: tre facce, sei millimetri
  const base = forma(0, 0, false), dopo = forma(0.06, 0, false);
  const baseC = forma(0, 0, true), dopoC = forma(0.06, 0, true);
  const dir = (a, b) => { const v = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const d0 = dir(base, dopo), d1 = dir(baseC, dopoC);
  const anello = (lungo, grosso, tinta, cotta) => {
    const fila = [];
    for (let j = 0; j < 3; j++) {
      const a = (j / 3) * TAU + 0.5;
      const oy = Math.cos(a) * grosso, oz = Math.sin(a) * grosso;
      fila.push(c.punto(
        [base[0] + d0[0] * lungo, base[1] + d0[1] * lungo + oy, base[2] + d0[2] * lungo + oz],
        [baseC[0] + d1[0] * lungo * 0.8, baseC[1] + d1[1] * lungo * 0.8 + oy * 0.7, baseC[2] + d1[2] * lungo * 0.8 + oz * 0.7],
        tinta, cotta, 0.02, 0.75,
      ));
    }
    return fila;
  };
  const a0 = anello(-0.002, 0.0008, [1, 1, 1], [0.6, 0.4, 0.3]);
  const a1 = anello(0.006, 0.00062, [0.95, 1, 0.9], [0.5, 0.3, 0.16]);
  c.striscia(a0, a1, true, true);
  c.tri.push(a1[0], a1[1], a1[2]);
  return c.chiudi();
}

// ---------------------------------------------------------------- salame e salamino

/**
 * Una fetta di salame: il disco non è un cerchio e non è piano (le fette sottili si
 * imbarcano, un lembo si alza), il bordo è arrotondato e ha il budello. Cotta fa la
 * coppetta: si stringe, gli orli salgono e si scuriscono, il grasso la fa lucida.
 */
function faiFetta(k, { seme, raggio, spesso, settori, coppa, piastrella, budello }) {
  const r = creaRumore(seme + k * 53), caso = r.caso;
  const S = settori;
  const ANELLI = [0.4, 0.78, 0.965, 1];
  const f1 = caso() * TAU, f2 = caso() * TAU, f3 = caso() * TAU, fs = caso() * TAU;
  const ovale = 0.93 + 0.07 * caso();
  const sella = 0.0004 + 0.0008 * caso();
  const al = caso() * TAU;
  const lembo = caso() < 0.65 ? 0.0012 + 0.0022 * caso() : 0;
  const gu = caso() * TAU, cu = caso(), cv = caso(), o = caso() * 30;
  const posa = (th, fr, lato, cotto) => {
    const R = raggio * (1 + 0.022 * Math.sin(2 * th + f1) + 0.012 * Math.sin(5 * th + f2) + 0.007 * Math.sin(9 * th + f3)) * (cotto ? 0.9 : 1);
    const x = Math.cos(th) * R * fr, z = Math.sin(th) * R * fr * ovale;
    let y;
    if (cotto) y = coppa * Math.pow(fr, 2.2) * (1 + 0.28 * Math.sin(3 * th + fs)) + 0.0007 * Math.sin(5 * th + f2) * fr * fr * fr;
    else y = sella * Math.sin(2 * th + fs) * fr * fr + lembo * Math.pow(Math.max(0, Math.cos(th - al)) * fr, 3);
    const tondo = fr >= 1 ? spesso * 0.28 : 0;
    return [x, y + (lato > 0 ? spesso / 2 - tondo : -spesso / 2 + tondo), z];
  };
  const c = new Cantiere();
  const vertice = (th, fr, lato, tinta, cotta) => {
    const p = posa(th, fr, lato, false);
    const cg = Math.cos(gu), sg = Math.sin(gu);
    return c.punto(p, posa(th, fr, lato, true), tinta, cotta, cu + (p[0] * cg - p[2] * sg) / piastrella, cv + (p[0] * sg + p[2] * cg) / piastrella);
  };
  // le tinte: verso l'orlo la carne è più asciutta e scura, poi il budello
  const cruda = [[1, 1, 1], [0.96, 0.95, 0.95], [0.7, 0.62, 0.62], budello];
  const cottaA = [[0.86, 0.62, 0.5], [0.72, 0.5, 0.4], [0.34, 0.17, 0.12], [0.3, 0.16, 0.12]];
  const centro = (lato) => vertice(0, 0, lato, [1, 1, 1], [0.92, 0.68, 0.52]);
  const anello = (ia, lato) => {
    const fila = [];
    for (let j = 0; j < S; j++) {
      const th = (j / S) * TAU;
      const tosta = 0.82 + 0.36 * r(Math.cos(th) * 2 + o, Math.sin(th) * 2 + o + ia * 3);
      fila.push(vertice(th, ANELLI[ia], lato, cruda[ia], per(cottaA[ia], tosta)));
    }
    return fila;
  };
  const sopra = [0, 1, 2, 3].map((ia) => anello(ia, 1));
  c.ventaglio(centro(1), sopra[0], true, true);
  for (let ia = 0; ia < 3; ia++) c.striscia(sopra[ia], sopra[ia + 1], true, true);
  const sotto = [1, 3].map((ia) => anello(ia, -1));
  c.striscia(sopra[3], sotto[1], true, true);
  c.ventaglio(centro(-1), sotto[0], false, true);
  c.striscia(sotto[0], sotto[1], false, true);
  return c.chiudi(true);
}

const faiSalame = (k) => faiFetta(k, { seme: 3301, raggio: 0.0225, spesso: 0.002, settori: 28, coppa: 0.005, piastrella: 0.06, budello: [1.6, 3.4, 3.0] });
const faiSalamino = (k) => faiFetta(k, { seme: 3501, raggio: 0.015, spesso: 0.0024, settori: 20, coppa: 0.0058, piastrella: 0.05, budello: [0.75, 0.8, 0.8] });

// ---------------------------------------------------------------- prosciutto cotto

/**
 * Una fetta di prosciutto cotto strappata, che si adagia: spessa poco più di un
 * millimetro, quasi piatta, con una o due pieghe morbide e basse (una gobba lunga che
 * pende da una parte e muore prima dell'orlo) e le balze appena accennate sul bordo.
 * È un pezzo pieno: sopra una griglia (le colonne sono più fitte sulle pieghe e le
 * seguono), attorno il taglio della fetta che scende fino al piano, sotto un piano:
 * buchi non ne ha. L'orlo di grasso sta nella tela, lungo un solo fianco.
 * Cotto si restringe, gli orli si arricciano in su e imbruniscono.
 */
function faiProsciutto(k) {
  const r = creaRumore(4409 + k * 59), caso = r.caso;
  const NB = 8;
  const lun = 0.026 + 0.005 * caso(), lar = 0.018 + 0.004 * caso();
  const spesso = 0.0011 + 0.0003 * caso();
  const o = caso() * 40, fa = caso() * TAU, uo = caso();
  const storta = (caso() - 0.5) * 0.5;
  const pieghe = [];
  const quante = [1, 2, 1, 2][k % 4];
  for (let n = 0; n < quante; n++) {
    const s0 = quante === 1 ? (caso() - 0.5) * 0.7 : n === 0 ? -0.5 + 0.2 * caso() : 0.25 + 0.3 * caso();
    pieghe.push({ s0, alta: ((n === 0 ? 0.0034 : 0.0022) + 0.0012 * caso()) * (k % 4 === 3 ? 0.6 : 1), larga: 0.13 + 0.05 * caso(), china: (caso() - 0.5) * 1.4, da: caso() < 0.5 ? -1 : 1, fase: caso() * TAU });
  }
  // le colonne, da −1 a 1: cinque su ogni piega, le altre a riempire i vuoti
  const insieme = new Set([-1, 1]);
  for (const p of pieghe) for (const d of [-1.6, -0.8, 0, 0.8, 1.6]) insieme.add(stringi(p.s0 + d * p.larga, -0.96, 0.96));
  const A = [...insieme].sort((x, y) => x - y);
  while (A.length < 14) {
    let m = 0;
    for (let i = 1; i < A.length - 1; i++) if (A[i + 1] - A[i] > A[m + 1] - A[m]) m = i;
    A.splice(m + 1, 0, (A[m] + A[m + 1]) / 2);
  }
  const posa = (s, b, cotto) => {
    const a = s + storta * b * (1 - s * s); // le pieghe non sono dritte, e le colonne con loro
    let x = a * Math.sqrt(1 - 0.42 * b * b), z = b * Math.sqrt(1 - 0.42 * a * a);
    const orlo = Math.max(Math.abs(s), Math.abs(b));
    const th = Math.atan2(z, x);
    const strappo = 1 + (r(Math.cos(th) * 2.2 + o, Math.sin(th) * 2.2 + o) - 0.5) * 0.4 * orlo * orlo * orlo;
    const sc = cotto ? 0.9 : 1;
    x *= strappo * lun * sc; z *= strappo * lar * sc;
    let h = 0, sposta = 0;
    for (const p of pieghe) {
      const d = (s - p.s0) / p.larga;
      const lungo = Math.max(0, 1 - Math.pow(Math.abs(b), 2.5)) * (0.72 + 0.28 * p.da * b) * (0.85 + 0.15 * Math.sin(b * 4 + p.fase));
      const g = p.alta * (cotto ? 1.15 : 1) * Math.exp(-d * d) * lungo;
      h += g; sposta += p.china * g;
    }
    // il foglio non è mai teso: onde larghe e basse, e l'orlo che fa le balze
    const onda = 0.0005 * (r(x * 55 + o, z * 55 + o) - 0.5) * 2 + 0.0004 * Math.max(0, Math.sin(th * 4 + fa)) * Math.pow(orlo, 4);
    const riccio = cotto ? 0.003 * Math.pow(orlo, 4) * (0.6 + 0.4 * Math.sin(th * 3 + fa)) : 0;
    return [x + sposta, spesso + h + onda * (cotto ? 1.6 : 1) + riccio, z, orlo, h];
  };
  const c = new Cantiere();
  const file = A.map((s) => {
    const fila = [];
    for (let j = 0; j <= NB; j++) {
      const b = (j / NB) * 2 - 1;
      const p = posa(s, b, false), q = posa(s, b, true);
      const lume = 0.94 + 0.08 * stringi(p[4] / 0.003); // in cima alle pieghe prende più luce
      const tosta = 0.85 + 0.3 * r(s * 3 + o, b * 3 + o);
      const bruna = Math.min(1, scalino(0.7, 1, p[3]) * 0.85 + scalino(0.0015, 0.004, p[4]) * 0.35);
      const cotta = mesc3(per([0.9, 0.62, 0.52], tosta), [0.46, 0.2, 0.1], bruna);
      fila.push(c.punto(p, q, [lume, lume * 0.985, lume * 0.985], cotta, uo + (s * 0.5 + 0.5) * 0.9, 0.03 + 0.94 * (b * 0.5 + 0.5)));
    }
    return fila;
  });
  const NA = A.length - 1;
  for (let i = 0; i < NA; i++) c.striscia(file[i], file[i + 1], true);
  // il taglio della fetta: vertici suoi (lo spigolo è netto), giù fino al piano
  const giro = [];
  for (let j = 0; j <= NB; j++) giro.push(file[0][j]);
  for (let i = 1; i <= NA; i++) giro.push(file[i][NB]);
  for (let j = NB - 1; j >= 0; j--) giro.push(file[NA][j]);
  for (let i = NA - 1; i >= 1; i--) giro.push(file[i][0]);
  const gemello = (iv, giu) => {
    const p = [c.p[iv * 3], giu ? 0 : c.p[iv * 3 + 1], c.p[iv * 3 + 2]];
    const q = [c.q[iv * 3], giu ? Math.max(0, c.q[iv * 3 + 1] - spesso) : c.q[iv * 3 + 1], c.q[iv * 3 + 2]];
    const t = giu ? 0.8 : 0.92;
    return c.punto(p, q, [t, t, t], [0.5, 0.26, 0.16], c.uv[iv * 2], c.uv[iv * 2 + 1]);
  };
  const tagliaSu = giro.map((iv) => gemello(iv, false)), tagliaGiu = giro.map((iv) => gemello(iv, true));
  c.striscia(tagliaSu, tagliaGiu, false, true);
  c.ventaglio(c.punto([0, 0, 0], [0, 0, 0], [0.8, 0.8, 0.8], [0.6, 0.36, 0.26], uo + 0.45, 0.5), tagliaGiu, true, true);
  return c.chiudi();
}

// ---------------------------------------------------------------- funghi

/**
 * Una fetta di champignon: la sagoma vera, cappello e gambo, spessa tre millimetri,
 * con gli spigoli morbidi. Il disegno (polpa, pelle, lamelle) sta nella tela, che è
 * la stessa sagoma: qui cambiano le proporzioni. Cotta si restringe e si imbarca.
 */
function faiFungo(k) {
  const r = creaRumore(5501 + k * 61), caso = r.caso;
  const R = 0.0185 + 0.004 * caso();
  const spesso = 0.0028 + 0.0008 * caso();
  const capW = 0.94 + 0.12 * caso(), capH = 0.88 + 0.3 * caso();
  const gamboL = 0.7 + 0.35 * caso(), gamboW = 0.88 + 0.32 * caso();
  const pende = (caso() - 0.5) * 0.26, asim = (caso() - 0.5) * 0.12;
  const o = caso() * 30, fs = caso() * TAU;
  const deforma = (x, y) => {
    const w = scalino(-0.36, -0.14, y);
    const xs = x * gamboW + pende * (y + 0.2), ys = -0.2 + (y + 0.2) * gamboL;
    const xc = x * capW * (1 + asim * x), yc = y > 0 ? y * capH : y;
    return [mescola(xs, xc, w), mescola(ys, yc, w)];
  };
  const giro = FUNGO.contorno();
  const [ox, oy] = FUNGO.cuore;
  const c = new Cantiere();
  const vertice = (i, f, lato, fuv = f) => {
    const g = i < 0 ? [ox, oy] : giro[i];
    const px = ox + (g[0] - ox) * f, py = oy + (g[1] - oy) * f;
    const d = deforma(px, py);
    const th = Math.atan2(d[1], d[0]);
    const liscio = f >= 1 ? spesso * 0.24 : 0;
    const onda = 0.0005 * (r(d[0] * 2 + o, d[1] * 2 + o) - 0.5) * 2 + 0.0009 * Math.sin(2 * th + fs) * (d[0] * d[0] + d[1] * d[1]);
    const p = [d[0] * R, onda + (lato > 0 ? spesso / 2 - liscio : -spesso / 2 + liscio), -d[1] * R];
    const fr = Math.hypot(d[0], d[1]);
    const q = [
      p[0] * 0.8,
      0.0018 * Math.sin(2 * th + fs) * fr * fr + 0.0014 * fr * fr * fr + onda * 2.5 + (lato > 0 ? 1 : -1) * (spesso * 0.34 - liscio),
      p[2] * 0.8,
    ];
    const uv = FUNGO.uv(ox + (g[0] - ox) * fuv, oy + (g[1] - oy) * fuv);
    const ombra = lato > 0 ? (f >= 1 ? 0.86 : f >= 0.88 ? 0.95 : 1) : 0.84;
    const tosta = 0.75 + 0.5 * r(d[0] * 3 + o, d[1] * 3 + o + 5);
    const cotta = mesc3(per([0.62, 0.42, 0.25], tosta), [0.3, 0.17, 0.07], scalino(0.45, 1, f) * 0.8);
    return c.punto(p, q, [ombra, ombra, ombra], cotta, uv[0], uv[1]);
  };
  const anello = (f, lato, fuv) => giro.map((_, i) => vertice(i, f, lato, fuv));
  const s0 = anello(0.5, 1), s1 = anello(0.88, 1), s2 = anello(1, 1, 1.02);
  c.ventaglio(vertice(-1, 0, 1), s0, true, true);
  c.striscia(s0, s1, true, true);
  c.striscia(s1, s2, true, true);
  const b0 = anello(0.5, -1), b2 = anello(1, -1, 1.02);
  c.striscia(s2, b2, true, true);
  c.ventaglio(vertice(-1, 0, -1), b0, false, true);
  c.striscia(b0, b2, false, true);
  return c.chiudi(true);
}

// ---------------------------------------------------------------- olive

/**
 * Un'oliva nera denocciolata: un ovetto tornito attorno al suo asse, con il foro del
 * nocciolo da una parte e l'ombelico dall'altra. Cotta si sgonfia appena e fa le grinze.
 */
function faiOliva(k) {
  const r = creaRumore(6607 + k * 67), caso = r.caso;
  const L = 0.0195 + 0.0025 * caso(), R = 0.0078 + 0.0008 * caso();
  const S = 16;
  const o = caso() * 40, fg = caso() * TAU;
  const pende = [0.12, 0.62, -0.3][k % 3] + (caso() - 0.5) * 0.1; // il foro guarda di lato, in su, in giù
  const foro = 0.0023 + 0.0005 * caso();
  // il profilo: x lungo l'asse, raggio, e la tinta (dentro il foro la polpa è bruna)
  const profilo = [
    [-L / 2 + 0.0064, 0, [0.4, 0.26, 0.2]],
    [-L / 2 + 0.006, foro * 0.85, [0.8, 0.55, 0.4]],
    [-L / 2 + 0.0018, foro, [1.5, 1.2, 0.9]],
    [-L / 2 + 0.0003, foro * 1.32, [1.1, 1.05, 1]],
  ];
  for (const a of [0.2, 0.33, 0.5, 0.67, 0.81, 0.91]) profilo.push([-Math.cos(a * Math.PI) * L / 2, R * Math.pow(Math.sin(a * Math.PI), 0.92), [1, 1, 1]]);
  profilo.push([L / 2 - 0.0005, 0.0011, [0.8, 0.8, 0.8]], [L / 2 - 0.0012, 0, [0.5, 0.5, 0.5]]);
  const cp = Math.cos(pende), sp = Math.sin(pende);
  const c = new Cantiere();
  const file = profilo.map(([x, rag, tinta], i) => {
    const fila = [];
    const quanti = rag === 0 ? 1 : S + 1;
    for (let j = 0; j < quanti; j++) {
      const fi = (j / S) * TAU;
      const fuori = i > 3 && rag > 0;
      const gobba = fuori ? 1 + 0.045 * rumore3(r, x * 160 + o, Math.cos(fi) * 1.4 + o, Math.sin(fi) * 1.4) : 1;
      const grinza = fuori ? 1 - 0.1 * Math.pow(Math.abs(Math.sin(fi * 3.5 + fg + x * 90)), 3) * Math.sin(((i - 3) / 7) * Math.PI) : 1;
      const posa = (rr, xx) => {
        const y = rr * Math.cos(fi), z = rr * Math.sin(fi);
        return [xx * cp - y * sp, xx * sp + y * cp, z];
      };
      const chiazza = fuori ? 0.85 + 0.3 * r(x * 300 + o, Math.cos(fi) * 1.2 + o) : 1;
      const cruda = fuori ? [tinta[0] * chiazza, tinta[1] * chiazza, tinta[2] * chiazza] : tinta;
      fila.push(c.punto(posa(rag * gobba, x), posa(rag * gobba * grinza * 0.94, x * 0.95), cruda, per(cruda, 0.9), j / S, i / (profilo.length - 1)));
    }
    if (quanti > 1) c.pari.push([fila[0], fila[S]]);
    return fila;
  });
  for (let i = 0; i < file.length - 1; i++) {
    const a = file[i], b = file[i + 1];
    if (a.length === 1) c.ventaglio(a[0], b, true);
    else if (b.length === 1) c.ventaglio(b[0], a, false);
    else c.striscia(a, b, true);
  }
  return c.chiudi(true);
}

// ---------------------------------------------------------------- carciofi

/**
 * Uno spicchio di cuore di carciofo sott'olio, appoggiato su un taglio: fuori la
 * schiena tonda con le brattee a embrice (stanno nella tela), di lato l'altro taglio
 * con le foglie in sezione, e in punta qualche foglia staccata che si apre a
 * ventaglio. Cotto le foglie si aprono di più e le punte imbruniscono.
 */
function faiCarciofo(k) {
  const r = creaRumore(7103 + k * 67), caso = r.caso;
  const lungo = 0.031 + 0.007 * caso();
  const grosso = 0.0118 + 0.003 * caso();
  const spicchio = ((78 + 30 * caso()) * Math.PI) / 180;
  const o = caso() * 30, storto = (caso() - 0.5) * 0.006;
  const T = [0, 0.06, 0.18, 0.34, 0.5, 0.66, 0.82, 0.94];
  const NARCO = 5;
  const raggio = (t, al) => grosso * CARCIOFO.profilo(t) * (1 + 0.1 * (r(t * 3 + o, al * 1.5 + o) - 0.5) * 2);
  const asse = (t, cotto) => [t * lungo * (cotto ? 0.95 : 1), 0, storto * Math.sin(t * Math.PI)];
  const sulArco = (t, al, cotto, gonfia = 1) => {
    const a = asse(t, cotto), ro = raggio(t, al) * gonfia * (cotto ? 0.93 : 1);
    return [a[0], ro * Math.sin(al), a[2] + ro * Math.cos(al)];
  };
  const c = new Cantiere();
  const scura = (t) => mesc3([0.8, 0.62, 0.36], [0.42, 0.25, 0.09], scalino(0.5, 1, t));
  // la schiena
  const schiena = T.map((t) => {
    const fila = [];
    for (let j = 0; j <= NARCO; j++) {
      const al = (j / NARCO) * spicchio;
      const terra = 0.86 + 0.14 * scalino(0, 0.25, j / NARCO);
      fila.push(c.punto(sulArco(t, al, false), sulArco(t, al, true), [terra, terra, terra], scura(t), 0.02 + 0.46 * (j / NARCO), 0.03 + 0.94 * t));
    }
    return fila;
  });
  for (let i = 0; i < T.length - 1; i++) c.striscia(schiena[i], schiena[i + 1]);
  // i due tagli: quello su cui poggia e quello che si vede; in mezzo una colonna, perché le foglie in sezione non sono piane
  const taglio = (al, gira) => {
    const file = T.map((t) => {
      const fila = [];
      for (const s of [0, 0.55, 1]) {
        const p = sulArco(t, al, false, s), q = sulArco(t, al, true, s);
        const gobba = s === 0.55 ? 0.0006 * (gira ? 1 : 0) : 0;
        // la normale del taglio: verso −z girata di `al`
        const nx = 0, ny = Math.cos(al), nz = -Math.sin(al);
        fila.push(c.punto([p[0] + nx * gobba, p[1] + ny * gobba, p[2] + nz * gobba], [q[0], q[1] + ny * gobba, q[2] + nz * gobba], [1, 1, 1], scura(t * 0.8), 0.52 + 0.46 * s, 0.03 + 0.94 * t));
      }
      return fila;
    });
    for (let i = 0; i < T.length - 1; i++) c.striscia(file[i], file[i + 1], gira);
    return file;
  };
  const sottoF = taglio(0, false), latoF = taglio(spicchio, true);
  // la punta e il torsolo
  const pt = asse(1, false), ptc = asse(1, true);
  const iPunta = c.punto(pt, ptc, [0.8, 0.8, 0.7], [0.4, 0.24, 0.08], 0.25, 0.99);
  c.ventaglio(iPunta, schiena[T.length - 1], true);
  c.ventaglio(iPunta, sottoF[T.length - 1], true);
  c.ventaglio(iPunta, latoF[T.length - 1], false);
  const tac = [-0.0004, grosso * 0.2, grosso * 0.2];
  c.ventaglio(c.punto(tac, tac, [0.95, 0.9, 0.7], [0.62, 0.48, 0.28], 0.75, 0.03), [sottoF[0][0], ...schiena[0], latoF[0][0]].slice(1));
  // le foglie staccate della punta: escono da sotto le brattee e si aprono
  const NA = 3, NB = 2;
  const quante = 5;
  for (let n = 0; n < quante; n++) {
    const t0 = 0.4 + 0.3 * caso();
    const al0 = spicchio * (0.1 + 0.8 * (n + 0.5 + (caso() - 0.5) * 0.6) / quante);
    const len = lungo * (0.34 + 0.2 * caso());
    const wid = grosso * (0.36 + 0.16 * caso());
    const apri = 0.06 + 0.25 * caso();
    const tono = 0.9 + 0.2 * caso();
    const posa = (a, b, cotto) => {
      const ap = apri * (cotto ? 2 : 1) + (cotto ? 0.15 : 0);
      const t = Math.min(1, t0 + (a * len * Math.cos(ap * a)) / lungo);
      const oltre = Math.max(0, t0 * lungo + a * len * Math.cos(ap * a) - lungo);
      const ax = asse(t, cotto);
      const ro = raggio(t, al0) * (cotto ? 0.93 : 1) + 0.0005 + len * Math.sin(ap * a) * a;
      const w = wid * CARCIOFO.brattea(a * 0.96) * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, a * 1.4)));
      const giro = Math.max(ro, wid * 0.9);
      const al = al0 + (b * w) / giro;
      const y = (ro - giro) * Math.sin(al0) + giro * Math.sin(al);
      const z = (ro - giro) * Math.cos(al0) + giro * Math.cos(al);
      return [ax[0] + oltre * (cotto ? 0.95 : 1), Math.max(0.0002, y), ax[2] + z];
    };
    const righe = [];
    for (let i = 0; i <= NA; i++) {
      const a = i / NA;
      const fila = [];
      for (let j = 0; j <= NB; j++) {
        const b = (j / NB) * 2 - 1;
        const radice = 0.6 + 0.4 * scalino(0, 0.4, a);
        const tinta = mesc3(per([1, 1.02, 0.9], radice * tono), [0.6, 0.66, 0.42], scalino(0.5, 1, a) * 0.6);
        const cotta = mesc3(per([0.86, 0.74, 0.46], radice * tono), [0.36, 0.2, 0.07], scalino(0.35, 1, a) * 0.9);
        fila.push(c.punto(posa(a, b, false), posa(a, b, true), tinta, cotta, 0.62 + 0.2 * (b * 0.5 + 0.5) + n * 0.02, 0.3 + 0.6 * a));
      }
      righe.push(fila);
    }
    for (let i = 0; i < NA; i++) c.striscia(righe[i], righe[i + 1]);
  }
  return c.chiudi();
}

// ---------------------------------------------------------------- tonno

/**
 * Un tocchetto di tonno sott'olio che si sfalda: cinque o sei falde piatte a spigoli
 * (schegge, non cuscini), una sull'altra a due a due e un po' girate, ognuna con la
 * faccia liscia e il bordo rotto dove si vedono le fibre. Cotto si asciuga: le falde
 * si staccano, alzano i capi e gli orli imbruniscono.
 */
function faiTonno(k) {
  const r = creaRumore(8111 + k * 71), caso = r.caso;
  const LATI = 8;
  const quante = 5 + (k % 2);
  const verso = caso() * TAU;
  const c = new Cantiere();
  for (let n = 0; n < quante; n++) {
    const piano = Math.floor(n / 2), cala = 1 - 0.13 * piano;
    const la = (0.0072 + 0.003 * caso()) * cala, lb = (0.005 + 0.002 * caso()) * cala, sp = 0.0026 + 0.0012 * caso();
    const cx = (caso() - 0.5) * 0.007, cz = ((n % 2) - 0.5) * (0.0064 - 0.0016 * piano) + (caso() - 0.5) * 0.002;
    const cy = piano * 0.0027 + (piano > 0 ? 0.0004 * caso() : 0);
    const gy = verso + (caso() - 0.5) * 0.9, rolla = (caso() - 0.5) * 0.3 + (n % 2 ? 0.14 : -0.14) * piano, pende = (caso() - 0.5) * 0.24;
    const sfasa = caso() * TAU;
    const tono = 0.9 + 0.2 * caso();
    const uo = caso(), vo = caso();
    const raggi = [];
    for (let j = 0; j < LATI; j++) raggi.push(0.72 + 0.4 * caso()); // il contorno: una scheggia
    const cg = Math.cos(gy), sg = Math.sin(gy), cr = Math.cos(rolla), sr = Math.sin(rolla);
    const posa = (a, b, lato, ra, cotto) => {
      const h0 = lato * (sp / 2) * (cotto ? 0.86 : 1) + (lato > 0 ? 0.0005 * (1 - ra) : 0) + pende * a + (cotto ? 0.25 * ra * ra * Math.abs(a) : 0);
      const bb = b * cr - h0 * sr, hh = b * sr + h0 * cr;
      const sc = cotto ? 0.93 : 1;
      return [(cx + a * cg - bb * sg) * sc, cy * (cotto ? 1.25 : 1) + hh, (cz * (cotto ? 1.08 : 1) + a * sg + bb * cg) * sc];
    };
    const anello = (ra, lato, fianco) => {
      const fila = [];
      for (let j = 0; j < LATI; j++) {
        const th = (j / LATI) * TAU + sfasa;
        const a = Math.cos(th) * raggi[j] * la * ra, b = Math.sin(th) * raggi[j] * lb * ra;
        // sulle facce le fibre vanno per il lungo, sul bordo rotto attraversano lo spessore
        const u = fianco ? uo + (lato * sp) / 0.06 : uo + a / 0.03, v = fianco ? vo + (j / LATI) * 1.2 : vo + b / 0.03;
        const t = tono * (fianco ? (lato > 0 ? 1.04 : 0.86) : lato > 0 ? 1 : 0.6);
        const cotta = fianco ? per([0.8, 0.62, 0.48], tono) : mesc3(per([0.88, 0.74, 0.64], tono), [0.6, 0.4, 0.26], ra * ra * 0.6);
        fila.push(c.punto(posa(a, b, lato, ra, false), posa(a, b, lato, ra, true), [t, t * 0.985, t * 0.98], cotta, u, v));
      }
      return fila;
    };
    const centro = (lato) => {
      const t = tono * (lato > 0 ? 1 : 0.6);
      return c.punto(posa(0, 0, lato, 0, false), posa(0, 0, lato, 0, true), [t, t * 0.985, t * 0.98], per([0.88, 0.74, 0.64], tono), uo, vo);
    };
    c.ventaglio(centro(1), anello(0.93, 1, false), true, true);
    c.striscia(anello(0.93, 1, true), anello(1, -1, true), true, true);
    c.ventaglio(centro(-1), anello(1, -1, false), false, true);
  }
  return c.chiudi();
}

// ---------------------------------------------------------------- acciughe

/**
 * Un filetto d'acciuga: un nastro largo nove millimetri che si assottiglia verso la
 * coda, spesso al centro e sottile agli orli (un po' sfrangiati), curvo e appena
 * ritorto; sopra la carne bruna, sotto la pelle d'argento (in una variante è girato).
 * Cotto si scurisce e alza le punte.
 */
function faiAcciuga(k) {
  const r = creaRumore(9203 + k * 73), caso = r.caso;
  const L = 0.048 + 0.009 * caso(), W = 0.0043 + 0.0008 * caso(), H = 0.0013;
  const NL = 14;
  const arco = (caso() - 0.5) * 0.018, esse = (caso() - 0.5) * 0.005;
  const f = caso() * TAU;
  const rovescio = k % 3 === 2;
  const t0 = (caso() - 0.5) * 0.3, t1 = (caso() - 0.5) * 0.9;
  const SEZIONE = [[-1, 0], [-0.45, 1], [0.4, 0.8], [1, 0], [0.4, -0.55], [-0.45, -0.7]];
  const c = new Cantiere();
  const posa = (t, a, h, cotto) => {
    const mosso = 1 + 0.14 * (r(t * 9 + f, a > 0 ? 1.5 : 6.5) - 0.5) * 2;
    const w = W * (0.74 + 0.26 * scalino(0, 0.1, t)) * Math.pow(1 - Math.pow(t, 2.8), 0.55) * mosso * (cotto ? 0.9 : 1);
    const e = 2 * t - 1;
    const sx = (t - 0.5) * L * (cotto ? 0.93 : 1);
    const sz = arco * (1 - e * e) * (cotto ? 1.3 : 1) + esse * Math.sin(TAU * t);
    const sy = 0.0006 * Math.sin(t * 7 + f) + (cotto ? 0.003 * Math.pow(e, 4) + 0.0006 * Math.sin(t * 15 + f) : 0);
    const tau = t0 + (t1 - t0) * t * (cotto ? 1.3 : 1) + (rovescio ? Math.PI : 0);
    const zl = a * w, yl = h * H * Math.sqrt(w / W);
    return [sx, sy + zl * Math.sin(tau) + yl * Math.cos(tau), sz + zl * Math.cos(tau) - yl * Math.sin(tau)];
  };
  const sopra = [], sotto = [];
  for (let i = 0; i <= NL; i++) {
    const t = i / NL;
    const u = stringi(t, 0.01, 0.99);
    const chiazza = 0.85 + 0.3 * r(t * 6 + f, 3.3);
    const fs = [], fb = [];
    for (const j of [0, 1, 2, 3]) {
      const [a, h] = SEZIONE[j];
      fs.push(c.punto(posa(t, a, h, false), posa(t, a, h, true), [chiazza, chiazza, chiazza], per([1, 0.92, 0.85], chiazza), u, 0.52 + 0.46 * (a * 0.5 + 0.5)));
    }
    for (const j of [3, 4, 5, 0]) {
      const [a, h] = SEZIONE[j];
      fb.push(c.punto(posa(t, a, h, false), posa(t, a, h, true), [1, 1, 1], per([0.9, 0.84, 0.78], chiazza), u, 0.02 + 0.46 * (a * 0.5 + 0.5)));
    }
    sopra.push(fs); sotto.push(fb);
  }
  for (let i = 0; i < NL; i++) {
    c.striscia(sopra[i], sopra[i + 1], true);
    c.striscia(sotto[i], sotto[i + 1], true);
  }
  // il taglio dalla parte della testa
  c.tri.push(sopra[0][0], sopra[0][1], sopra[0][2], sopra[0][0], sopra[0][2], sopra[0][3], sotto[0][0], sotto[0][1], sotto[0][2], sotto[0][0], sotto[0][2], sotto[0][3]);
  return c.chiudi();
}

// ---------------------------------------------------------------- pomodorini

/**
 * Mezzo ciliegino: la cupola di buccia lucida e la faccia tagliata, con le logge dei
 * semi (dipinte nella tela, tre facce diverse). Di solito sta col taglio in su, un po'
 * storto; una variante è girata. Cotto si affloscia, la faccia si incava, la buccia raggrinza.
 */
function faiPomodorino(k) {
  const r = creaRumore(10301 + k * 79), caso = r.caso;
  const R = 0.0124 + 0.0013 * caso(), allunga = 1.03 + 0.1 * caso(), fondo = 0.88 + 0.16 * caso();
  const S = 16;
  const o = caso() * 40, fg = caso() * TAU;
  const girato = k % 4 === 2;
  const pende = (girato ? Math.PI : 0) + (caso() - 0.5) * 0.36, pende2 = (caso() - 0.5) * 0.3;
  const gf = (k * 2.4 + caso()) % TAU, specchio = k % 2 ? -1 : 1; // la faccia è una sola: ogni variante la gira a modo suo
  const c = new Cantiere();
  const metti = (p) => {
    // prima attorno a z, poi attorno a x
    const c1 = Math.cos(pende), s1 = Math.sin(pende), c2 = Math.cos(pende2), s2 = Math.sin(pende2);
    const x = p[0] * c1 - p[1] * s1, y = p[0] * s1 + p[1] * c1;
    return [x, y * c2 - p[2] * s2, y * s2 + p[2] * c2];
  };
  const orlo = (th) => R * (1 + 0.03 * Math.sin(3 * th + fg) - 0.05 * Math.pow(Math.max(0, -Math.cos(th)), 8));
  // la cupola
  const PSI = [0, 0.4, 0.8, 1.2];
  const cupola = PSI.map((psi, ip) => {
    const fila = [];
    for (let j = 0; j <= S; j++) {
      const th = (j / S) * TAU;
      const gobba = 1 + 0.035 * rumore3(r, Math.cos(th) * 1.5 + o, psi * 2 + o, Math.sin(th) * 1.5);
      const rr = orlo(th) * Math.cos(psi) * (ip === 0 ? 1 : gobba);
      const p = [Math.cos(th) * rr * allunga, -R * fondo * Math.sin(psi) * gobba, Math.sin(th) * rr];
      // cotta: più larga e bassa, con le pieghe che scendono dal taglio
      const grinza = 1 + 0.07 * Math.sin(th * 7 + fg) * Math.sin(psi * 2) + (ip === 0 ? -0.06 + 0.05 * Math.sin(th * 5 + o) : 0.08 * Math.cos(psi));
      const q = [p[0] * grinza, p[1] * 0.58 - (ip === 0 ? 0.0012 * (1 + Math.sin(th * 4 + o)) : 0), p[2] * grinza];
      const scotta = 0.6 + 0.5 * r(Math.cos(th) * 2 + o, Math.sin(th) * 2 + psi * 2 + o);
      const ru = 0.06 * (1 - psi / (Math.PI / 2));
      fila.push(c.punto(metti(p), metti(q), [1, 1, 1], [0.8 * scotta, 0.55 * scotta, 0.5 * scotta], 0.07 + Math.cos(th) * ru, 0.07 + Math.sin(th) * ru));
    }
    c.pari.push([fila[0], fila[S]]);
    return fila;
  });
  for (let i = 0; i < PSI.length - 1; i++) c.striscia(cupola[i], cupola[i + 1], true);
  const polo = [0, -R * fondo, 0];
  c.ventaglio(c.punto(metti(polo), metti([0, polo[1] * 0.58, 0]), [1, 1, 1], [0.7, 0.45, 0.4], 0.07, 0.07), cupola[PSI.length - 1], false);
  // la faccia tagliata
  const FR = [1, 0.72, 0.38], GIU = [0, 0.0003, 0.0007];
  const tagli = FR.map((fr, ia) => {
    const fila = [];
    for (let j = 0; j <= S; j++) {
      const th = (j / S) * TAU;
      const rr = orlo(th) * fr;
      const p = [Math.cos(th) * rr * allunga, -GIU[ia], Math.sin(th) * rr];
      const stringe = ia === 0 ? 0.94 + 0.05 * Math.sin(th * 5 + o) : 0.97;
      const q = [p[0] * stringe, -0.0012 * (ia === 0 ? 1 + Math.sin(th * 4 + o) : 0) - 0.0028 * (1 - fr * fr) - GIU[ia], p[2] * stringe];
      const asciutta = 0.75 + 0.3 * r(Math.cos(th) * 2 + o + 7, Math.sin(th) * 2 + fr * 3 + o);
      fila.push(c.punto(metti(p), metti(q), [1, 1, 1], mesc3(per([0.8, 0.6, 0.5], asciutta), [0.4, 0.16, 0.1], ia === 0 ? 0.6 : 0), 0.5 + Math.cos(th + gf) * fr * 0.47, 0.5 + specchio * Math.sin(th + gf) * fr * 0.47));
    }
    c.pari.push([fila[0], fila[S]]);
    return fila;
  });
  for (let i = 0; i < FR.length - 1; i++) c.striscia(tagli[i], tagli[i + 1], false);
  c.ventaglio(c.punto(metti([0, -0.0006, 0]), metti([0, -0.0034, 0]), [1, 1, 1], [0.72, 0.5, 0.42], 0.5, 0.5), tagli[FR.length - 1], true);
  return c.chiudi();
}

// ---------------------------------------------------------------- aglio

/**
 * Una fettina d'aglio tagliata per il lungo: una goccia un po' a mezzaluna (un fianco
 * è più dritto dell'altro), la punta da una parte e la radice mozza dall'altra, sottile
 * e appena imbarcata. Cotta si stringe, alza gli orli e li fa color nocciola.
 */
function faiAglio(k) {
  const r = creaRumore(11003 + k * 59), caso = r.caso;
  const S = 22;
  const ANELLI = [0.5, 0.88, 1];
  const taglia = [1, 0.86, 1.08, 0.94][k % 4];
  const a = 0.009 * taglia, b = (0.0056 + 0.0012 * caso()) * taglia, spesso = 0.0011 + 0.0003 * caso();
  const luna = (0.25 + 0.3 * caso()) * (caso() < 0.5 ? -1 : 1);
  const punta = 0.2 + 0.1 * caso();
  const f1 = caso() * TAU, f2 = caso() * TAU;
  const sella = 0.0003 + 0.0005 * caso(), alza = 0.0008 * caso(), al = caso() * TAU;
  // il contorno, in misure della fetta: x da −1 (la radice) a 1 (la punta)
  const contorno = (th) => {
    const ct = Math.cos(th), st = Math.sin(th);
    const mozza = ct < -0.9 ? -0.9 - (ct + 0.9) * 0.25 : ct; // la radice è tagliata
    const z = st * (1 - 0.22 * ct) * Math.pow((1 - ct) / 2, punta) * 1.28 * (1 + 0.04 * Math.sin(3 * th + f1));
    return [mozza, z];
  };
  const posa = (th, fr, lato, cotto) => {
    const [x0, z0] = contorno(th);
    const x = x0 * fr, z = z0 * fr + luna * (x * x - 0.35); // la mezzaluna: l'asse si piega
    const stringe = cotto ? 0.88 : 1;
    let y;
    if (cotto) y = 0.0026 * fr * fr * (1 + 0.45 * Math.sin(2 * th + f2)) + 0.0005 * Math.sin(5 * th + f1) * fr * fr;
    else y = sella * Math.sin(2 * th + f2) * fr * fr + alza * Math.pow(Math.max(0, Math.cos(th - al)) * fr, 3);
    const tondo = fr >= 1 ? spesso * 0.3 : 0;
    return { p: [x * a * stringe, y + (lato > 0 ? spesso / 2 - tondo : -spesso / 2 + tondo), z * b * stringe], u: 0.5 + 0.47 * x0 * fr, v: 0.5 + 0.47 * z0 * fr };
  };
  const c = new Cantiere();
  const vertice = (th, fr, lato, tinta, cotta) => {
    const cruda = posa(th, fr, lato, false);
    return c.punto(cruda.p, posa(th, fr, lato, true).p, tinta, cotta, cruda.u, cruda.v);
  };
  // crudo: l'orlo è più bagnato e trasparente; cotto: oro al centro, nocciola agli orli
  const cruda = [[1, 1, 1], [0.97, 0.97, 0.95], [0.84, 0.83, 0.74]];
  const cottaA = [[1, 0.84, 0.52], [0.92, 0.66, 0.34], [0.58, 0.33, 0.12]];
  const anello = (ia, lato) => {
    const fila = [];
    for (let j = 0; j < S; j++) {
      const th = (j / S) * TAU;
      const tosta = 0.84 + 0.32 * r(Math.cos(th) * 2 + f1, Math.sin(th) * 2 + ia * 3);
      fila.push(vertice(th, ANELLI[ia], lato, cruda[ia], per(cottaA[ia], tosta)));
    }
    return fila;
  };
  const sopra = [0, 1, 2].map((ia) => anello(ia, 1));
  c.ventaglio(vertice(0, 0, 1, [1, 1, 1], [1, 0.86, 0.56]), sopra[0], true, true);
  c.striscia(sopra[0], sopra[1], true, true);
  c.striscia(sopra[1], sopra[2], true, true);
  const sotto = anello(2, -1);
  c.striscia(sopra[2], sotto, true, true);
  c.ventaglio(vertice(0, 0, -1, [0.95, 0.95, 0.92], [0.9, 0.7, 0.4]), sotto, false, true);
  return c.chiudi(true);
}

// ---------------------------------------------------------------- capperi

/**
 * Un cappero: un bocciolo a goccia, grosso verso il picciolo (ne resta un mozzicone) e
 * a punta dall'altra parte, con i sepali che lo fanno appena a spicchi. Cotto si
 * raggrinzisce e scurisce.
 */
function faiCappero(k) {
  const r = creaRumore(12007 + k * 61), caso = r.caso;
  const S = 12;
  const L = 0.0076 + 0.0016 * caso(), R = 0.003 + 0.0006 * caso();
  const o = caso() * 40, fg = caso() * TAU;
  const pende = [0.1, 0.5, -0.25][k % 3] + (caso() - 0.5) * 0.2;
  const torto = (caso() - 0.5) * 2.4;
  const profilo = [[-L / 2 - 0.0009, 0, [0.9, 0.8, 0.6]], [-L / 2 - 0.0006, 0.0006, [1, 0.95, 0.8]]];
  for (const a of [0.1, 0.27, 0.48, 0.7, 0.88]) profilo.push([-Math.cos(a * Math.PI) * L / 2, R * Math.pow(Math.sin(a * Math.PI), 0.85) * (1 + 0.2 * Math.cos(a * Math.PI)), [1, 1, 1]]);
  profilo.push([L / 2, 0, [0.8, 0.8, 0.7]]);
  const cp = Math.cos(pende), sp = Math.sin(pende);
  const c = new Cantiere();
  const file = profilo.map(([x, rag, tinta], i) => {
    const fila = [];
    const quanti = rag === 0 ? 1 : S + 1;
    for (let j = 0; j < quanti; j++) {
      const fi = (j / S) * TAU;
      const corpo = i > 1 && rag > 0;
      const av = (i - 1) / 6;
      const spicchi = corpo ? 1 + 0.07 * Math.cos(3 * fi + torto * av + fg) * Math.sin(av * Math.PI) : 1;
      const gobba = corpo ? 1 + 0.06 * rumore3(r, x * 300 + o, Math.cos(fi) * 1.3 + o, Math.sin(fi) * 1.3) : 1;
      const grinza = corpo ? 1 - 0.16 * Math.pow(Math.abs(Math.sin(fi * 2.5 + fg + x * 400)), 2) * Math.sin(av * Math.PI) : 1;
      const posa = (rr, xx) => {
        const y = rr * Math.cos(fi), z = rr * Math.sin(fi);
        return [xx * cp - y * sp, xx * sp + y * cp, z];
      };
      const chiazza = corpo ? 0.88 + 0.24 * r(x * 500 + o, Math.cos(fi) * 1.2 + o) : 1;
      const cruda = per(tinta, chiazza);
      fila.push(c.punto(posa(rag * spicchi * gobba, x), posa(rag * spicchi * gobba * grinza * 0.92, x * 0.94), cruda, per(cruda, 0.92), j / S, i / (profilo.length - 1)));
    }
    if (quanti > 1) c.pari.push([fila[0], fila[S]]);
    return fila;
  });
  for (let i = 0; i < file.length - 1; i++) {
    const a = file[i], b = file[i + 1];
    if (a.length === 1) c.ventaglio(a[0], b, true);
    else if (b.length === 1) c.ventaglio(b[0], a, false);
    else c.striscia(a, b, true);
  }
  return c.chiudi(true);
}

// ---------------------------------------------------------------- gorgonzola

/**
 * Un dado di gorgonzola tagliato alla buona: un cubo dagli spigoli molli, un po'
 * schiacciato dal suo peso, con un angolo sbriciolato via. In forno fonde: si
 * allarga in una pozza bassa.
 */
function faiGorgonzola(k) {
  const r = creaRumore(13001 + k * 43), caso = r.caso;
  const { punti, facce } = icosfera(2);
  const lato = 0.0092 + 0.002 * caso();
  const sx = lato * (0.9 + 0.25 * caso()), sy = lato * (0.72 + 0.2 * caso()), sz = lato * (0.9 + 0.25 * caso());
  const o1 = caso() * 40, o2 = caso() * 40, o3 = caso() * 40;
  const az = caso() * TAU, el = 0.5 + 0.4 * caso();
  const via = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)], dove = 0.95 + 0.25 * caso();
  const tu = caso(), tv = caso();
  const alto = sy * 2 * 0.3;
  const c = new Cantiere();
  for (const d of punti) {
    const cubo = Math.pow(Math.pow(Math.abs(d[0]), 5) + Math.pow(Math.abs(d[1]), 5) + Math.pow(Math.abs(d[2]), 5), -0.2);
    const lento = rumore3(r, d[0] * 1.3 + o1, d[1] * 1.3 + o2, d[2] * 1.3 + o3);
    const svelto = rumore3(r, d[0] * 3 + o2, d[1] * 3 + o3, d[2] * 3 + o1);
    const g = cubo * (1 + 0.06 * lento + 0.04 * svelto);
    let p = [d[0] * g, d[1] * g, d[2] * g];
    // l'angolo sbriciolato: oltre il piano la pasta manca, e la rottura è granulosa
    const e = p[0] * via[0] + p[1] * via[1] + p[2] * via[2] - dove;
    const rotto = e > 0 ? 1 : 0;
    if (e > 0) { const t = e * 0.85 - 0.05 * svelto; p = [p[0] - via[0] * t, p[1] - via[1] * t, p[2] - via[2] * t]; }
    // si siede: la base è più larga della cima
    const siede = 1 + 0.1 * (1 - (p[1] + 1) / 2);
    const P = [p[0] * sx * siede, p[1] * sy, p[2] * sz * siede];
    const giro = Math.atan2(d[2], d[0]);
    const orlo = 1 + 0.22 * (r(Math.cos(giro) * 1.6 + o1, Math.sin(giro) * 1.6 + o2) - 0.5) * 2;
    const Q = [
      1.75 * (0.75 * d[0] * sx * orlo + 0.25 * P[0]),
      d[1] > 0 ? alto * Math.pow(d[1], 0.7) * (0.86 + 0.14 * lento) : alto * 0.05 * d[1],
      1.75 * (0.75 * d[2] * sz * orlo + 0.25 * P[2]),
    ];
    const ombra = 0.9 + 0.1 * scalino(-0.9, 0, p[1]);
    const tinta = mesc3([ombra, ombra, ombra * 0.97], [1.03, 1.02, 1], rotto * 0.6);
    const bordo = 1 - scalino(0, 0.4, d[1]);
    const fusa = per(mesc3([1, 0.94, 0.74], [1, 0.8, 0.46], bordo * 0.6), 0.96 + 0.06 * lento);
    c.punto(P, Q, tinta, fusa, (P[0] + P[2] * 0.6) / 0.045 + tu, (P[1] + P[2] * 0.5) / 0.045 + tv);
  }
  for (const f of facce) c.tri.push(f[0], f[1], f[2]);
  return c.chiudi();
}

// ---------------------------------------------------------------- mele

/**
 * Una fettina di mela a spicchio: una mezzaluna lunga cinque centimetri, la buccia
 * rossa sull'arco di fuori, il taglio del torsolo appena incavato di dentro, sottile e
 * un po' imbarcata. Cotta si ammorbidisce: si stende, si stringe, la polpa si fa
 * d'oro e la buccia bruna.
 */
function faiMela(k) {
  const r = creaRumore(14009 + k * 47), caso = r.caso;
  const NA = 14;
  const FR = [0, 0.5, 0.89, 0.925, 1];
  const R = 0.027 + 0.004 * caso(), apre = ((60 + 12 * caso()) * Math.PI) / 180;
  const spesso = 0.0022 + 0.0008 * caso(), conca = R * (0.05 + 0.08 * caso());
  const sella = 0.0008 + 0.0012 * caso(), f1 = caso() * TAU, torci = (caso() - 0.5) * 0.25;
  const tu = caso(), tv = caso();
  const z0 = R * Math.cos(apre), zm = (z0 + R) / 2;
  const posa = (i, fr, lato, cotto) => {
    const t = (i / NA) * 2 - 1, a = t * apre;
    const xi = R * Math.sin(apre) * t, zi = z0 + conca * (1 - t * t);
    const x = mescola(xi, R * Math.sin(a), fr), z = mescola(zi, R * Math.cos(a), fr) - zm;
    const sc = cotto ? 0.92 : 1;
    const y = cotto
      ? 0.0016 * t * t * t * t + 0.0005 * Math.sin(t * 5 + f1) + z * torci * t * 0.3
      : sella * (t * t - 0.4) * (1 + 0.3 * Math.sin(t * 3 + f1)) + z * torci * t;
    const sp = spesso * (cotto ? 0.8 : 1) * (0.5 + 0.9 * fr); // lo spicchio è più spesso verso la buccia
    return { p: [x * sc, y + lato * sp / 2, z * sc], u: x / 0.05 + tu, v: z / 0.05 + tv };
  };
  const c = new Cantiere();
  const POLPA = [1, 1, 1], BUCCIA = [0.74, 0.1, 0.09], POLPA_COTTA = [1, 0.84, 0.5], BUCCIA_COTTA = [0.36, 0.09, 0.06];
  const vertice = (i, fr, lato, tinta, cotta) => {
    const a = posa(i, fr, lato, false);
    const chiazza = 0.9 + 0.2 * r(i * 0.7 + f1, fr * 3 + lato);
    return c.punto(a.p, posa(i, fr, lato, true).p, tinta, per(cotta, chiazza), a.u, a.v);
  };
  const colonna = (lato, frs, tinte, cotte) => frs.map((fr, j) => { const f = []; for (let i = 0; i <= NA; i++) f.push(vertice(i, fr, lato, tinte[j], cotte[j])); return f; });
  // sopra: cinque file, le ultime due già rosse (dall'alto si vede il filo della buccia)
  const sopra = colonna(1, FR, [POLPA, POLPA, POLPA, BUCCIA, BUCCIA], [POLPA_COTTA, POLPA_COTTA, [0.86, 0.6, 0.3], BUCCIA_COTTA, BUCCIA_COTTA]);
  for (let j = 0; j < FR.length - 1; j++) c.striscia(sopra[j], sopra[j + 1], false);
  const sotto = colonna(-1, [0, 1], [[0.9, 0.9, 0.88], BUCCIA], [[0.9, 0.72, 0.42], BUCCIA_COTTA]);
  c.striscia(sotto[0], sotto[1], true);
  // la buccia e il taglio di dentro: vertici loro, perché lo spigolo sia netto
  const buccia = colonna(1, [1], [BUCCIA], [BUCCIA_COTTA])[0], bucciaGiu = colonna(-1, [1], [per(BUCCIA, 0.8)], [BUCCIA_COTTA])[0];
  c.striscia(buccia, bucciaGiu, true);
  const taglio = colonna(1, [0], [[0.96, 0.95, 0.9]], [[0.92, 0.74, 0.44]])[0], taglioGiu = colonna(-1, [0], [[0.9, 0.9, 0.86]], [[0.86, 0.68, 0.4]])[0];
  c.striscia(taglio, taglioGiu, false);
  return c.chiudi();
}

// ---------------------------------------------------------------- il magazzino

const FABBRICHE = {
  mozzarella: faiMozzarella,
  basilico: faiBasilico,
  salame: faiSalame,
  salamino: faiSalamino,
  prosciutto: faiProsciutto,
  funghi: faiFungo,
  olive: faiOliva,
  carciofi: faiCarciofo,
  tonno: faiTonno,
  acciughe: faiAcciuga,
  pomodorini: faiPomodorino,
  aglio: faiAglio,
  capperi: faiCappero,
  gorgonzola: faiGorgonzola,
  mele: faiMela,
};

const _risorse = new Map();
const _riserva = creaRumore(77).caso;

/** Geometrie e materiale condivisi di un tipo (creati una volta, alla prima richiesta). */
export function risorse(tipo) {
  let ris = _risorse.get(tipo);
  if (ris) return ris;
  const voce = INGREDIENTI[tipo], veste = VESTE[tipo];
  if (!voce || !veste) throw new Error(`Mani in pasta: il condimento «${tipo}» non c'è`);
  const geometrie = [];
  for (let k = 0; k < voce.varianti; k++) geometrie.push(FABBRICHE[tipo](k));
  const tele = teleIngrediente(tipo);
  const colore = trama(tele.colore, veste.ripete ? [1, 1] : null);
  const rilievo = tramaRilievo(tele.rilievo, veste.ripete ? [1, 1] : null);
  rilievo.anisotropy = 4;
  // solo chi è bagnato a chiazze (la mozzarella) ha anche la tela del ruvido
  const lucido = tele.lucido ? tramaRilievo(tele.lucido, veste.ripete ? [1, 1] : null) : null;
  const materiale = new THREE.MeshStandardMaterial({
    map: colore,
    normalMap: rilievo,
    normalScale: new THREE.Vector2(veste.rilievo[0], veste.rilievo[0]),
    roughnessMap: lucido,
    vertexColors: true,
    roughness: veste.ruvido[0],
    metalness: 0,
    envMapIntensity: veste.riflesso,
    emissive: veste.luce,
    side: veste.dueFacce ? THREE.DoubleSide : THREE.FrontSide,
  });
  materiale.name = `condimento-${tipo}`;
  ris = { geometrie, materiale, fisica: geometrie.map((g) => g.userData.fisica), tele: lucido ? [colore, rilievo, lucido] : [colore, rilievo] };
  _risorse.set(tipo, ris);
  return ris;
}

/**
 * Un pezzo nuovo: la geometria è condivisa, il materiale è una copia sua (cuocendo
 * cambia da solo). `caso` è una funzione che torna numeri fra 0 e 1: sceglie la
 * variante, il verso e una punta di tono, così due pezzi uguali non sono identici.
 */
export function creaPezzo(tipo, caso = _riserva) {
  const ris = risorse(tipo);
  const voce = INGREDIENTI[tipo];
  const variante = Math.min(ris.geometrie.length - 1, Math.floor(caso() * ris.geometrie.length));
  const mesh = new THREE.Mesh(ris.geometrie[variante], ris.materiale.clone());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.rotation.y = caso() * TAU;
  const f = ris.fisica[variante];
  mesh.userData = {
    tipo,
    variante,
    tono: 0.95 + 0.1 * caso(),
    fisica: { forma: voce.forma, raggio: f.raggio, mezzoAlto: f.mezzoAlto, lungo: f.lungo, massa: voce.massa, rimbalzo: voce.rimbalzo, attrito: voce.attrito },
  };
  cuociPezzo(mesh, 0);
  return mesh;
}

/**
 * Come cambia cuocendo: livello 0 crudo → 1 cotto giusto → 2 carbone. Fino a 1 la
 * forma cotta affiora (con i suoi colori), il lucido e il rilievo vanno ai valori del
 * cotto; oltre, tutto va verso il nero-bruno opaco. Si chiama spesso: non alloca niente.
 */
export function cuociPezzo(mesh, livello) {
  const d = mesh.userData, v = VESTE[d.tipo], m = mesh.material;
  if (!v || !m) return;
  const fino = stringi(livello), oltre = stringi(livello - 1);
  const nero = oltre * (2 - oltre);
  if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[0] = scalino(v.forma[0], v.forma[1], livello);
  const t = d.tono || 1;
  m.color.setRGB(
    mescola(mescola(1, v.cotto[0], fino), CARBONE[0], nero) * t,
    mescola(mescola(1, v.cotto[1], fino), CARBONE[1], nero) * t,
    mescola(mescola(1, v.cotto[2], fino), CARBONE[2], nero) * t,
  );
  m.roughness = mescola(mescola(v.ruvido[0], v.ruvido[1], fino), 0.96, nero);
  const ril = mescola(v.rilievo[0], v.rilievo[1], fino);
  m.normalScale.set(ril, ril);
  m.envMapIntensity = mescola(v.riflesso, 0.3, nero);
  m.emissiveIntensity = 1 - nero;
  d.livello = livello;
}

/** Libera il materiale clonato di un pezzo tolto dalla scena (le geometrie sono condivise e restano). */
export function buttaPezzo(mesh) {
  if (mesh && mesh.material) mesh.material.dispose();
}

/** Libera tutto (geometrie, materiali, tele) quando il gioco si chiude. */
export function buttaIngredienti() {
  for (const ris of _risorse.values()) {
    for (const g of ris.geometrie) g.dispose();
    ris.materiale.dispose();
    for (const t of ris.tele) t.dispose();
  }
  _risorse.clear();
}
