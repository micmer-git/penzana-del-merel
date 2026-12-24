// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  creaImpasto, stendi, raggioMedio, raggioVerso, stesaCompleta, votoStesa, progressoStesa,
  creaSugo, versa, misuraSugo, votoSugo, SUGO_MINIMO,
  sullaPizza, votoCondimento,
  COTTURA, livelloCottura, statoCottura, votoCottura,
  zPala, riferimentoPala, creaInfornata, passoInfornata, FORNO, CENTRO,
  votoFinale, fascia, R_INIZIO, R_PIZZA, R_MASSIMO, SETTORI, RICETTE,
} from '../src/gioco/logica.js';

const TAU = Math.PI * 2;

/** Una mano che gira attorno all'impasto a metà raggio, a 30 cm/s. */
function stendiInTondo(imp, giriMassimi = 60) {
  const dt = 1 / 30;
  let t = 0;
  while (!stesaCompleta(imp) && t < giriMassimi) {
    const ang = t * 2.2;
    const r = raggioMedio(imp) * 0.6;
    stendi(imp, Math.cos(ang) * r, Math.sin(ang) * r, 0.3 * dt);
    t += dt;
  }
  return t;
}

test('impasto: parte pallina e non si muove senza lavoro', () => {
  const imp = creaImpasto();
  assert.equal(raggioMedio(imp).toFixed(3), R_INIZIO.toFixed(3));
  assert.equal(stendi(imp, 0.02, 0, 0), 0);
  assert.equal(progressoStesa(imp), 0);
});

test('impasto: girando in tondo si stende in un tempo da gioco e resta tondo', () => {
  const imp = creaImpasto();
  const secondi = stendiInTondo(imp);
  assert.ok(stesaCompleta(imp), 'non è arrivato a 33 cm');
  assert.ok(secondi > 5 && secondi < 30, `ci ha messo ${secondi.toFixed(1)} s`);
  assert.ok(votoStesa(imp) >= 80, `voto ${votoStesa(imp)}`);
});

test('impasto: lavorando un lato solo viene storto, e da solo quel lato non basta', () => {
  const imp = creaImpasto();
  for (let i = 0; i < 4000; i++) stendi(imp, 0.05, 0, 0.01);
  assert.ok(!stesaCompleta(imp), 'un lato solo non deve bastare a finire la stesa');
  assert.ok(raggioVerso(imp, 0) > raggioVerso(imp, Math.PI) + 0.03);
  const storto = votoStesa(imp);
  assert.ok(storto < 50, `voto ${storto}`);
  // girandoci intorno si finisce, ma la partenza storta si paga
  stendiInTondo(imp);
  assert.ok(stesaCompleta(imp));
  assert.ok(votoStesa(imp) < 70, `voto ${votoStesa(imp)}`);
});

test('impasto: una mano lontana non lo tocca, e non passa mai il massimo', () => {
  const imp = creaImpasto();
  assert.equal(stendi(imp, 0.3, 0, 0.05), 0);
  for (let i = 0; i < 20000; i++) stendi(imp, 0.05, 0.01, 0.02);
  for (let i = 0; i < SETTORI; i++) assert.ok(imp.raggi[i] <= R_MASSIMO + 1e-6);
});

test('sugo: a spirale copre il disco, il cornicione resta pulito', () => {
  const imp = creaImpasto();
  imp.raggi.fill(R_PIZZA);
  const sugo = creaSugo();
  assert.equal(misuraSugo(sugo, imp).copertura, 0);
  for (let a = 0; a < TAU * 5; a += 0.08) {
    const r = (a / (TAU * 5)) * R_PIZZA * 0.72;
    versa(sugo, Math.cos(a) * r, Math.sin(a) * r, 0.03);
  }
  const m = misuraSugo(sugo, imp);
  assert.ok(m.copertura > 0.9, `copertura ${m.copertura.toFixed(2)}`);
  assert.ok(m.bordo < 0.15, `bordo ${m.bordo.toFixed(2)}`);
  assert.equal(m.fuori, 0);
  assert.ok(votoSugo(m) >= 90);
});

test('sugo: una mestolata sola non basta, e sporcare il bordo costa', () => {
  const imp = creaImpasto();
  imp.raggi.fill(R_PIZZA);
  const poco = creaSugo();
  versa(poco, 0, 0, 0.03);
  assert.ok(misuraSugo(poco, imp).copertura < SUGO_MINIMO);

  const tutto = creaSugo();
  tutto.celle.fill(1);
  const m = misuraSugo(tutto, imp);
  assert.equal(m.copertura, 1);
  assert.equal(m.bordo, 1);
  assert.ok(m.fuori > 0);
  assert.ok(votoSugo(m) <= 45, `voto ${votoSugo(m)}`);
});

test('condimenti: sparsi battono ammucchiati', () => {
  const imp = creaImpasto();
  imp.raggi.fill(R_PIZZA);
  const sparsi = [0, 1, 2, 3, 4, 5].map((i) => ({
    x: Math.cos((i / 6) * TAU + 0.3) * 0.08,
    z: Math.sin((i / 6) * TAU + 0.3) * 0.08,
  }));
  const mucchio = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 0.05 + i * 0.004, z: 0.01 }));
  assert.ok(votoCondimento(sparsi, imp) >= 90, `sparsi ${votoCondimento(sparsi, imp)}`);
  assert.ok(votoCondimento(mucchio, imp) < 30, `mucchio ${votoCondimento(mucchio, imp)}`);
  assert.equal(votoCondimento([], imp), 0);
  assert.ok(sullaPizza(imp, 0.1, 0));
  assert.ok(!sullaPizza(imp, 0.16, 0));
});

test('cottura: cruda, giusta, bruciata', () => {
  assert.equal(statoCottura(1), 'cruda');
  assert.equal(statoCottura(COTTURA.cotta - 0.5), 'pallida');
  assert.equal(statoCottura(COTTURA.cotta + 1), 'giusta');
  assert.equal(statoCottura(COTTURA.giustaFino + 1), 'scura');
  assert.equal(statoCottura(COTTURA.bruciata + 1), 'bruciata');
  assert.equal(votoCottura(COTTURA.cotta), 100);
  assert.equal(votoCottura(COTTURA.giustaFino), 100);
  assert.equal(votoCottura(COTTURA.bruciata), 0);
  assert.ok(votoCottura(COTTURA.cotta / 2) < 40);
  assert.equal(livelloCottura(0), 0);
  assert.equal(livelloCottura(COTTURA.cotta + 1), 1);
  assert.equal(livelloCottura(COTTURA.bruciata + 5), 2);
});

test('pala: dove la prendi è il banco, il braccio teso arriva in fondo al forno', () => {
  for (const presa of [-0.2, -0.3, -0.45]) {
    const rif = riferimentoPala(presa);
    assert.ok(rif <= -0.24 && rif >= -0.36);
    assert.ok(Math.abs(zPala(rif, rif) - CENTRO.z) < 1e-9);
    // appena presa non deve trovarsi già nella zona dove la pizza si lascia
    assert.ok(zPala(presa, rif) > FORNO.depositoDa + 0.2, `presa a ${presa}: pala a ${zPala(presa, rif).toFixed(2)}`);
    assert.ok(zPala(rif - 0.27, rif) < FORNO.depositoDa - 0.15, 'il braccio teso deve arrivare in fondo');
    assert.ok(zPala(rif + 0.02, rif) > -0.52, 'tornando dove l’hai presa la pizza è servita');
  }
  assert.ok(zPala(-5) >= -1.38);
});

test('infornata: dentro, lasciata, cotta, ripresa, servita', () => {
  const st = creaInfornata();
  const dt = 1 / 30;
  const vai = (da, a, secondi) => {
    const eventi = [];
    for (let t = 0; t <= secondi; t += dt) {
      const e = passoInfornata(st, da + ((a - da) * t) / secondi, dt);
      if (e) eventi.push(e);
    }
    return eventi;
  };
  // spingere solo fino alla bocca non deposita
  assert.deepEqual(vai(-0.42, -0.9, 1), []);
  assert.deepEqual(vai(-0.9, -0.5, 1), []);
  assert.equal(st.fase, 'sullaPala');
  // spingere in fondo e tirare indietro sì
  assert.deepEqual(vai(-0.5, -1.25, 1.5), []);
  assert.deepEqual(vai(-1.25, -0.7, 1), ['deposta']);
  assert.ok(Math.abs(st.pizzaZ - -1.25) < 0.02);
  // la pala che resta dentro non la riprende subito: deve prima uscire
  const prima = st.tForno;
  assert.deepEqual(vai(-0.7, -0.7, COTTURA.cotta), []);
  assert.ok(st.tForno - prima > COTTURA.cotta - 0.2);
  assert.deepEqual(vai(-0.7, -1.25, 1), ['ripresa']);
  assert.deepEqual(vai(-1.25, -0.45, 1.2), ['servita']);
  assert.equal(statoCottura(st.tForno), 'giusta');
});

test('voto finale: i pesi fanno cento e le fasce sono quattro', () => {
  assert.equal(votoFinale({ stesa: 100, sugo: 100, condimento: 100, cottura: 100 }), 100);
  assert.equal(votoFinale({ stesa: 0, sugo: 0, condimento: 0, cottura: 0 }), 0);
  assert.deepEqual([10, 55, 75, 90].map(fascia), [0, 1, 2, 3]);
});

test('ricette: sono quelle del menù', async () => {
  const { ALL_ITEMS } = await import('../src/data/menu.js');
  const nelMenu = new Set(ALL_ITEMS.map((voce) => voce.id));
  for (const id of Object.keys(RICETTE)) assert.ok(nelMenu.has(id), `${id} non è nel menù`);
  assert.equal(RICETTE.merel.condimenti.map((c) => c.tipo).join(), 'mozzarella,salame,tonno,carciofi');
});
