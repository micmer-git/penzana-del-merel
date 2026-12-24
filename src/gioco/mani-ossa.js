// Mani in pasta — la mano con la pelle, in pose pulite.
//
// La mano è il modello «generic hand» di WebXR: 25 ossa, tutte sorelle, ognuna con
// posizione e rotazione nello spazio della mano. Fino alla terza mano ogni osso
// veniva messo SUL punto misurato da MediaPipe: dal viso le dita si vedono di
// scorcio, la profondità balla, e le falangi si allungavano e accorciavano a ogni
// fotogramma — la mano «deforme» che Michele ha visto nel visore.
//
// Ora la mano non si ricostruisce: si DISEGNA. Le falangi hanno la lunghezza del
// modello e basta; le dita si piegano solo attorno ai loro assi; la posa è una
// miscela di poche pose scritte da noi (aperta, piatta, pizzico, pugno su un
// manico), due delle quali risolte coi conti perché le punte si tocchino davvero.
// Dal sensore arrivano solo dov'è la mano, com'è girato il palmo e quanto è chiusa.
//
// Niente browser qui dentro: solo conti, provati in test/mani-ossa.test.mjs.

import { Matrix4, Quaternion, Vector3 } from 'three';

/** Per ogni dito: l'osso vicino al polso che MediaPipe non vede, le giunture, e i punti di MediaPipe. */
export const DITA = [
  { nomi: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], punti: [1, 2, 3, 4] },
  ...['index', 'middle', 'ring', 'pinky'].map((d, i) => ({
    meta: `${d}-finger-metacarpal`,
    nomi: [`${d}-finger-phalanx-proximal`, `${d}-finger-phalanx-intermediate`, `${d}-finger-phalanx-distal`, `${d}-finger-tip`],
    punti: [5 + i * 4, 6 + i * 4, 7 + i * 4, 8 + i * 4],
  })),
];

const GRADI = Math.PI / 180;
const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _n = new Vector3(), _d = new Vector3(), _e = new Vector3();
const _m = new Matrix4();
const _q = new Quaternion(), _s = new Quaternion();

/** La rotazione del palmo, dai tre punti che non si piegano: polso, nocca dell'indice, nocca del mignolo. */
export function telaioPalmo(polso, indice, mignolo, esito = new Quaternion()) {
  _a.copy(indice).sub(polso);
  _b.copy(mignolo).sub(polso);
  _n.crossVectors(_a, _b);
  if (_n.lengthSq() < 1e-12) return esito.identity();
  _n.normalize();
  _c.copy(_a).add(_b).normalize(); // verso le dita
  _d.crossVectors(_n, _c); // di lato
  _m.makeBasis(_c, _d, _n);
  return esito.setFromRotationMatrix(_m);
}

const _p0 = new Vector3(), _p1 = new Vector3(), _p2 = new Vector3();

/**
 * Il telaio del palmo da 63 numeri. Le nocche si mediano a due a due (indice con
 * medio, anulare con mignolo): lo stesso telaio, con metà del rumore. Torna false
 * se la mano è di taglio e i punti stanno in fila (il telaio non si tocca).
 */
export function telaioDaGiunti(g, esito) {
  _p0.set(g[0], g[1], g[2]);
  _p1.set((g[15] + g[27]) / 2, (g[16] + g[28]) / 2, (g[17] + g[29]) / 2);
  _p2.set((g[39] + g[51]) / 2, (g[40] + g[52]) / 2, (g[41] + g[53]) / 2);
  _a.copy(_p1).sub(_p0);
  _b.copy(_p2).sub(_p0);
  const largo = _a.length() * _b.length();
  if (!(largo > 1e-9) || _n.crossVectors(_a, _b).length() < 0.05 * largo) return false;
  telaioPalmo(_p0, _p1, _p2, esito);
  return true;
}

/**
 * Da che parte sta il palmo: +1 se la normale di `telaioPalmo` esce dal dorso
 * (mano sinistra), -1 se esce dal palmo (destra), 0 se non si capisce. Si legge
 * da come si chiudono le dita e il pollice, che vanno sempre verso il palmo.
 */
export function latoDaGiunti(g) {
  const p = (i, v) => v.set(g[i * 3], g[i * 3 + 1], g[i * 3 + 2]);
  p(5, _a).sub(p(0, _e));
  p(17, _b).sub(_e);
  _n.crossVectors(_a, _b);
  const palmo = p(9, _c).distanceTo(_e) || 1e-6;
  if (_n.lengthSq() < 1e-14) return 0;
  _n.normalize();
  let somma = 0;
  for (const [punta, base] of [[8, 5], [12, 9], [16, 13], [20, 17], [4, 1]]) somma += p(punta, _c).sub(p(base, _d)).dot(_n);
  const quanto = somma / palmo / 5;
  // le dita vanno verso il palmo: se vanno contro la normale, la normale esce dal dorso
  return Math.abs(quanto) < 0.06 ? 0 : quanto < 0 ? 1 : -1;
}

/**
 * Quanto sono piegate medio, anulare e mignolo: 0 dritte, e cresce chiudendole (a
 * pugno fa circa 0,5). È uno meno la distanza fra la punta e il polso, divisa per
 * quanto è lungo il dito: non dipende da come è girata la mano né da quanto è
 * grande, e tre dita insieme ballano meno di una. Che posa sia lo dice la taratura
 * dello scheletro (`pugnoDaPiega`, `stesaDaPiega`).
 */
export function piegaDita(g) {
  const d = (i, j) => Math.hypot(g[i * 3] - g[j * 3], g[i * 3 + 1] - g[j * 3 + 1], g[i * 3 + 2] - g[j * 3 + 2]);
  let somma = 0;
  for (const m of [9, 13, 17]) {
    const lungo = d(m, 0) + d(m + 1, m) + d(m + 2, m + 1) + d(m + 3, m + 2);
    if (!(lungo > 1e-6)) return 0;
    somma += 1 - Math.min(1, d(m + 3, 0) / lungo);
  }
  return somma / 3;
}

/** Oltre questo, a mano quasi ferma, un cambio di rotazione in un fotogramma è un errore del riconoscimento. */
const SALTO = 70 * GRADI;

/**
 * Il filtro della rotazione del palmo: come il «one euro» delle posizioni, ferma
 * il tremolio quando la mano è ferma e non resta indietro quando gira. In più
 * scarta i salti assurdi (la mano che si ribalta per un fotogramma).
 *
 * Quanto corre lo decide la velocità di rotazione fra una misura e l'altra, a sua
 * volta filtrata: il tremolio va di qua e di là e si annulla, un giro vero no.
 */
export class FiltroRotazione {
  constructor(taglioMinimo = 1.3, beta = 1.1, taglioVelocita = 1) {
    this.taglioMinimo = taglioMinimo;
    this.beta = beta;
    this.taglioVelocita = taglioVelocita;
    this.q = new Quaternion();
    this.vuoto = true;
    this._scarti = 0;
    this._prima = new Quaternion(); // la misura di prima
    this._w = new Vector3(); // la velocità di rotazione filtrata (rad/s, come vettore)
  }

  azzera() {
    this.vuoto = true;
    this._scarti = 0;
  }

  /** `q` è la rotazione misurata, `dt` il tempo dalla misura prima, `ferma` se la mano quasi non si sposta. */
  filtra(q, dt, ferma = false) {
    if (this.vuoto || !(dt > 0)) {
      this.q.copy(q);
      this._prima.copy(q);
      this._w.set(0, 0, 0);
      this.vuoto = false;
      return this.q;
    }
    if (this.q.angleTo(q) > SALTO && ferma && this._scarti < 3) {
      this._scarti++; // si aspetta che lo confermi: se è vero, fra tre fotogrammi passa
      return this.q;
    }
    this._scarti = 0;
    // di quanto ha girato dalla misura di prima, come vettore (asse × angolo)
    _q.copy(this._prima).invert().multiply(q);
    const seno = Math.hypot(_q.x, _q.y, _q.z);
    const k = seno > 1e-9 ? (2 * Math.atan2(seno, Math.abs(_q.w)) / seno) * (_q.w < 0 ? -1 : 1) / dt : 0;
    const a = 1 / (1 + 1 / (2 * Math.PI * this.taglioVelocita * dt));
    this._w.x += (_q.x * k - this._w.x) * a;
    this._w.y += (_q.y * k - this._w.y) * a;
    this._w.z += (_q.z * k - this._w.z) * a;
    this._prima.copy(q);
    const taglio = this.taglioMinimo + this.beta * this._w.length();
    this.q.slerp(q, 1 / (1 + 1 / (2 * Math.PI * taglio * dt)));
    return this.q;
  }
}

// ------------------------------------------------------------------ le pose

/** Quanti numeri ha una posa: 4 dita × (nocca, mezzo, punta, largo) + il pollice (base in tre versi, nocca, punta). */
export const N_ANGOLI = 21;
const POLLICE = 16;

/**
 * Le pose scritte a mano, in gradi. Per le quattro dita, dall'indice al mignolo:
 * [nocca, giuntura di mezzo, ultima, apertura di lato (+ verso il mignolo)].
 * Per il pollice: [la base che si chiude sul palmo, la base che viene avanti,
 * la torsione, la nocca, l'ultima]. Pizzico e pugno partono da qui e poi i conti
 * li portano a toccare.
 */
export const POSE = {
  // rilassata: una mano ferma non è una tavola
  aperta: { dita: [[13, 20, 10, -2], [12, 23, 12, 0], [15, 25, 13, 1], [19, 26, 13, 3]], pollice: [4, 10, 4, 6, 10] },
  // per premere l'impasto: dita dritte, appena larghe
  // (le nocche restano appena su: così toccano insieme le punte e la base del pollice, come quando si preme davvero)
  piatta: { dita: [[12, 3, 1, -5], [15, 3, 1, 0], [15, 3, 1, 3], [14, 4, 1, 8]], pollice: [0, -22, 0, 2, 2] },
  // le tre dita che non pizzicano si raccolgono nel palmo, più in su delle punte che lavorano
  pizzico: { dita: [[48, 46, 23, -4], [62, 74, 38, 0], [66, 78, 40, 0], [70, 80, 40, 1]], pollice: [18, 38, 25, 12, 18] },
  // a pugno senza niente in mano
  chiusa: { dita: [[76, 96, 60, 0], [80, 100, 62, 0], [82, 100, 62, 0], [84, 98, 60, 0]], pollice: [26, 34, 22, 26, 40] },
};

/** Fin dove arriva ogni giuntura (gradi): i conti non escono da qui. */
const LIMITI = { nocca: [-5, 92], mezzo: [0, 112], ultima: [0, 82] };
const LIMITI_POLLICE = [[-12, 55], [-8, 75], [-25, 75], [-5, 60], [-8, 80]];

/**
 * Di quanto il manico passa più avanti sotto il mignolo che sotto l'indice (metri):
 * le nocche stanno su una linea storta, e senza questo il polso guarderebbe la
 * testa dell'attrezzo invece di stare di fianco.
 */
const SBIECO = 0.007;
/**
 * Dove sta il manico rispetto alle nocche, in raggi: un po' indietro, nella piega
 * del palmo. Più avanti le dita lo terrebbero a uncino, con le nocche dritte.
 */
const NEL_PALMO = -0.55;
/** Il raggio del manico più sottile che si stringe (quello del mestolo). */
export const MANICO_SOTTILE = 0.0065;
/** Mezzo spessore di un dito alla nocca, a metà e in punta: serve a non far entrare la pelle nel manico. */
const SPESSO = [0.0098, 0.0086, 0.0074];

function daGradi({ dita, pollice }) {
  const a = new Float32Array(N_ANGOLI);
  dita.forEach((d, i) => d.forEach((v, k) => { a[i * 4 + k] = v * GRADI; }));
  pollice.forEach((v, k) => { a[POLLICE + k] = v * GRADI; });
  return a;
}

/** Ricerca a passi che si stringono: poche incognite, un conto leggero, nessun caso. */
function minimizza(costo, x, limiti, passo = 8 * GRADI) {
  let meglio = costo(x);
  for (let giro = 0; giro < 160 && passo > 0.03 * GRADI; giro++) {
    let mosso = false;
    for (let i = 0; i < x.length; i++) {
      const prima = x[i];
      for (const verso of [1, -1]) {
        x[i] = Math.min(limiti[i][1], Math.max(limiti[i][0], prima + verso * passo));
        const c = costo(x);
        if (c < meglio - 1e-12) {
          meglio = c;
          mosso = true;
          break;
        }
        x[i] = prima;
      }
    }
    if (!mosso) passo *= 0.6;
  }
  return meglio;
}

const dalSegmento = (p, a, b) => {
  _d.copy(b).sub(a);
  const t = Math.min(1, Math.max(0, _e.copy(p).sub(a).dot(_d) / _d.lengthSq()));
  return _e.copy(a).addScaledVector(_d, t).distanceTo(p);
};

const X_MENO = new Vector3(-1, 0, 0), Y_PIU = new Vector3(0, 1, 0);

export class Scheletro {
  /**
   * `ossa` è { nome: oggetto con position, quaternion, scale } — le ossa del modello,
   * lette nella posa di riposo. Qualsiasi oggetto di three va bene.
   * `manico`: il raggio (metri) del manico attorno a cui si chiude la posa `pugno`.
   */
  constructor(ossa, { manico = 0.0135 } = {}) {
    this.ossa = ossa;
    this.riposo = {};
    for (const [nome, o] of Object.entries(ossa)) this.riposo[nome] = { p: o.position.clone(), q: o.quaternion.clone() };
    const r = this.riposo;
    this.nomi = ['wrist', ...DITA.flatMap((d) => [...(d.meta ? [d.meta] : []), ...d.nomi])];
    this.completo = this.nomi.every((n) => r[n]);
    if (!this.completo) return;
    this._prepara();
    this.pose = this._risolvi(manico);
    this._tara();
    this.angoli = new Float32Array(this.pose.aperta);
    this.cinematica(this.angoli);
  }

  // ---------------------------------------------------------------- com'è fatta la mano

  _prepara() {
    const r = this.riposo;
    // le 21 giunture a riposo, nell'ordine di MediaPipe
    this.riposoGiunti = new Float32Array(63);
    r.wrist.p.toArray(this.riposoGiunti, 0);
    for (const d of DITA) d.punti.forEach((i, k) => r[d.nomi[k]].p.toArray(this.riposoGiunti, i * 3));
    const telaio = new Quaternion();
    telaioDaGiunti(this.riposoGiunti, telaio);
    /** Porta dal telaio misurato alla rotazione della mano: P = telaio · _palmoRiposo. */
    this._palmoRiposo = telaio.clone().invert();
    const normale = new Vector3(0, 0, 1).applyQuaternion(telaio);
    // a riposo il pollice sta dalla parte del palmo: da lì si sa da che parte guarda
    const pollice = r['thumb-tip'].p.clone().sub(r.wrist.p).dot(normale);
    /** +1 la sinistra (la normale del telaio esce dal dorso), −1 la destra. */
    this.lato = pollice < 0 ? 1 : -1;
    this.versoPalmo = normale.clone().multiplyScalar(-this.lato);
    this.versoDita = new Vector3(1, 0, 0).applyQuaternion(telaio);
    this.versoMignolo = r['pinky-finger-phalanx-proximal'].p.clone().sub(r['index-finger-phalanx-proximal'].p).normalize();
    /** Il centro del palmo: la media di polso e nocche, come lo misura mani-geometria. */
    this.palmoLocale = new Vector3();
    for (const i of [0, 5, 9, 13, 17]) this.palmoLocale.add(_a.fromArray(this.riposoGiunti, i * 3));
    this.palmoLocale.multiplyScalar(1 / 5);

    // ogni dito: dove stanno le giunture, attorno a cosa si piegano
    this.catene = DITA.map((d, i) => {
      const p = d.nomi.map((n) => r[n].p.clone());
      const q = d.nomi.map((n) => r[n].q.clone());
      // l'asse x dell'osso è quello della giuntura (WebXR Hand Input): girando attorno a −x il dito si chiude
      const assi = [0, 1, 2].map((k) => X_MENO.clone().applyQuaternion(q[k]).normalize());
      const dorso = [0, 1, 2].map((k) => Y_PIU.clone().applyQuaternion(q[k]).normalize());
      const lungo = p[1].clone().sub(p[0]).normalize();
      const c = { p, q, assi, dorso, lungo, segmenti: [0, 1, 2].map((k) => p[k + 1].clone().sub(p[k])) };
      if (i === 0) {
        // il pollice: alla base gira in tre versi. I segni si scelgono guardando la mano, così destra e sinistra sono speculari
        c.avanti = dorso[0].clone();
        if (_a.crossVectors(c.avanti, lungo).dot(this.versoPalmo) < 0) c.avanti.negate(); // + = viene davanti al palmo
        c.torsione = lungo.clone().multiplyScalar(-this.lato); // + = il polpastrello si gira verso le dita
      } else {
        for (let k = 0; k < 3; k++) if (_a.crossVectors(assi[k], c.segmenti[k]).dot(this.versoPalmo) < 0) assi[k].negate();
        c.largo = dorso[0].clone();
        if (_a.crossVectors(c.largo, lungo).dot(this.versoMignolo) < 0) c.largo.negate(); // + = verso il mignolo
      }
      return c;
    });

    /** Le 21 giunture nello spazio della mano, per la posa corrente. */
    this.locali = Array.from({ length: 21 }, () => new Vector3());
    this.locali[0].copy(r.wrist.p);
    /** La rotazione di ogni falange rispetto al riposo, per la posa corrente: [dito][giuntura]. */
    this.giri = DITA.map(() => [new Quaternion(), new Quaternion(), new Quaternion()]);
    this.pizzicoLocale = new Vector3();
    this._P = new Quaternion();
    this._t = new Vector3();
  }

  // ---------------------------------------------------------------- dagli angoli alle giunture

  /**
   * La posa nello spazio della mano: riempie `locali` (21 giunture), `giri` e
   * `pizzicoLocale`. Le falangi girano e basta: la loro lunghezza è quella di riposo.
   */
  cinematica(angoli = this.angoli) {
    for (let i = 0; i < 5; i++) {
      const c = this.catene[i], C = this.giri[i], punti = DITA[i].punti;
      if (i === 0) {
        // la base del pollice: prima la torsione, poi viene avanti, poi si chiude sul palmo
        C[0].setFromAxisAngle(c.assi[0], angoli[POLLICE])
          .multiply(_q.setFromAxisAngle(c.avanti, angoli[POLLICE + 1]))
          .multiply(_q.setFromAxisAngle(c.torsione, angoli[POLLICE + 2]));
        C[1].copy(C[0]).multiply(_q.setFromAxisAngle(c.assi[1], angoli[POLLICE + 3]));
        C[2].copy(C[1]).multiply(_q.setFromAxisAngle(c.assi[2], angoli[POLLICE + 4]));
      } else {
        const k = (i - 1) * 4;
        // prima si allarga nel piano della mano, poi si piega attorno alla nocca
        C[0].setFromAxisAngle(c.assi[0], angoli[k]).multiply(_q.setFromAxisAngle(c.largo, angoli[k + 3]));
        C[1].copy(C[0]).multiply(_q.setFromAxisAngle(c.assi[1], angoli[k + 1]));
        C[2].copy(C[1]).multiply(_q.setFromAxisAngle(c.assi[2], angoli[k + 2]));
      }
      const l = this.locali;
      l[punti[0]].copy(c.p[0]);
      for (let k = 0; k < 3; k++) l[punti[k + 1]].copy(c.segmenti[k]).applyQuaternion(C[k]).add(l[punti[k]]);
    }
    this.pizzicoLocale.copy(this.locali[4]).add(this.locali[8]).multiplyScalar(0.5);
    return this.locali;
  }

  /** Da che parte guarda il polpastrello dell'ultima falange di un dito (0 = pollice), nella posa corrente. */
  _polpastrello(dito, esito) {
    return esito.copy(this.catene[dito].dorso[2]).applyQuaternion(this.giri[dito][2]).negate();
  }

  // ---------------------------------------------------------------- le pose risolte coi conti

  _risolvi(raggioManico) {
    const pose = {};
    for (const [nome, p] of Object.entries(POSE)) pose[nome] = daGradi(p);
    const l = this.locali;
    const pad = new Vector3(), pad2 = new Vector3(), verso = new Vector3();

    // ---- il pizzico: le punte di pollice e indice alla distanza di due polpastrelli che si toccano
    const pizzica = (partenza, distanza) => {
      const posa = new Float32Array(partenza);
      const x = [posa[0], posa[1], ...posa.subarray(POLLICE, POLLICE + 5)];
      const x0 = x.slice();
      const limiti = [LIMITI.nocca, LIMITI.mezzo, ...LIMITI_POLLICE].map(([a, b]) => [a * GRADI, b * GRADI]);
      const metti = (v) => {
        posa[0] = v[0];
        posa[1] = v[1];
        posa[2] = v[1] * 0.5; // l'ultima falange segue quella di mezzo
        for (let k = 0; k < 5; k++) posa[POLLICE + k] = v[2 + k];
      };
      minimizza((v) => {
        metti(v);
        this.cinematica(posa);
        const d = l[4].distanceTo(l[8]);
        let costo = 4e4 * (d - distanza) ** 2;
        // i due polpastrelli si guardano: ognuno guarda la punta dell'altro
        verso.copy(l[8]).sub(l[4]).normalize();
        costo += 0.35 * (1 - this._polpastrello(0, pad).dot(verso)) + 0.35 * (1 + this._polpastrello(1, pad2).dot(verso));
        // e fra le pose che si toccano, quella più vicina a come si pizzica davvero
        for (let i = 0; i < v.length; i++) costo += 0.12 * ((v[i] - x0[i]) / (30 * GRADI)) ** 2;
        return costo;
      }, x, limiti);
      metti(x);
      return posa;
    };
    pose.pizzico = pizzica(pose.pizzico, 0.016);
    /** Lo stesso pizzico con le punte larghe 4 cm: per tenere un pezzo senza entrarci. */
    pose.pizzicoLargo = pizzica(pose.pizzico, 0.04);

    // ---- il pugno: le quattro dita si avvolgono a un manico che passa nel palmo, lungo le nocche
    const stringi = (R) => {
    const nocche = [5, 9, 13, 17].map((i) => _a.fromArray(this.riposoGiunti, i * 3).clone());
    // l'asse del manico: sotto le nocche dell'indice e del mignolo, staccato dal palmo di un raggio e della pelle
    const sotto = (i, quanto) => nocche[i].clone()
      .addScaledVector(this.versoPalmo, quanto)
      .addScaledVector(this.catene[i + 1].lungo, NEL_PALMO * (R + SPESSO[0]) + (i === 3 ? SBIECO : 0));
    let stacco = R + SPESSO[0] + 0.001;
    const asse = new Vector3(), capo = new Vector3(), centri = [0, 1, 2, 3].map(() => new Vector3());
    for (let giro = 0; giro < 12; giro++) {
      capo.copy(sotto(3, stacco));
      asse.copy(sotto(0, stacco)).sub(capo).normalize(); // dal mignolo all'indice
      let stretto = 0;
      for (let i = 0; i < 4; i++) {
        // dove l'asse attraversa il piano in cui si piega quel dito
        const a = this.catene[i + 1].assi[0];
        const t = _b.copy(nocche[i]).sub(capo).dot(a) / (asse.dot(a) || 1e-6);
        centri[i].copy(capo).addScaledVector(asse, t);
        stretto = Math.max(stretto, R + SPESSO[0] - centri[i].distanceTo(nocche[i]));
      }
      if (stretto <= 0) break;
      stacco += stretto + 0.0005; // una nocca finirebbe dentro il manico: lo si allontana
    }
    const pugno = new Float32Array(pose.chiusa);
    for (let i = 0; i < 4; i++) {
      const k = i * 4, punti = DITA[i + 1].punti;
      pugno[k] = pugno[k + 1] = pugno[k + 2] = 0;
      pugno[k + 3] = 0;
      // ogni falange si chiude finché tocca il manico
      [LIMITI.nocca, LIMITI.mezzo, LIMITI.ultima].forEach((limite, j) => {
        let scelto = limite[1] * GRADI;
        for (let gradi = 0; gradi <= limite[1]; gradi += 0.5) {
          pugno[k + j] = gradi * GRADI;
          this.cinematica(pugno);
          if (dalSegmento(centri[i], l[punti[j]], l[punti[j + 1]]) <= R + SPESSO[j]) {
            scelto = gradi * GRADI;
            break;
          }
        }
        pugno[k + j] = scelto;
      });
    }
    // il pollice gira attorno al manico dall'altra parte, e si ferma di fianco alla punta dell'indice
    {
      this.cinematica(pugno);
      // dal manico alla punta dell'indice: lì accanto, sulla pelle del manico, va il polpastrello del pollice
      const fuori = (p, esito) => {
        esito.copy(p).sub(capo);
        return esito.addScaledVector(asse, -esito.dot(asse));
      };
      const meta = fuori(l[8], new Vector3()).normalize().multiplyScalar(R + SPESSO[2])
        .add(centri[0]).addScaledVector(asse, 0.017);
      const grosso = [0.0105, 0.0092, 0.0078]; // il pollice è più grosso delle altre dita
      const x = Array.from(pugno.subarray(POLLICE, POLLICE + 5));
      const x0 = x.slice();
      minimizza((v) => {
        for (let j = 0; j < 5; j++) pugno[POLLICE + j] = v[j];
        this.cinematica(pugno);
        let costo = 1.5e4 * l[4].distanceToSquared(meta);
        // nessuna falange attraversa il manico
        for (let k = 0; k < 3; k++) {
          for (let passo = 0; passo <= 3; passo++) {
            _b.copy(l[1 + k]).lerp(l[2 + k], passo / 3);
            const dentro = R + grosso[k] - fuori(_b, _a).length();
            if (dentro > 0) costo += 6e4 * dentro * dentro;
          }
        }
        // il polpastrello guarda il manico
        costo += 0.3 * (1 + this._polpastrello(0, pad).dot(fuori(l[4], _a).normalize()));
        for (let j = 0; j < 5; j++) costo += 0.06 * ((v[j] - x0[j]) / (30 * GRADI)) ** 2;
        return costo;
      }, x, LIMITI_POLLICE.map(([a, b]) => [a * GRADI, b * GRADI]));
      for (let j = 0; j < 5; j++) pugno[POLLICE + j] = x[j];
    }
    return {
      posa: pugno,
      centro: centri[0].clone().add(centri[3]).multiplyScalar(0.5),
      asse: asse.clone().negate(),
      dorso: this.versoPalmo.clone().negate(),
      raggio: R,
    };
    };
    /**
     * Il manico nelle pose a pugno, nello spazio della mano: un punto del suo asse
     * (a metà fra le quattro dita), l'asse verso la testa dell'attrezzo e da che
     * parte guarda il dorso. L'attrezzo esce dalla parte del mignolo, il pollice sta
     * verso chi gioca: è la presa a mano coperta, quella di chi spinge un'asta.
     * Due manici: quello grosso della pala e quello sottile del mestolo.
     */
    this.manico = stringi(raggioManico);
    this.manicoSottile = stringi(MANICO_SOTTILE);
    pose.pugno = this.manico.posa;
    pose.pugnoSottile = this.manicoSottile.posa;
    return pose;
  }

  /**
   * La piega delle dita che si legge dal sensore, misurata sulle pose stesse: così
   * quello che si disegna torna con quello che si è visto. `piega` è quanto dà
   * `piegaDita` per la mano stesa, rilassata e a pugno; `_pieghe` per ogni passo
   * fra rilassata e pugno.
   */
  _tara() {
    const fila = new Float32Array(63), a = new Float32Array(N_ANGOLI);
    const piega = (posa) => {
      this.cinematica(posa).forEach((v, k) => v.toArray(fila, k * 3));
      return piegaDita(fila);
    };
    this.piega = { piatta: piega(this.pose.piatta), aperta: piega(this.pose.aperta), chiusa: piega(this.pose.chiusa) };
    this._pieghe = new Float32Array(21);
    for (let k = 0; k <= 20; k++) {
      const v = piega(this.miscela({ chiusa: k / 20 }, a));
      this._pieghe[k] = k ? Math.max(v, this._pieghe[k - 1] + 1e-5) : v; // sempre a salire
    }
  }

  /** Quanto sono a pugno medio, anulare e mignolo (0 rilassate, 1 chiuse) per una piega misurata. */
  pugnoDaPiega(piega) {
    const t = this._pieghe;
    if (!(piega > t[0])) return 0;
    for (let k = 1; k <= 20; k++) if (piega <= t[k]) return (k - 1 + (piega - t[k - 1]) / (t[k] - t[k - 1])) / 20;
    return 1;
  }

  /** Quanto la mano è stesa (0 rilassata, 1 piatta) per una piega misurata. */
  stesaDaPiega(piega) {
    const { piatta, aperta } = this.piega;
    return Math.min(1, Math.max(0, (aperta - piega) / Math.max(1e-4, aperta - piatta)));
  }

  /**
   * Mescola le pose in `esito` (di default la posa corrente). I pesi vanno da 0 a 1:
   * `piatta` (stesa, o premuta su una superficie), `chiusa` (a pugno), `pizzico`
   * (pollice e indice che si chiudono: le altre tre dita non lo seguono, restano
   * come sono), `largo` (quanto restano aperte le punte nel pizzico), `pugno`
   * (stretta attorno al manico) e `sottile` (0 il manico grosso, 1 quello sottile).
   */
  miscela({ piatta = 0, pizzico = 0, largo = 0, chiusa = 0, pugno = 0, sottile = 0 } = {}, esito = this.angoli) {
    const p = this.pose;
    for (let i = 0; i < N_ANGOLI; i++) {
      let a = p.aperta[i] + (p.piatta[i] - p.aperta[i]) * piatta;
      a += (p.chiusa[i] - a) * chiusa;
      if (i < 4 || i >= POLLICE) {
        // indice e pollice: il pizzico vince su tutto il resto
        const stretto = p.pizzico[i] + (p.pizzicoLargo[i] - p.pizzico[i]) * largo;
        a += (stretto - a) * pizzico;
      }
      esito[i] = a + (p.pugno[i] + (p.pugnoSottile[i] - p.pugno[i]) * sottile - a) * pugno;
    }
    return esito;
  }

  // ---------------------------------------------------------------- nel mondo

  /**
   * Le 21 giunture della posa corrente nel mondo (63 numeri in `esito`), senza
   * toccare le ossa. `P` gira lo spazio della mano nel mondo; il punto `ancoraL`
   * della mano finisce in `ancoraW`.
   */
  giunture(P, ancoraL, ancoraW, scala, esito) {
    for (let i = 0; i < 21; i++) {
      _a.copy(this.locali[i]).sub(ancoraL).multiplyScalar(scala).applyQuaternion(P).add(ancoraW);
      esito[i * 3] = _a.x;
      esito[i * 3 + 1] = _a.y;
      esito[i * 3 + 2] = _a.z;
    }
    return esito;
  }

  /** Mette le ossa del modello nella posa corrente (quella dell'ultima `cinematica`). */
  applica(P, ancoraL, ancoraW, scala = 1) {
    if (!this.completo) return;
    const r = this.riposo, o = this.ossa;
    const metti = (nome, locale, giro) => {
      const osso = o[nome];
      osso.position.copy(locale).sub(ancoraL).multiplyScalar(scala).applyQuaternion(P).add(ancoraW);
      osso.quaternion.copy(P);
      if (giro) osso.quaternion.multiply(giro);
      osso.quaternion.multiply(r[nome].q);
      osso.scale.setScalar(scala);
    };
    metti('wrist', r.wrist.p, null);
    DITA.forEach((d, i) => {
      if (d.meta) metti(d.meta, r[d.meta].p, null); // le ossa del palmo non si muovono
      const C = this.giri[i];
      for (let k = 0; k < 4; k++) metti(d.nomi[k], this.locali[d.punti[k]], C[Math.min(k, 2)]);
    });
  }

  /** Quanto è «sottile» (0..1) un manico di raggio dato, fra i due per cui il pugno è risolto. */
  sottile(raggio) {
    return Math.min(1, Math.max(0, (this.manico.raggio - raggio) / (this.manico.raggio - this.manicoSottile.raggio)));
  }

  /** Centro, asse e dorso del manico, a metà strada fra il grosso (0) e il sottile (1). */
  manicoPer(sottile, esito = this._manico || (this._manico = { centro: new Vector3(), asse: new Vector3(), dorso: new Vector3() })) {
    esito.centro.copy(this.manico.centro).lerp(this.manicoSottile.centro, sottile);
    esito.asse.copy(this.manico.asse).lerp(this.manicoSottile.asse, sottile).normalize();
    esito.dorso.copy(this.manico.dorso);
    return esito;
  }

  /**
   * La rotazione della mano che stringe un manico: `asse` (mondo, unitario) va dalla
   * presa verso la testa dell'attrezzo, `dorso` è da che parte si vuole il dorso
   * (basta che non sia lungo l'asse). Il punto `manico.centro` va messo sulla presa.
   */
  rotazioneSulManico(asse, dorso, esito = new Quaternion(), sottile = 0) {
    const m = this.manicoPer(sottile);
    // tre assi nella mano…
    _a.copy(m.asse);
    _b.copy(m.dorso).addScaledVector(_a, -m.dorso.dot(_a)).normalize();
    _c.crossVectors(_a, _b);
    _s.setFromRotationMatrix(_m.makeBasis(_a, _b, _c)).invert();
    // …e gli stessi tre nel mondo
    _a.copy(asse).normalize();
    _b.copy(dorso).addScaledVector(_a, -dorso.dot(_a));
    if (_b.lengthSq() < 1e-8) _b.set(0, 1, 0).addScaledVector(_a, -_a.y);
    if (_b.lengthSq() < 1e-8) _b.set(1, 0, 0);
    _b.normalize();
    _c.crossVectors(_a, _b);
    return esito.setFromRotationMatrix(_m.makeBasis(_a, _b, _c)).multiply(_s);
  }
}
