// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fuocale, manoInCamera, rapportoPizzico, creaPizzico, aggiornaPizzico, PIZZICO,
  FiltroEuro, manoDiRiserva, OSSA,
} from '../src/gioco/mani-geometria.js';

const W = 640, H = 480;
const F = fuocale(W, 66);

/**
 * Quello che MediaPipe direbbe di una mano messa in `centro` (spazio fotocamera):
 * i punti proiettati nell'immagine e gli stessi punti in metri attorno al loro centro.
 */
function fotografa(centro, chiusa = 0, inclinata = 0) {
  const g = manoDiRiserva(centro, chiusa);
  // la mano di riserva ha le dita in avanti: `inclinata` la alza verso la fotocamera
  const c = Math.cos(inclinata), s = Math.sin(inclinata);
  for (let i = 0; i < 21; i++) {
    const y = g[i * 3 + 1] - centro[1], z = g[i * 3 + 2] - centro[2];
    g[i * 3 + 1] = centro[1] + y * c - z * s;
    g[i * 3 + 2] = centro[2] + y * s + z * c;
  }
  const immagine = [], mondo = [];
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < 21; i++) { mx += g[i * 3] / 21; my += g[i * 3 + 1] / 21; mz += g[i * 3 + 2] / 21; }
  for (let i = 0; i < 21; i++) {
    const x = g[i * 3], y = g[i * 3 + 1], z = g[i * 3 + 2];
    immagine.push({ x: (W / 2 + (x * F) / -z) / W, y: (H / 2 - (y * F) / -z) / H, z: 0 });
    mondo.push({ x: x - mx, y: -(y - my), z: -(z - mz) });
  }
  return { immagine, mondo };
}

test('mano: torna al suo posto, anche vista di taglio', () => {
  for (const inclinata of [0, 0.8, 1.4])
    for (const centro of [[0, -0.1, -0.45], [0.15, -0.2, -0.6], [-0.1, 0.05, -0.3]]) {
      const { immagine, mondo } = fotografa(centro, 0, inclinata);
      const m = manoInCamera(immagine, mondo, W, H, F);
      for (let k = 0; k < 3; k++)
        assert.ok(Math.abs(m.palmo[k] - centro[k]) < 0.004, `asse ${k}: ${m.palmo[k].toFixed(3)} contro ${centro[k]}`);
    }
});

test('mano: la focale sbagliata sposta solo la profondità', () => {
  const centro = [0.12, -0.15, -0.5];
  const { immagine, mondo } = fotografa(centro, 0, 1.4); // palmo verso la fotocamera
  const m = manoInCamera(immagine, mondo, W, H, fuocale(W, 75));
  assert.ok(Math.abs(m.palmo[0] - centro[0]) < 0.025, `x ${m.palmo[0].toFixed(3)}`);
  assert.ok(Math.abs(m.palmo[1] - centro[1]) < 0.025, `y ${m.palmo[1].toFixed(3)}`);
  assert.ok(m.distanza < 0.47 && m.distanza > 0.35, `con un campo più largo la mano risulta più vicina: ${m.distanza.toFixed(2)}`);
});

test('pizzico: aperta e chiusa si distinguono, e il punto sta fra le due dita', () => {
  const aperta = fotografa([0, 0, -0.4], 0);
  const chiusa = fotografa([0, 0, -0.4], 1);
  assert.ok(rapportoPizzico(aperta.mondo) > PIZZICO.apre, `aperta ${rapportoPizzico(aperta.mondo).toFixed(2)}`);
  assert.ok(rapportoPizzico(chiusa.mondo) < PIZZICO.chiude, `chiusa ${rapportoPizzico(chiusa.mondo).toFixed(2)}`);
  const m = manoInCamera(chiusa.immagine, chiusa.mondo, W, H, F);
  const d = Math.hypot(m.pizzico[0] - m.giunti[12], m.pizzico[1] - m.giunti[13], m.pizzico[2] - m.giunti[14]);
  assert.ok(d < 0.012);
});

test('pizzico: un fotogramma storto non fa cadere quello che tieni', () => {
  const st = creaPizzico();
  assert.equal(aggiornaPizzico(st, 0.9, 0.033), null);
  assert.equal(aggiornaPizzico(st, 0.2, 0.033), 'preso');
  assert.equal(aggiornaPizzico(st, 0.9, 0.033), null); // un solo fotogramma aperto
  assert.equal(aggiornaPizzico(st, 0.2, 0.033), null);
  assert.equal(st.attivo, true);
  let esito = null;
  for (let i = 0; i < 10 && !esito; i++) esito = aggiornaPizzico(st, 0.9, 0.033);
  assert.equal(esito, 'lasciato');
  assert.equal(st.attivo, false);
});

test('filtro: ferma il tremolio da fermi, non resta indietro in movimento', () => {
  const f = new FiltroEuro();
  let x = null;
  for (let i = 0; i < 90; i++) x = f.filtra([0.5 + (i % 2 ? 0.004 : -0.004), 0, 0], 1 / 30);
  assert.ok(Math.abs(x[0] - 0.5) < 0.0025, `tremolio residuo ${Math.abs(x[0] - 0.5).toFixed(4)}`);
  for (let i = 0; i < 30; i++) x = f.filtra([0.5 + (i + 1) * 0.02, 0, 0], 1 / 30); // 60 cm/s
  assert.ok(1.1 - x[0] < 0.05, `ritardo ${(1.1 - x[0]).toFixed(3)} m`);
});

test('ossa: ogni punto della mano è attaccato a qualcosa', () => {
  const visti = new Set(OSSA.flat());
  assert.equal(visti.size, 21);
});
