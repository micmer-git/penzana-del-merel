// La testa: l'anticipo e il collo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, Quaternion, Vector3 } from 'three';
import { velocitaAngolare, anticipa, Testa, COLLO } from '../src/gioco/testa.js';

const asseY = new Vector3(0, 1, 0);

test('la velocità angolare fra due letture è quella con cui si è girata la testa', () => {
  const a = new Quaternion().setFromAxisAngle(asseY, 0.2);
  const b = new Quaternion().setFromAxisAngle(asseY, 0.2 + 0.03); // 0,03 rad in 1/60 s = 1,8 rad/s
  const v = velocitaAngolare(a, b, 1 / 60);
  assert.ok(Math.abs(v.y - 1.8) < 1e-3 && Math.abs(v.x) < 1e-6 && Math.abs(v.z) < 1e-6, v.toArray().join(' '));
  assert.equal(velocitaAngolare(a, a, 1 / 60).length(), 0);
});

test('anticipare porta la testa dove sarà', () => {
  const adesso = new Quaternion().setFromAxisAngle(asseY, 0.5);
  const fra40ms = anticipa(adesso, new Vector3(0, 2, 0), 0.04);
  assert.ok(fra40ms.angleTo(new Quaternion().setFromAxisAngle(asseY, 0.58)) < 1e-6);
  assert.ok(anticipa(adesso, new Vector3(), 0.04).angleTo(adesso) < 1e-6, 'ferma, resta dov’è');
});

test('guardando in giù gli occhi vanno avanti e scendono: è il collo', () => {
  const gruppo = new Object3D();
  gruppo.position.set(0, 1.5, 0);
  const testa = new Testa(gruppo);
  const dritta = testa.posizionePer(new Quaternion());
  assert.ok(dritta.distanceTo(new Vector3(0, 1.5, 0)) < 1e-9, 'guardando dritto gli occhi sono dove li mette il gioco');
  const giu = testa.posizionePer(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 3));
  assert.ok(giu.y < 1.5 && giu.z < 0, giu.toArray().join(' '));
  assert.ok(Math.abs(giu.distanceTo(testa.perno) - COLLO.length()) < 1e-9, 'sempre alla stessa distanza dal perno');
});
