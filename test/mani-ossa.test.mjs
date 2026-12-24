// Le ossa della mano: dalle 21 giunture di MediaPipe alle 25 del modello.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Object3D, Quaternion, Vector3 } from 'three';
import { Scheletro, DITA, latoDaGiunti, telaioPalmo } from '../src/gioco/mani-ossa.js';
import { manoDiRiserva } from '../src/gioco/mani-geometria.js';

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

/** Le 21 giunture di MediaPipe che corrispondono alla posa di riposo del modello. */
function giuntiDaRiposo(ossa, sposta = (v) => v) {
  const g = new Float32Array(63);
  const metti = (i, nome) => sposta(ossa[nome].position.clone()).toArray(g, i * 3);
  metti(0, 'wrist');
  for (const d of DITA) d.punti.forEach((i, k) => metti(i, d.nomi[k]));
  return g;
}

for (const lato of ['sinistra', 'destra']) {
  test(`mano ${lato}: sulla sua posa di riposo le ossa non si muovono`, () => {
    const ossa = ossaDelModello(lato);
    const riposo = Object.fromEntries(Object.entries(ossa).map(([n, o]) => [n, { p: o.position.clone(), q: o.quaternion.clone() }]));
    const s = new Scheletro(ossa);
    assert.ok(s.completo, 'il modello ha tutte e 25 le giunture');
    s.posa(giuntiDaRiposo(ossa));
    for (const d of DITA) for (const nome of [...(d.meta ? [d.meta] : []), ...d.nomi]) {
      assert.ok(ossa[nome].position.distanceTo(riposo[nome].p) < 1e-4, `${nome} resta dov'è`);
      assert.ok(ossa[nome].quaternion.angleTo(riposo[nome].q) < 0.02, `${nome} resta girato com'è (${ossa[nome].quaternion.angleTo(riposo[nome].q).toFixed(3)} rad)`);
      assert.ok(Math.abs(ossa[nome].scale.x - 1) < 1e-3);
    }
  });

  test(`mano ${lato}: girando tutta la mano, girano tutte le ossa dello stesso angolo`, () => {
    const ossa = ossaDelModello(lato);
    const riposo = Object.fromEntries(Object.entries(ossa).map(([n, o]) => [n, o.quaternion.clone()]));
    const giro = new Quaternion().setFromAxisAngle(new Vector3(0.3, 1, -0.2).normalize(), 1.1);
    const s = new Scheletro(ossa);
    s.posa(giuntiDaRiposo(ossa, (v) => v.applyQuaternion(giro).add(new Vector3(0.2, 1.1, -0.4))));
    for (const nome of ['wrist', 'index-finger-phalanx-proximal', 'thumb-phalanx-distal', 'pinky-finger-tip']) {
      const atteso = giro.clone().multiply(riposo[nome]);
      assert.ok(ossa[nome].quaternion.angleTo(atteso) < 0.02, `${nome}: ${ossa[nome].quaternion.angleTo(atteso).toFixed(3)} rad`);
    }
    assert.ok(ossa.wrist.position.distanceTo(new Vector3(0.2, 1.1, -0.4).add(new Vector3().fromArray(giuntiDaRiposo(ossaDelModello(lato)), 0).applyQuaternion(giro))) < 1e-4);
  });
}

test('piegando un dito, la falange punta dove punta quella vera', () => {
  const ossa = ossaDelModello('sinistra');
  const s = new Scheletro(ossa);
  const g = giuntiDaRiposo(ossa);
  // la punta dell'indice si piega verso il palmo, attorno alla giuntura prima
  const base = new Vector3().fromArray(g, 7 * 3), punta = new Vector3().fromArray(g, 8 * 3);
  const palmo = new Vector3(1, 0, 0); // nel modello sinistro il palmo guarda +x
  const lungo = punta.distanceTo(base);
  const nuova = base.clone().addScaledVector(palmo, lungo);
  nuova.toArray(g, 8 * 3);
  s.posa(g);
  // l'asse -z dell'osso è la direzione della falange (WebXR Hand Input)
  const versoPunta = new Vector3(0, 0, -1).applyQuaternion(ossa['index-finger-phalanx-distal'].quaternion);
  assert.ok(versoPunta.angleTo(palmo) < 0.05, `la falange guarda il palmo (${versoPunta.angleTo(palmo).toFixed(3)} rad)`);
  // e le altre dita non se ne accorgono
  const medio = new Vector3(0, 0, -1).applyQuaternion(ossa['middle-finger-phalanx-distal'].quaternion);
  assert.ok(medio.angleTo(palmo) > 1, 'il medio resta steso');
});

test('il lato della mano si legge da come si chiudono le dita', () => {
  assert.equal(latoDaGiunti(manoDiRiserva([0, 1.2, -0.4], 1, null, 1)), 1, 'la mano di riserva col pollice a destra è una sinistra');
  assert.equal(latoDaGiunti(manoDiRiserva([0, 1.2, -0.4], 1, null, -1)), -1, 'specchiata è una destra');
});

test('il telaio del palmo è una rotazione vera', () => {
  const q = telaioPalmo(new Vector3(0, 0, 0.07), new Vector3(0.03, 0, -0.02), new Vector3(-0.03, 0, -0.01));
  assert.ok(Math.abs(q.length() - 1) < 1e-6);
});
