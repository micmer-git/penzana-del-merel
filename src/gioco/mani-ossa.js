// Mani in pasta — dalle 21 giunture alla mano con la pelle.
//
// La mano è il modello «generic hand» di WebXR: 25 ossa, tutte sorelle, ognuna con
// posizione e rotazione nello spazio della mano. MediaPipe dà solo 21 posizioni:
// le rotazioni si ricavano portando la posa di riposo del modello sul palmo visto
// (una rotazione rigida) e poi piegando ogni falange quel tanto che basta perché
// punti dove punta quella vera. Così le dita si piegano attorno al loro asse, e
// il pollice resta girato com'è nel modello, senza regole scritte a mano.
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

export class Scheletro {
  /**
   * `ossa` è { nome: oggetto con position, quaternion, scale } — le ossa del modello,
   * lette nella posa di riposo. Qualsiasi oggetto di three va bene.
   */
  constructor(ossa) {
    this.ossa = ossa;
    this.riposo = {};
    for (const [nome, o] of Object.entries(ossa)) this.riposo[nome] = { p: o.position.clone(), q: o.quaternion.clone() };
    const r = this.riposo;
    this.completo = ['wrist', ...DITA.flatMap((d) => [...(d.meta ? [d.meta] : []), ...d.nomi])].every((n) => r[n]);
    if (!this.completo) return;
    this._palmoRiposo = telaioPalmo(r.wrist.p, r['index-finger-phalanx-proximal'].p, r['pinky-finger-phalanx-proximal'].p).invert();
    this._lungoRiposo = r['middle-finger-phalanx-proximal'].p.distanceTo(r.wrist.p);
    // quanto è lunga ogni falange del modello, per non stirare la pelle oltre il vero
    this._punti = Array.from({ length: 21 }, () => new Vector3());
    this._P = new Quaternion();
    this._C = new Quaternion();
  }

  /** Mette le ossa sulle 21 giunture (63 numeri, in metri, nel mondo). */
  posa(g) {
    if (!this.completo) return;
    const r = this.riposo, o = this.ossa, pt = this._punti;
    for (let i = 0; i < 21; i++) pt[i].set(g[i * 3], g[i * 3 + 1], g[i * 3 + 2]);
    const P = telaioPalmo(pt[0], pt[5], pt[17], this._P).multiply(this._palmoRiposo);
    const scala = Math.min(1.5, Math.max(0.6, pt[9].distanceTo(pt[0]) / this._lungoRiposo));

    o.wrist.position.copy(pt[0]);
    o.wrist.quaternion.copy(P).multiply(r.wrist.q);
    o.wrist.scale.setScalar(scala);

    for (const dito of DITA) {
      if (dito.meta) {
        // l'osso del palmo: parte dove lo mette il modello, e punta alla nocca vera
        const m = o[dito.meta], rm = r[dito.meta];
        m.position.copy(rm.p).sub(r.wrist.p).multiplyScalar(scala).applyQuaternion(P).add(pt[0]);
        _d.copy(r[dito.nomi[0]].p).sub(rm.p).normalize().applyQuaternion(P);
        _e.copy(pt[dito.punti[0]]).sub(m.position);
        m.quaternion.copy(P);
        if (_e.lengthSq() > 1e-10) m.quaternion.premultiply(_s.setFromUnitVectors(_d, _e.normalize()));
        m.quaternion.multiply(rm.q);
        m.scale.setScalar(scala);
      }
      const C = this._C.copy(P);
      for (let k = 0; k < 4; k++) {
        const nome = dito.nomi[k], osso = o[nome];
        if (k < 3) {
          // la falange del modello, portata dove l'ha lasciata la falange prima…
          _d.copy(r[dito.nomi[k + 1]].p).sub(r[nome].p).normalize().applyQuaternion(C);
          // …si piega quanto basta per puntare alla giuntura dopo
          _e.copy(pt[dito.punti[k + 1]]).sub(pt[dito.punti[k]]);
          if (_e.lengthSq() > 1e-10) C.premultiply(_s.setFromUnitVectors(_d, _e.normalize()));
        }
        osso.position.copy(pt[dito.punti[k]]);
        osso.quaternion.copy(C).multiply(r[nome].q);
        osso.scale.setScalar(scala);
      }
    }
    void _q;
  }
}
