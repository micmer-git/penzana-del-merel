// Mani in pasta — dalla fotocamera alla mano nello spazio. Niente browser qui dentro:
// solo conti, provati in test/mani-geometria.test.mjs.
//
// MediaPipe dà due cose per ogni mano: 21 punti nell'immagine (0..1) e gli stessi
// 21 punti «nel mondo», in metri, centrati sulla mano e orientati come la vede la
// fotocamera. Mettendoli a confronto si ricava dov'è: una mano che nell'immagine
// è la metà, è al doppio della distanza.

/** Focale in pixel, dato il campo orizzontale della fotocamera. */
export function fuocale(larghezzaPx, campoGradi = 66) {
  return larghezzaPx / 2 / Math.tan((campoGradi * Math.PI) / 360);
}

/** Indici dei punti di MediaPipe che servono per nome. */
export const P = { polso: 0, pollice: 4, indiceBase: 5, indice: 8, medioBase: 9, anulareBase: 13, mignoloBase: 17 };
const PALMO = [0, 5, 9, 13, 17];

/**
 * Una mano nello spazio della fotocamera (x destra, y alto, -z davanti, metri).
 * `immagine` e `mondo` sono i due elenchi di 21 punti di MediaPipe, `w`/`h` la
 * misura del fotogramma, `f` la focale in pixel.
 * Torna `giunti` (63 numeri), il `palmo`, il punto del `pizzico` e la `distanza`.
 */
export function manoInCamera(immagine, mondo, w, h, f, esito = {}) {
  const n = 21;
  // Dove sta la mano: i punti «nel mondo» sono già orientati come li vede la
  // fotocamera, manca solo lo spostamento t. Ogni punto dà due equazioni lineari
  // (la proiezione in x e in y): 42 equazioni, 3 incognite, minimi quadrati.
  // Qui la y va in giù e la z si allontana, come in MediaPipe.
  let a00 = 0, a02 = 0, a11 = 0, a12 = 0, a22 = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const u = immagine[i].x * w - w / 2;
    const v = immagine[i].y * h - h / 2;
    const ru = u * mondo[i].z - f * mondo[i].x;
    const rv = v * mondo[i].z - f * mondo[i].y;
    a00 += f * f; a02 -= f * u; b0 += f * ru;
    a11 += f * f; a12 -= f * v; b1 += f * rv;
    a22 += u * u + v * v; b2 -= u * ru + v * rv;
  }
  // sistema 3×3 simmetrico con a01 = 0: si risolve a mano
  const det = a00 * (a11 * a22 - a12 * a12) - a02 * a02 * a11;
  let tx = 0, ty = 0, tz = 0;
  if (Math.abs(det) > 1e-12) {
    tz = (a00 * a11 * b2 - a02 * a11 * b0 - a00 * a12 * b1) / det;
    tx = (b0 - a02 * tz) / a00;
    ty = (b1 - a12 * tz) / a11;
  }
  if (!(tz > 0.08 && tz < 3)) {
    // conto degenere (mano di taglio, punti sovrapposti): si ripiega sulla
    // proporzione fra la mano in metri e la mano in pixel
    let px = 0, py = 0, mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
      px += (immagine[i].x * w) / n; py += (immagine[i].y * h) / n;
      mx += mondo[i].x / n; my += mondo[i].y / n;
    }
    let sm = 0, sp = 0;
    for (let i = 0; i < n; i++) {
      sm += (mondo[i].x - mx) ** 2 + (mondo[i].y - my) ** 2;
      sp += (immagine[i].x * w - px) ** 2 + (immagine[i].y * h - py) ** 2;
    }
    const metriPerPixel = sp > 1e-9 ? Math.sqrt(sm / sp) : 0;
    tz = f * metriPerPixel;
    tx = (px - w / 2) * metriPerPixel - mx;
    ty = (py - h / 2) * metriPerPixel - my;
  }

  const giunti = esito.giunti || new Float32Array(n * 3);
  let distanza = 0;
  for (let i = 0; i < n; i++) {
    giunti[i * 3] = tx + mondo[i].x;
    giunti[i * 3 + 1] = -(ty + mondo[i].y);
    giunti[i * 3 + 2] = -(tz + mondo[i].z);
    distanza += (tz + mondo[i].z) / n;
  }
  const palmo = esito.palmo || [0, 0, 0];
  palmo[0] = palmo[1] = palmo[2] = 0;
  for (const i of PALMO) {
    palmo[0] += giunti[i * 3] / PALMO.length;
    palmo[1] += giunti[i * 3 + 1] / PALMO.length;
    palmo[2] += giunti[i * 3 + 2] / PALMO.length;
  }
  const pizzico = esito.pizzico || [0, 0, 0];
  for (let k = 0; k < 3; k++) pizzico[k] = (giunti[P.pollice * 3 + k] + giunti[P.indice * 3 + k]) / 2;

  esito.giunti = giunti;
  esito.palmo = palmo;
  esito.pizzico = pizzico;
  esito.distanza = distanza;
  esito.rapporto = rapportoPizzico(mondo);
  return esito;
}

const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Distanza pollice–indice divisa per la lunghezza del palmo: non dipende da quanto è grande la mano. */
export function rapportoPizzico(mondo) {
  const palmo = dist3(mondo[P.polso], mondo[P.medioBase]) || 1e-6;
  return dist3(mondo[P.pollice], mondo[P.indice]) / palmo;
}

export const PIZZICO = { chiude: 0.3, apre: 0.5, attesa: 0.18 };

export function creaPizzico() {
  return { attivo: false, aperto: 0 };
}

/**
 * Il pizzico con la memoria: si chiude subito, si apre solo se le dita restano
 * larghe per un attimo. Senza questo, un fotogramma storto fa cadere il mestolo.
 * Torna 'preso', 'lasciato' oppure null.
 */
export function aggiornaPizzico(st, rapporto, dt) {
  if (!st.attivo) {
    if (rapporto < PIZZICO.chiude) {
      st.attivo = true;
      st.aperto = 0;
      return 'preso';
    }
    return null;
  }
  if (rapporto > PIZZICO.apre) {
    st.aperto += dt;
    if (st.aperto >= PIZZICO.attesa) {
      st.attivo = false;
      st.aperto = 0;
      return 'lasciato';
    }
  } else st.aperto = 0;
  return null;
}

/**
 * Filtro «one euro» su tre numeri: fermo quando la mano è ferma, pronto quando
 * si muove. (Casiez, Roussel, Vogel — CHI 2012.)
 */
export class FiltroEuro {
  constructor(taglioMinimo = 1.4, beta = 0.6, taglioDerivata = 1) {
    this.taglioMinimo = taglioMinimo;
    this.beta = beta;
    this.taglioDerivata = taglioDerivata;
    this.x = null;
    this.dx = [0, 0, 0];
  }

  azzera() {
    this.x = null;
    this.dx = [0, 0, 0];
  }

  filtra(v, dt) {
    if (!this.x || !(dt > 0)) {
      this.x = [v[0], v[1], v[2]];
      return this.x;
    }
    const alfa = (taglio) => {
      const tau = 1 / (2 * Math.PI * taglio);
      return 1 / (1 + tau / dt);
    };
    const ad = alfa(this.taglioDerivata);
    let velocita = 0;
    for (let k = 0; k < 3; k++) {
      const d = (v[k] - this.x[k]) / dt;
      this.dx[k] += ad * (d - this.dx[k]);
      velocita += this.dx[k] ** 2;
    }
    const a = alfa(this.taglioMinimo + this.beta * Math.sqrt(velocita));
    for (let k = 0; k < 3; k++) this.x[k] += a * (v[k] - this.x[k]);
    return this.x;
  }
}

/**
 * Una mano di riserva, per il mouse e per le prove: 21 punti in metri attorno al
 * palmo, dita in avanti (-z), palmo in giù. `chiusa` va da 0 (aperta) a 1 (pizzico).
 */
const APERTA = [
  [0, 0, 0.075],
  [0.03, -0.004, 0.05], [0.052, -0.006, 0.025], [0.066, -0.008, 0.0], [0.075, -0.01, -0.022],
  [0.028, 0, -0.02], [0.031, -0.002, -0.058], [0.032, -0.004, -0.082], [0.033, -0.006, -0.102],
  [0.006, 0, -0.025], [0.006, -0.002, -0.067], [0.006, -0.004, -0.094], [0.006, -0.006, -0.116],
  [-0.014, 0, -0.02], [-0.017, -0.002, -0.058], [-0.018, -0.004, -0.083], [-0.019, -0.006, -0.104],
  [-0.032, 0, -0.01], [-0.038, -0.002, -0.038], [-0.041, -0.004, -0.056], [-0.043, -0.006, -0.073],
];
const CHIUSA = APERTA.map((p) => p.slice());
CHIUSA[2] = [0.054, -0.01, 0.018];
CHIUSA[3] = [0.06, -0.022, -0.012];
CHIUSA[4] = [0.049, -0.034, -0.042];
CHIUSA[6] = [0.033, -0.014, -0.054];
CHIUSA[7] = [0.04, -0.028, -0.06];
CHIUSA[8] = [0.046, -0.037, -0.05];
for (const i of [10, 11, 12, 14, 15, 16, 18, 19, 20]) CHIUSA[i][1] -= 0.012 * ((i % 4) || 4) * 0.6;

export function manoDiRiserva(palmo, chiusa, giunti, specchio = 1) {
  const g = giunti || new Float32Array(63);
  // il centro del palmo nel modello: media dei punti 0, 5, 9, 13, 17 della mano aperta
  const ox = -0.0024 * specchio, oz = 0;
  for (let i = 0; i < 21; i++) {
    const a = APERTA[i], c = CHIUSA[i];
    g[i * 3] = palmo[0] + (a[0] + (c[0] - a[0]) * chiusa) * specchio - ox;
    g[i * 3 + 1] = palmo[1] + a[1] + (c[1] - a[1]) * chiusa;
    g[i * 3 + 2] = palmo[2] + a[2] + (c[2] - a[2]) * chiusa - oz;
  }
  return g;
}

/** Le ossa da disegnare: coppie di indici dei 21 punti. */
export const OSSA = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
