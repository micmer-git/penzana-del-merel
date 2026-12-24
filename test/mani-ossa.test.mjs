// Le ossa della mano: pose pulite a lunghezze fisse, messe dove il sensore dice che la mano è.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Object3D, Quaternion, Scene, Vector3 } from 'three';
import {
  Scheletro, DITA, N_ANGOLI, MANICO_SOTTILE, FiltroRotazione, latoDaGiunti, telaioPalmo, telaioDaGiunti, piegaDita,
} from '../src/gioco/mani-ossa.js';
import { manoDiRiserva } from '../src/gioco/mani-geometria.js';
import { Mani } from '../src/gioco/mani.js';

/** Le ossa a riposo, lette dal modello vero (un .glb è un JSON seguito dai dati). */
function ossaDelModello(lato) {
  const buf = readFileSync(new URL(`../public/mani-in-pasta/mani/${lato}.glb`, import.meta.url));
  const json = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
  const ossa = {};
  for (const n of json.nodes) {
    if (!n.translation || !n.rotation) continue;
    const o = new Object3D();
    o.position.fromArray(n.translation);
    o.quaternion.fromArray(n.rotation);
    ossa[n.name] = o;
  }
  return ossa;
}

/** Un generatore di numeri a caso ripetibile: le prove sono sempre le stesse. */
function creaCaso(seme) {
  let x = seme >>> 0;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Le coppie di ossa che devono restare alla stessa distanza, qualunque cosa succeda. */
const SEGMENTI = [
  ...DITA.flatMap((d) => [0, 1, 2].map((k) => [d.nomi[k], d.nomi[k + 1]])),
  ...DITA.filter((d) => d.meta).map((d) => ['wrist', d.meta]),
  ...DITA.filter((d) => d.meta).map((d) => [d.meta, d.nomi[0]]),
  ['wrist', 'thumb-metacarpal'],
];

function lunghezze(ossa) {
  return SEGMENTI.map(([a, b]) => ossa[a].position.distanceTo(ossa[b].position));
}

const GRADI = Math.PI / 180;
const NOMI_POSE = ['aperta', 'piatta', 'pizzico', 'pizzicoLargo', 'chiusa', 'pugno', 'pugnoSottile'];

for (const lato of ['sinistra', 'destra']) {
  test(`mano ${lato}: con gli angoli a zero è la mano del modello, ferma dov'è`, () => {
    const ossa = ossaDelModello(lato);
    const riposo = Object.fromEntries(Object.entries(ossa).map(([n, o]) => [n, { p: o.position.clone(), q: o.quaternion.clone() }]));
    const s = new Scheletro(ossa);
    assert.ok(s.completo, 'il modello ha tutte e 25 le giunture');
    assert.equal(s.lato, lato === 'sinistra' ? 1 : -1, 'il lato si legge dal modello');
    s.cinematica(new Float32Array(N_ANGOLI));
    s.applica(new Quaternion(), new Vector3(), new Vector3(), 1);
    for (const nome of s.nomi) {
      assert.ok(ossa[nome].position.distanceTo(riposo[nome].p) < 1e-6, `${nome} resta dov'è`);
      // (i quaternioni del modello sono a 32 bit: l'angolo si legge con quella precisione)
      assert.ok(ossa[nome].quaternion.angleTo(riposo[nome].q) < 2e-3, `${nome} resta girato com'è`);
    }
  });

  test(`mano ${lato}: mai deforme — in ogni posa, girata e messa ovunque, le falangi sono lunghe come nel modello`, () => {
    const ossa = ossaDelModello(lato);
    const attese = lunghezze(ossa);
    const s = new Scheletro(ossa);
    const caso = creaCaso(lato === 'sinistra' ? 11 : 23);
    for (let giro = 0; giro < 200; giro++) {
      const pesi = { piatta: caso(), pizzico: caso(), largo: caso(), chiusa: caso(), pugno: caso() < 0.3 ? caso() : 0, sottile: caso() };
      s.miscela(pesi);
      s.cinematica();
      const P = new Quaternion().setFromAxisAngle(new Vector3(caso() - 0.5, caso() - 0.5, caso() - 0.5).normalize(), caso() * 6);
      const scala = giro % 3 ? 1 : 0.9 + caso() * 0.2;
      s.applica(P, giro % 2 ? s.palmoLocale : s.pizzicoLocale, new Vector3(caso() - 0.5, 1 + caso(), -caso()), scala);
      lunghezze(ossa).forEach((l, k) => {
        assert.ok(Math.abs(l - attese[k] * scala) < 1e-6, `${SEGMENTI[k].join(' → ')}: ${(l * 1000).toFixed(3)} mm invece di ${(attese[k] * scala * 1000).toFixed(3)}`);
      });
      for (const nome of s.nomi) assert.ok(Math.abs(ossa[nome].scale.x - scala) < 1e-9 && Math.abs(ossa[nome].quaternion.length() - 1) < 1e-6);
      // e le 21 giunture che vede il gioco sono le stesse ossa
      const g = s.giunture(P, s.palmoLocale, new Vector3(0.1, 1.2, -0.4), 1, new Float32Array(63));
      for (const d of DITA) for (let k = 0; k < 3; k++) {
        const a = new Vector3().fromArray(g, d.punti[k] * 3), b = new Vector3().fromArray(g, d.punti[k + 1] * 3);
        const vera = s.riposo[d.nomi[k]].p.distanceTo(s.riposo[d.nomi[k + 1]].p);
        assert.ok(Math.abs(a.distanceTo(b) - vera) < 1e-6, `giunture ${d.punti[k]}–${d.punti[k + 1]}`);
      }
    }
  });

  test(`mano ${lato}: nel pizzico le punte si toccano, e sono il punto più basso della mano`, () => {
    const s = new Scheletro(ossaDelModello(lato));
    s.cinematica(s.pose.pizzico);
    const punte = s.locali[4].distanceTo(s.locali[8]);
    assert.ok(Math.abs(punte - 0.016) < 0.0015, `pollice e indice a ${(punte * 1000).toFixed(1)} mm (due polpastrelli: 16)`);
    assert.ok(s.pizzicoLocale.distanceTo(s.locali[4].clone().add(s.locali[8]).multiplyScalar(0.5)) < 1e-9);
    // a palmo in giù: quanto scende ogni giuntura sotto il palmo
    const giu = s.locali.map((p) => p.clone().sub(s.palmoLocale).dot(s.versoPalmo));
    const pizzico = Math.min(giu[4], giu[8]);
    assert.ok(pizzico > 0.045, `il pizzico sta sotto il palmo (${(pizzico * 1000).toFixed(0)} mm)`);
    for (let k = 0; k < 21; k++) if (k !== 4 && k !== 8) assert.ok(giu[k] < pizzico + 0.004, `la giuntura ${k} scende più delle punte che pizzicano (${(giu[k] * 1000).toFixed(0)} contro ${(pizzico * 1000).toFixed(0)} mm): terrebbe su la mano`);
    s.cinematica(s.pose.pizzicoLargo);
    assert.ok(Math.abs(s.locali[4].distanceTo(s.locali[8]) - 0.04) < 0.002, 'col pezzo fra le dita le punte stanno larghe 4 cm');
  });

  test(`mano ${lato}: le dita si chiudono verso il palmo, il pollice sta dalla sua parte`, () => {
    const s = new Scheletro(ossaDelModello(lato));
    const aperta = s.cinematica(s.pose.aperta).map((p) => p.clone());
    const chiusa = s.cinematica(s.pose.chiusa).map((p) => p.clone());
    for (const punta of [8, 12, 16, 20]) {
      // la giuntura di mezzo scende verso il palmo (la punta fa il giro e torna quasi su)
      const verso = chiusa[punta - 2].clone().sub(aperta[punta - 2]).dot(s.versoPalmo);
      assert.ok(verso > 0.02, `la giuntura ${punta - 2} va verso il palmo (${(verso * 1000).toFixed(0)} mm)`);
      assert.ok(chiusa[punta].clone().sub(s.locali[punta - 3]).dot(s.versoPalmo) > 0.004, `la punta ${punta} resta dalla parte del palmo`);
      assert.ok(chiusa[punta].distanceTo(s.locali[0]) < aperta[punta].distanceTo(s.locali[0]) - 0.04, `la punta ${punta} torna verso il polso`);
    }
    // il pollice è dal lato dell'indice, mai da quello del mignolo
    for (const nome of NOMI_POSE) {
      s.cinematica(s.pose[nome]);
      const dalMezzo = s.locali[4].clone().sub(s.locali[9]).dot(s.versoMignolo);
      assert.ok(dalMezzo < 0.012, `${nome}: il pollice è passato dalla parte del mignolo (${(dalMezzo * 1000).toFixed(0)} mm)`);
    }
  });

  test(`mano ${lato}: a pugno le dita stanno attorno al manico, non dentro`, () => {
    const s = new Scheletro(ossaDelModello(lato));
    for (const [posa, manico] of [['pugno', s.manico], ['pugnoSottile', s.manicoSottile]]) {
      s.cinematica(s.pose[posa]);
      const dallAsse = (p) => {
        const v = p.clone().sub(manico.centro);
        return v.addScaledVector(manico.asse, -v.dot(manico.asse)).length();
      };
      // né le giunture né il mezzo delle falangi entrano nel manico
      for (const d of DITA) for (let k = 0; k < 3; k++) {
        if (d.punti[0] === 1 && k === 0) continue; // la base del pollice sta nel palmo
        for (const t of [0, 0.5, 1]) {
          const p = s.locali[d.punti[k]].clone().lerp(s.locali[d.punti[k + 1]], t);
          assert.ok(dallAsse(p) > manico.raggio + 0.004, `${posa}: ${d.nomi[k]} entra nel manico (${(dallAsse(p) * 1000).toFixed(1)} mm dall'asse, raggio ${(manico.raggio * 1000).toFixed(1)})`);
        }
      }
      // e le punte ci arrivano: lo stringono
      for (const punta of [8, 12, 16, 20]) assert.ok(dallAsse(s.locali[punta]) < manico.raggio + 0.014, `${posa}: la punta ${punta} non arriva sul manico (${(dallAsse(s.locali[punta]) * 1000).toFixed(1)} mm)`);
      // l'attrezzo esce dalla parte del mignolo
      assert.ok(manico.asse.dot(s.versoMignolo) > 0.85, 'l’asse del manico va verso il mignolo');
    }
    assert.ok(MANICO_SOTTILE < s.manico.raggio);
    assert.equal(s.sottile(s.manico.raggio), 0);
    assert.equal(s.sottile(MANICO_SOTTILE), 1);
  });

  test(`mano ${lato}: sul manico l'asse è quello dell'attrezzo e il dorso guarda dove si chiede`, () => {
    const s = new Scheletro(ossaDelModello(lato));
    const caso = creaCaso(5);
    for (let giro = 0; giro < 30; giro++) {
      const asse = new Vector3(caso() - 0.5, caso() - 0.5, -caso()).normalize();
      const dorso = new Vector3(lato === 'sinistra' ? -0.65 : 0.65, 0.75, 0);
      const Q = s.rotazioneSulManico(asse, dorso);
      assert.ok(Math.abs(Q.length() - 1) < 1e-6);
      assert.ok(s.manico.asse.clone().applyQuaternion(Q).angleTo(asse) < 1e-4, 'l’asse della presa va sull’asse dell’attrezzo');
      // il dorso sta dalla parte chiesta, per quanto l'asse lo permette
      const voluto = dorso.clone().addScaledVector(asse, -dorso.dot(asse));
      if (voluto.length() > 0.2) assert.ok(s.manico.dorso.clone().applyQuaternion(Q).dot(voluto.normalize()) > 0.9, 'il dorso guarda in su e in fuori');
    }
    // manico dritto in avanti: il polso sta di fianco, dalla parte di quella mano, non dall'altra
    const Q = s.rotazioneSulManico(new Vector3(0, 0, -1), new Vector3(lato === 'sinistra' ? -0.65 : 0.65, 0.75, 0));
    const polso = s.locali[0].clone().sub(s.manico.centro).applyQuaternion(Q);
    assert.ok(polso.x * (lato === 'sinistra' ? -1 : 1) > 0.03, `il polso sta in fuori (${(polso.x * 1000).toFixed(0)} mm)`);
    assert.ok(polso.y < 0, 'e più in basso del manico: il braccio arriva da sotto');
  });

  test(`mano ${lato}: dal telaio misurato alla rotazione della mano`, () => {
    const s = new Scheletro(ossaDelModello(lato));
    const giro = new Quaternion().setFromAxisAngle(new Vector3(0.3, 1, -0.2).normalize(), 1.1);
    const g = Float32Array.from(s.riposoGiunti);
    for (let k = 0; k < 63; k += 3) new Vector3().fromArray(g, k).applyQuaternion(giro).add(new Vector3(0.2, 1.1, -0.4)).toArray(g, k);
    const telaio = new Quaternion();
    assert.ok(telaioDaGiunti(g, telaio));
    assert.ok(telaio.multiply(s._palmoRiposo).angleTo(giro) < 1e-4, 'la mano girata tutta insieme dà quel giro');
    assert.equal(latoDaGiunti(s.giunture(new Quaternion(), s.palmoLocale, new Vector3(), 1, s.cinematica(s.pose.chiusa) && new Float32Array(63))), s.lato, 'e il lato si rilegge dalle dita chiuse');
  });
}

test('destra e sinistra sono speculari in ogni posa', () => {
  const [sx, dx] = ['sinistra', 'destra'].map((lato) => new Scheletro(ossaDelModello(lato)));
  for (const nome of NOMI_POSE) {
    // le giunture nei tre versi della mano: verso le dita, verso il mignolo, verso il palmo
    const nelPalmo = (s) => s.cinematica(s.pose[nome]).map((p) => {
      const v = p.clone().sub(s.palmoLocale);
      const dita = s.versoDita.clone().addScaledVector(s.versoMignolo, -s.versoDita.dot(s.versoMignolo)).normalize();
      return [v.dot(dita), v.dot(s.versoMignolo), v.dot(s.versoPalmo)];
    });
    const a = nelPalmo(sx), b = nelPalmo(dx);
    for (let k = 0; k < 21; k++) {
      const d = Math.hypot(a[k][0] - b[k][0], a[k][1] - b[k][1], a[k][2] - b[k][2]);
      assert.ok(d < 0.014, `${nome}, giuntura ${k}: fra le due mani ci sono ${(d * 1000).toFixed(1)} mm`);
    }
  }
});

test('pose vicine per ingressi vicini: la miscela non salta', () => {
  const s = new Scheletro(ossaDelModello('destra'));
  let prima = null;
  for (let k = 0; k <= 100; k++) {
    const t = k / 100;
    s.miscela({ pizzico: t, chiusa: 1 - t, piatta: Math.max(0, 0.5 - t), pugno: Math.max(0, t - 0.6) * 2 });
    const ora = s.cinematica().map((p) => p.clone());
    if (prima) for (let i = 0; i < 21; i++) assert.ok(ora[i].distanceTo(prima[i]) < 0.006, `giuntura ${i}: salto di ${(ora[i].distanceTo(prima[i]) * 1000).toFixed(1)} mm a ${t}`);
    prima = ora;
  }
});

test('la piega delle dita letta dal sensore torna nella posa, e il pizzico non la tocca', () => {
  for (const lato of ['sinistra', 'destra']) {
    const s = new Scheletro(ossaDelModello(lato));
    const giro = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.8);
    const giunti = (pesi) => {
      s.cinematica(s.miscela(pesi, new Float32Array(N_ANGOLI)));
      return s.giunture(giro, s.palmoLocale, new Vector3(0, 1.2, -0.4), 1.07, new Float32Array(63)); // una mano più grande: non deve contare
    };
    // la piega cresce chiudendo, e la taratura la riporta al peso della posa
    assert.ok(s.piega.piatta < s.piega.aperta && s.piega.aperta < s.piega.chiusa, JSON.stringify(s.piega));
    assert.ok(s.piega.piatta < 0.03 && s.piega.chiusa > 0.35, JSON.stringify(s.piega));
    for (const chiusa of [0, 0.2, 0.5, 0.8, 1]) {
      const letta = s.pugnoDaPiega(piegaDita(giunti({ chiusa })));
      assert.ok(Math.abs(letta - chiusa) < 0.03, `${lato}: pugno ${chiusa} letto ${letta.toFixed(2)}`);
      // e non dipende da quanto è chiuso il pizzico
      const colPizzico = s.pugnoDaPiega(piegaDita(giunti({ chiusa, pizzico: 1 })));
      assert.ok(Math.abs(colPizzico - chiusa) < 0.03, `${lato}: pugno ${chiusa} col pizzico chiuso letto ${colPizzico.toFixed(2)}`);
    }
    assert.ok(s.stesaDaPiega(piegaDita(giunti({ piatta: 1 }))) > 0.97);
    assert.ok(s.stesaDaPiega(piegaDita(giunti({}))) < 0.03);
    assert.equal(s.pugnoDaPiega(piegaDita(giunti({ piatta: 1 }))), 0);
    // le tre dita non seguono il pizzico: restano dove le mette la loro piega
    const aperto = giunti({ pizzico: 0 }), chiuso = giunti({ pizzico: 1 });
    for (const k of [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) for (let c = 0; c < 3; c++) assert.ok(Math.abs(aperto[k * 3 + c] - chiuso[k * 3 + c]) < 1e-6);
    // e con le tre dita comunque piegate, le punte che pizzicano restano le più basse
    for (const chiusa of [0, 0.25, 0.5, 0.75, 1]) {
      s.cinematica(s.miscela({ pizzico: 1, chiusa }, new Float32Array(N_ANGOLI)));
      const giu = s.locali.map((p) => p.clone().sub(s.palmoLocale).dot(s.versoPalmo));
      const pizzico = Math.min(giu[4], giu[8]);
      for (let k = 0; k < 21; k++) if (k !== 4 && k !== 8) assert.ok(giu[k] < pizzico + 0.002, `${lato}, tre dita a ${chiusa}: la giuntura ${k} scende a ${(giu[k] * 1000).toFixed(0)} mm, il pizzico a ${(pizzico * 1000).toFixed(0)}`);
    }
  }
  assert.ok(piegaDita(manoDiRiserva([0, 1.2, -0.4], 0)) < 0.08, 'la mano di riserva aperta ha le dita dritte');
});

test('il filtro della rotazione: fermo da fermi, pronto quando gira, sordo ai ribaltoni', () => {
  const caso = creaCaso(3);
  const vera = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4);
  const sporca = (q, gradi) => q.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(caso() - 0.5, caso() - 0.5, caso() - 0.5).normalize(), (caso() - 0.5) * 2 * gradi * GRADI));
  // da fermi: 8° di tremolio in ingresso, molto meno in uscita
  const f = new FiltroRotazione();
  let peggio = 0;
  for (let k = 0; k < 120; k++) {
    const q = f.filtra(sporca(vera, 8), 1 / 30, true);
    if (k > 20) peggio = Math.max(peggio, q.angleTo(vera));
  }
  assert.ok(peggio < 4.5 * GRADI, `tremolio in uscita: ${(peggio / GRADI).toFixed(1)}°`);
  // la mano che si ribalta per due fotogrammi non si vede
  const ribaltata = vera.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 2.6));
  const prima = f.q.clone();
  f.filtra(ribaltata, 1 / 30, true);
  f.filtra(ribaltata, 1 / 30, true);
  assert.ok(f.q.angleTo(prima) < 1e-6, 'due fotogrammi assurdi a mano ferma non la muovono');
  f.filtra(vera, 1 / 30, true);
  // ma se è vero (dura), passa
  for (let k = 0; k < 20; k++) f.filtra(ribaltata, 1 / 30, true);
  assert.ok(f.q.angleTo(ribaltata) < 12 * GRADI, `una rotazione vera alla fine arriva (${(f.q.angleTo(ribaltata) / GRADI).toFixed(0)}° di distanza)`);
  // e una mano che gira in fretta non resta indietro: 180°/s
  const g = new FiltroRotazione();
  let ritardo = 0;
  for (let k = 0; k < 45; k++) {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (k / 30) * Math.PI);
    g.filtra(q, 1 / 30, false);
    if (k > 10) ritardo = Math.max(ritardo, g.q.angleTo(q));
  }
  assert.ok(ritardo < 14 * GRADI, `ritardo a 180°/s: ${(ritardo / GRADI).toFixed(0)}°`);
});

// ------------------------------------------------------------------ la classe Mani, col sensore sporco

/** Le mani del gioco con le ossa vere ma senza scena da disegnare. */
function maniDiProva() {
  const testa = { oggetto: { position: new Vector3(0, 1.5, 0) } };
  const mani = new Mani(new Scene(), testa, () => new Object3D(), null);
  for (const o of mani.ombre) o.material = { opacity: 0 };
  mani.mani.forEach((mano) => {
    for (const lato of ['sinistra', 'destra']) mano.modelli[lato] = { radice: new Object3D(), scheletro: new Scheletro(ossaDelModello(lato)) };
  });
  return mani;
}

/** Una misura come la darebbe la fotocamera: la mano di riserva girata, più il rumore su ogni giuntura. */
function misura(caso, { centro, giro, chiusa = 0, rumore = 0, specchio = 1 }) {
  const g = manoDiRiserva([0, 0, 0], chiusa, null, specchio);
  for (let k = 0; k < 63; k += 3) {
    const v = new Vector3().fromArray(g, k).applyQuaternion(giro).add(centro);
    g[k] = v.x + (caso() - 0.5) * 2 * rumore;
    g[k + 1] = v.y + (caso() - 0.5) * 2 * rumore;
    g[k + 2] = v.z + (caso() - 0.5) * 2 * rumore;
  }
  return daGiunti(g, specchio);
}

/** Dalle 21 giunture a quello che `Mani` riceve dalla fotocamera: palmo, pizzico, rapporto. */
function daGiunti(g, lato) {
  const palmo = [0, 0, 0], pizzico = [0, 0, 0];
  for (const j of [0, 5, 9, 13, 17]) for (let k = 0; k < 3; k++) palmo[k] += g[j * 3 + k] / 5;
  for (let k = 0; k < 3; k++) pizzico[k] = (g[12 + k] + g[24 + k]) / 2;
  const palmoLungo = Math.hypot(g[27] - g[0], g[28] - g[1], g[29] - g[2]);
  return { giunti: Float32Array.from(g), palmo, pizzico, rapporto: Math.hypot(g[12] - g[24], g[13] - g[25], g[14] - g[26]) / palmoLungo, lato };
}

/** Le lunghezze delle falangi come le vede il gioco (`visti`). */
function falangi(g) {
  const fuori = [];
  for (const d of DITA) for (let k = 0; k < 3; k++) fuori.push(Math.hypot(g[d.punti[k] * 3] - g[d.punti[k + 1] * 3], g[d.punti[k] * 3 + 1] - g[d.punti[k + 1] * 3 + 1], g[d.punti[k] * 3 + 2] - g[d.punti[k + 1] * 3 + 2]));
  return fuori;
}

test('col sensore sporco la mano disegnata non si deforma: 2 cm di rumore, salti, mano di scorcio', () => {
  const mani = maniDiProva();
  const caso = creaCaso(77);
  const mano = mani.mani[0];
  let t = 0, attese = null;
  for (let k = 0; k < 400; k++) {
    t += 1 / 30;
    // la mano gira piano, ogni tanto è di scorcio; ogni 50 fotogrammi il sensore salta di 10 cm
    const giro = new Quaternion().setFromAxisAngle(new Vector3(1, 0.3, 0).normalize(), -0.4 + 1.3 * Math.sin(k / 40));
    const centro = new Vector3(0.05 * Math.sin(k / 17) + (k % 50 === 0 ? 0.1 : 0), 1.3, -0.4);
    mano._misura = misura(caso, { centro, giro, chiusa: k % 120 < 60 ? 0 : 1, rumore: 0.02 });
    mani.sorgente = 'finta';
    mani.aggiorna(t, 1 / 30);
    assert.ok(mano.visibile);
    const sk = mano.modelli[mano.lato].scheletro;
    attese = attese || falangi(sk.riposoGiunti);
    falangi(mano.visti).forEach((l, i) => assert.ok(Math.abs(l - attese[i]) < 1e-5, `fotogramma ${k}, falange ${i}: ${(l * 1000).toFixed(2)} mm invece di ${(attese[i] * 1000).toFixed(2)}`));
    for (const v of mano.visti) assert.ok(Number.isFinite(v));
  }
});

test('una mano pulita vista dal sensore si ridisegna uguale: stesa, rilassata, a pugno, col pizzico chiuso', () => {
  ['sinistra', 'destra'].forEach((lato, i) => {
    const sk = new Scheletro(ossaDelModello(lato));
    const giro = new Quaternion().setFromAxisAngle(new Vector3(1, i ? -0.4 : 0.4, 0.2).normalize(), -1.1);
    // (il pizzico a metà non si ridisegna: fra aperta e presa la mano non sta, se non per un attimo)
    for (const pesi of [{}, { piatta: 1 }, { chiusa: 1 }, { chiusa: 0.25 }, { pizzico: 1 }, { pizzico: 1, chiusa: 0.8 }]) {
      const mani = maniDiProva();
      const mano = mani.mani[i];
      sk.cinematica(sk.miscela(pesi, new Float32Array(N_ANGOLI)));
      const g = sk.giunture(giro, sk.palmoLocale, new Vector3(i ? 0.12 : -0.12, 1.32, -0.42), 1, new Float32Array(63));
      let t = 0;
      for (let k = 0; k < 45; k++) {
        mano._misura = daGiunti(g, i ? -1 : 1);
        mani.sorgente = 'finta';
        mani.aggiorna((t += 1 / 30), 1 / 30);
      }
      assert.equal(mano.lato, lato);
      let medio = 0, peggio = 0;
      for (let k = 0; k < 21; k++) {
        const e = Math.hypot(mano.visti[k * 3] - g[k * 3], mano.visti[k * 3 + 1] - g[k * 3 + 1], mano.visti[k * 3 + 2] - g[k * 3 + 2]);
        medio += e / 21;
        peggio = Math.max(peggio, e);
      }
      assert.ok(medio < 0.003 && peggio < 0.008, `${lato} ${JSON.stringify(pesi)}: in media ${(medio * 1000).toFixed(1)} mm, al peggio ${(peggio * 1000).toFixed(1)} mm`);
      assert.equal(mano.pizzicoAttivo, pesi.pizzico === 1);
    }
  });
});

test('fermo il sensore sporco, la mano disegnata trema molto meno di lui', () => {
  const mani = maniDiProva();
  const caso = creaCaso(9);
  const mano = mani.mani[1];
  const giro = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.3);
  let t = 0, prima = null, massimo = 0, somma = 0;
  for (let k = 0; k < 150; k++) {
    t += 1 / 30;
    mano._misura = misura(caso, { centro: new Vector3(0.1, 1.3, -0.4), giro, rumore: 0.006, specchio: -1 });
    mani.sorgente = 'finta';
    mani.aggiorna(t, 1 / 30);
    const punta = new Vector3().fromArray(mano.visti, 12 * 3);
    if (prima && k > 30) {
      massimo = Math.max(massimo, punta.distanceTo(prima));
      somma += punta.distanceTo(prima) / 119;
    }
    prima = punta;
  }
  assert.ok(somma < 0.002, `la punta del medio si sposta in media di ${(somma * 1000).toFixed(2)} mm a fotogramma`);
  // in ingresso la punta del medio salta fino a 2 cm fra un fotogramma e l'altro (6 mm per asse, due volte)
  assert.ok(massimo < 0.006, `la punta del medio salta di ${(massimo * 1000).toFixed(1)} mm a fotogramma`);
});

test('sul suolo la mano sale tutta insieme: nessuna giuntura affonda, nessuna falange si piega per conto suo', () => {
  const mani = maniDiProva();
  // un banco con un gradino di 6 cm
  mani.suolo = (x) => (x > 0.02 ? 1.14 : 1.08);
  const caso = creaCaso(1);
  for (const [x, y] of [[-0.2, 1.3], [-0.2, 1.1], [-0.2, 1.05], [0.01, 1.07], [0.06, 1.1], [0.15, 1.12]]) {
    mani.finta(0, { palmo: [x, y, -0.4], chiusa: 0 });
    let t = 0;
    for (let k = 0; k < 20; k++) mani.aggiorna((t += 1 / 60), 1 / 60);
    const mano = mani.mani[0];
    const sk = mano.modelli[mano.lato].scheletro;
    for (let k = 0; k < 21; k++) {
      const sotto = mani.suolo(mano.visti[k * 3]) - mano.visti[k * 3 + 1];
      assert.ok(sotto < 1e-6, `palmo a ${y}: la giuntura ${k} è ${(sotto * 1000).toFixed(1)} mm sotto la superficie`);
    }
    falangi(mano.visti).forEach((l, i) => assert.ok(Math.abs(l - falangi(sk.riposoGiunti)[i]) < 1e-5));
    // salita rigida: tutte le giunture sono salite della stessa quantità
    for (let k = 0; k < 21; k++) assert.ok(Math.abs(mano.visti[k * 3 + 1] - mano.giunti[k * 3 + 1] - mano.alzata) < 1e-6);
    if (y >= 1.3) assert.equal(mano.alzata, 0, 'per aria non sale');
    else if (y <= 1.07) assert.ok(mano.spinta > 0.005 && mano.piatta > 0.9, 'premuta sul banco: la mano si stende e lo sente');
    // il palmo e il pizzico del gioco seguono la mano disegnata
    assert.ok(Math.abs(mano.palmo.y - (y + mano.alzata)) < 1e-6);
  }
  void caso;
});

test('con una presa di tipo manico la mano si disegna sull’attrezzo, chiusa attorno', () => {
  const mani = maniDiProva();
  for (const [i, raggio] of [[0, 0.0065], [1, 0.0135]]) {
    const punto = new Vector3(i ? 0.1 : -0.1, 1.25, -0.4), asse = new Vector3(i ? 0 : -0.3, -0.15, -1).normalize();
    mani.finta(i, { palmo: [punto.x + 0.02, punto.y + 0.05, punto.z + 0.04], chiusa: 1 });
    let t = 0;
    for (let k = 0; k < 30; k++) {
      mani.mani[i].presa = { tipo: 'manico', punto, asse, raggio };
      mani.aggiorna((t += 1 / 60), 1 / 60);
    }
    const mano = mani.mani[i];
    const dallAsse = (k) => {
      const v = new Vector3().fromArray(mano.visti, k * 3).sub(punto);
      return v.addScaledVector(asse, -v.dot(asse)).length();
    };
    for (const punta of [8, 12, 16, 20]) assert.ok(dallAsse(punta) > raggio + 0.004 && dallAsse(punta) < raggio + 0.014, `mano ${i}: la punta ${punta} è a ${(dallAsse(punta) * 1000).toFixed(1)} mm dall'asse di un manico da ${(raggio * 1000).toFixed(1)}`);
    // le nocche stanno attorno al punto della presa, non dov'era la mano misurata
    const nocche = new Vector3();
    for (const k of [5, 9, 13, 17]) nocche.add(new Vector3().fromArray(mano.visti, k * 3));
    assert.ok(nocche.multiplyScalar(0.25).distanceTo(punto) < 0.045, `le nocche sono a ${(nocche.distanceTo(punto) * 1000).toFixed(0)} mm dalla presa`);
    // il pizzico del gioco resta quello misurato
    assert.ok(Math.abs(mano.pizzico.x - mano.pizzicoVero.x) < 1e-9);
    // lasciato l'attrezzo, la mano torna dov'è la misura
    mano.presa = null;
    for (let k = 0; k < 30; k++) mani.aggiorna((t += 1 / 60), 1 / 60);
    const pz = new Vector3().fromArray(mano.visti, 12).add(new Vector3().fromArray(mano.visti, 24)).multiplyScalar(0.5);
    assert.ok(pz.distanceTo(mano.pizzico) < 0.004, `lasciata la presa, le punte tornano sul pizzico misurato (${(pz.distanceTo(mano.pizzico) * 1000).toFixed(1)} mm)`);
  }
});

test('una mano rilassata, col pollice vicino all’indice ma non a pizzico, si disegna aperta', () => {
  const sk = new Scheletro(ossaDelModello('destra'));
  const mani = maniDiProva();
  const mano = mani.mani[1];
  for (const [pizzico, attesa] of [[0, 0], [0.35, 0], [0.75, null], [1, 1]]) {
    sk.cinematica(sk.miscela({ pizzico }, new Float32Array(N_ANGOLI)));
    const g = sk.giunture(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -1.2), sk.palmoLocale, new Vector3(0.1, 1.3, -0.4), 1, new Float32Array(63));
    let t = 0;
    for (let k = 0; k < 45; k++) {
      mano._misura = daGiunti(g, -1);
      mani.sorgente = 'finta';
      mani.aggiorna((t += 1 / 30), 1 / 30);
    }
    if (attesa != null) assert.ok(Math.abs(mano.chiusura - attesa) < 0.02, `pizzico visto a ${pizzico}: disegnato a ${mano.chiusura.toFixed(2)}`);
    else assert.ok(mano.chiusura > 0.05 && mano.chiusura <= 1, `pizzico visto a ${pizzico}: disegnato a ${mano.chiusura.toFixed(2)}`);
    mano.visibile = false; // la prossima riparte da capo
    mano._stato.attivo = false;
  }
});

test('a pizzico chiuso le punte disegnate stanno sul punto del pizzico; a mano aperta il palmo sta sul palmo', () => {
  const mani = maniDiProva();
  const centro = (g, quali) => quali.reduce((v, k) => v.add(new Vector3().fromArray(g, k * 3)), new Vector3()).multiplyScalar(1 / quali.length);
  for (const chiusa of [0, 1]) {
    mani.finta(1, { palmo: [0.1, 1.3, -0.4], chiusa });
    let t = 0;
    for (let k = 0; k < 30; k++) mani.aggiorna((t += 1 / 60), 1 / 60);
    const mano = mani.mani[1];
    if (chiusa) assert.ok(centro(mano.visti, [4, 8]).distanceTo(mano.pizzico) < 0.002, 'le punte sul pizzico');
    else assert.ok(centro(mano.visti, [0, 5, 9, 13, 17]).distanceTo(mano.palmo) < 0.002, 'il palmo sul palmo');
    assert.equal(mano.pizzicoAttivo, !!chiusa);
  }
});

test('il lato della mano si legge da come si chiudono le dita', () => {
  assert.equal(latoDaGiunti(manoDiRiserva([0, 1.2, -0.4], 1, null, 1)), 1, 'la mano di riserva col pollice a destra è una sinistra');
  assert.equal(latoDaGiunti(manoDiRiserva([0, 1.2, -0.4], 1, null, -1)), -1, 'specchiata è una destra');
});

test('il telaio del palmo è una rotazione vera', () => {
  const q = telaioPalmo(new Vector3(0, 0, 0.07), new Vector3(0.03, 0, -0.02), new Vector3(-0.03, 0, -0.01));
  assert.ok(Math.abs(q.length() - 1) < 1e-6);
});
