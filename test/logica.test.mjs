// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  creaImpasto, stendi, raggioMedio, raggioVerso, stesaCompleta, votoStesa, progressoStesa,
  bordoMedio, areaImpasto, spessoreMedio, VOLUME_IMPASTO,
  creaSugo, terrenoSugo, versa, scorri, spalma, sugoIn, misuraSugo, votoSugo, SUGO_MINIMO, MESTOLO_ML, VERSA_ML_S,
  sullaPizza, votoCondimento,
  COTTURA, livelloCottura, statoCottura, votoCottura, votoCotturaLati, SBILANCIO,
  zPala, riferimentoPala, creaInfornata, passoInfornata, FORNO, CENTRO,
  votoFinale, fascia, R_INIZIO, R_PIZZA, R_MASSIMO, SETTORI, RICETTE, NEL_MENU, SERVIZIO,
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

test('impasto: allargandolo si assottiglia, il volume resta quello del panetto', () => {
  const imp = creaImpasto();
  const prima = spessoreMedio(imp);
  assert.ok(Math.abs(prima * areaImpasto(imp) - VOLUME_IMPASTO) < 1e-12);
  stendiInTondo(imp);
  assert.ok(spessoreMedio(imp) < prima * 0.3, `da ${(prima * 1000).toFixed(1)} a ${(spessoreMedio(imp) * 1000).toFixed(1)} mm`);
  assert.ok(spessoreMedio(imp) > 0.0018 && spessoreMedio(imp) < 0.0035, 'una pizza stesa è spessa due o tre millimetri');
});

test('impasto: dal centro in fuori il cornicione resta, lavorando sull’orlo si schiaccia', () => {
  const bene = creaImpasto();
  stendiInTondo(bene);
  assert.ok(bordoMedio(bene) > 0.97, `cornicione ${bordoMedio(bene).toFixed(2)}`);
  const male = creaImpasto();
  const dt = 1 / 30;
  for (let t = 0; t < 60 && !stesaCompleta(male); t += dt) {
    const ang = t * 2.2, r = raggioMedio(male) * 0.98; // la mano sta sempre sull'orlo
    stendi(male, Math.cos(ang) * r, Math.sin(ang) * r, 0.3 * dt);
  }
  assert.ok(stesaCompleta(male));
  assert.ok(bordoMedio(male) < 0.4, `cornicione ${bordoMedio(male).toFixed(2)}`);
  assert.ok(votoStesa(male) < votoStesa(bene) - 12, `${votoStesa(male)} contro ${votoStesa(bene)}`);
});

test('impasto: l’orlo è una curva, senza spigoli fra un settore e l’altro', () => {
  const imp = creaImpasto();
  for (let i = 0; i < 300; i++) stendi(imp, 0.05, 0.02, 0.01);
  let salto = 0;
  for (let k = 0; k < 2000; k++) {
    const a = (k / 2000) * TAU, e = TAU / 2000;
    const curva = raggioVerso(imp, a + e) - 2 * raggioVerso(imp, a) + raggioVerso(imp, a - e);
    salto = Math.max(salto, Math.abs(curva));
  }
  assert.ok(salto < 2e-5, `la pendenza non salta (${salto.toExponential(1)}; con una spezzata sarebbe cento volte tanto)`);
  for (let i = 0; i < SETTORI; i++) assert.ok(Math.abs(raggioVerso(imp, (i / SETTORI) * TAU) - imp.raggi[i]) < 1e-12, 'e passa per i settori');
});

/** Una pizza stesa, col suo terreno pronto per il pomodoro. */
function stesa(bordo = 1) {
  const imp = creaImpasto();
  imp.raggi.fill(R_PIZZA);
  imp.bordo.fill(bordo);
  const sugo = creaSugo();
  terrenoSugo(sugo, imp);
  return { imp, sugo };
}
const cola = (sugo, secondi) => { for (let t = 0; t < secondi; t += 1 / 60) scorri(sugo, 1 / 60); };

test('sugo: versato al centro cola da solo, il volume resta e il cornicione lo ferma', () => {
  const { imp, sugo } = stesa();
  assert.equal(misuraSugo(sugo, imp).copertura, 0);
  for (let i = 0; i < Math.round((MESTOLO_ML / VERSA_ML_S) * 60); i++) { versa(sugo, 0, 0, VERSA_ML_S / 60); scorri(sugo, 1 / 60); }
  const subito = misuraSugo(sugo, imp);
  cola(sugo, 8);
  const dopo = misuraSugo(sugo, imp);
  assert.ok(Math.abs(dopo.ml - MESTOLO_ML) < 0.5, `ne restano ${dopo.ml.toFixed(1)} ml su ${MESTOLO_ML}`);
  assert.ok(dopo.copertura > subito.copertura + 0.1, `si allarga: da ${subito.copertura.toFixed(2)} a ${dopo.copertura.toFixed(2)}`);
  assert.ok(sugoIn(sugo, 0, 0) > sugoIn(sugo, 0.08, 0), 'ma al centro resta il mucchio');
  assert.ok(dopo.copertura < 0.9, 'da solo non arriva dappertutto: va steso');
  assert.equal(dopo.fuori, 0);
  assert.ok(dopo.bordo < 0.02, 'e non sale sul cornicione');
  cola(sugo, 4);
  assert.ok(sugo.mosso < 0.05, `poi si ferma (si muovono ancora ${sugo.mosso.toFixed(3)} ml a passo)`);
});

/** Il gesto del pizzaiolo: versa al centro, poi il fondo del mestolo a spirale verso fuori. */
function mestolata(sugo, imp, { fin = 0.78, giri = 5, secondi = 7 } = {}) {
  for (let i = 0; i < Math.round((MESTOLO_ML / VERSA_ML_S) * 60); i++) { versa(sugo, 0, 0, VERSA_ML_S / 60); scorri(sugo, 1 / 60); }
  let px = 0, pz = 0;
  for (let t = 0; t < secondi; t += 1 / 60) {
    const k = t / secondi, a = k * giri * TAU, r = k * (R_PIZZA - 0.022) * fin;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    spalma(sugo, x, z, x - px, z - pz);
    scorri(sugo, 1 / 60);
    px = x; pz = z;
  }
  cola(sugo, 2);
  return misuraSugo(sugo, imp);
}

test('sugo: versato e steso a spirale copre il disco, il cornicione resta pulito', () => {
  const { imp, sugo } = stesa();
  const m = mestolata(sugo, imp);
  assert.ok(m.copertura > 0.9, `copertura ${m.copertura.toFixed(2)}`);
  assert.ok(m.bordo < 0.15, `bordo ${m.bordo.toFixed(2)}`);
  assert.ok(m.fuori < 1, `sul banco ${m.fuori.toFixed(1)} ml`);
  assert.ok(Math.abs(m.ml - MESTOLO_ML) < 0.5, 'stendere non crea e non distrugge pomodoro');
  assert.ok(m.media > 1 && m.media < 2.6, `spesso ${m.media.toFixed(2)} mm`);
  assert.ok(votoSugo(m) >= 85, `voto ${votoSugo(m)}`);
});

test('sugo: poco non basta; sul cornicione e sul banco costa', () => {
  const { imp, sugo: poco } = stesa();
  versa(poco, 0, 0, 12);
  cola(poco, 6);
  assert.ok(misuraSugo(poco, imp).copertura < SUGO_MINIMO);

  const { sugo: tutto } = stesa();
  tutto.mm.fill(1.5);
  const m = misuraSugo(tutto, imp);
  assert.equal(m.copertura, 1);
  assert.equal(m.bordo, 1);
  assert.ok(m.fuori > 30, `sul banco ${m.fuori.toFixed(0)} ml`);
  assert.ok(votoSugo(m) <= 30, `voto ${votoSugo(m)}`);
});

test('sugo: dove il cornicione è schiacciato il pomodoro scappa sul banco', () => {
  const versaSullOrlo = (bordo) => {
    const { imp, sugo } = stesa(bordo);
    for (let i = 0; i < 60; i++) { versa(sugo, R_PIZZA - 0.035, 0, 0.6); scorri(sugo, 1 / 60); }
    cola(sugo, 6);
    return misuraSugo(sugo, imp).fuori;
  };
  const con = versaSullOrlo(1), senza = versaSullOrlo(0);
  assert.ok(con < 2, `col cornicione ne scappano ${con.toFixed(2)} ml su 36`);
  assert.ok(senza > 3 && senza > con * 3, `senza: ${senza.toFixed(2)} ml`);
});

test('condimenti: sparsi battono ammucchiati, e quelli che mancano si pagano', () => {
  const imp = creaImpasto();
  imp.raggi.fill(R_PIZZA);
  const giro = (n, r, tipo, da = 0.3) => Array.from({ length: n }, (_, i) => ({ tipo, x: Math.cos((i / n) * TAU + da) * r, z: Math.sin((i / n) * TAU + da) * r }));
  const sparsi = giro(6, 0.08, 'mozzarella');
  const mucchio = [0, 1, 2, 3, 4, 5].map((i) => ({ tipo: 'mozzarella', x: 0.05 + i * 0.004, z: 0.01 }));
  assert.ok(votoCondimento(sparsi, imp) >= 90, `sparsi ${votoCondimento(sparsi, imp)}`);
  assert.ok(votoCondimento(mucchio, imp) < 30, `mucchio ${votoCondimento(mucchio, imp)}`);
  assert.equal(votoCondimento([], imp), 0);
  assert.ok(sullaPizza(imp, 0.1, 0));
  assert.ok(!sullaPizza(imp, 0.16, 0));
  // una capricciosa fatta bene: ogni condimento per conto suo attorno al disco
  const ricetta = RICETTE.capricciosa.condimenti;
  const piena = ricetta.flatMap((c, k) => giro(c.pezzi, 0.05 + 0.022 * k, c.tipo, k * 0.7));
  assert.ok(votoCondimento(piena, imp, ricetta) >= 80, `capricciosa ${votoCondimento(piena, imp, ricetta)}`);
  // senza i funghi vale meno, in proporzione a quanti ne mancano
  const senza = piena.filter((p) => p.tipo !== 'funghi');
  assert.ok(votoCondimento(senza, imp, ricetta) < votoCondimento(piena, imp, ricetta) * 0.8);
  // un condimento tutto da una parte costa, anche se gli altri sono sparsi
  const storta = piena.map((p) => (p.tipo === 'prosciutto' ? { ...p, x: 0.06 + p.x * 0.1, z: p.z * 0.1 } : p));
  assert.ok(votoCondimento(storta, imp, ricetta) < votoCondimento(piena, imp, ricetta));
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

test('infornata: girandola a metà cuoce pari, senza girarla un lato resta indietro', () => {
  const dt = 1 / 30;
  const vai = (st, da, a, secondi) => {
    const eventi = [];
    for (let t = 0; t <= secondi; t += dt) {
      const e = passoInfornata(st, da + ((a - da) * t) / secondi, dt);
      if (e) eventi.push(e);
    }
    return eventi;
  };
  const inforna = (st) => { vai(st, -0.42, -1.25, 1); assert.deepEqual(vai(st, -1.25, -0.7, 0.6), ['deposta']); };

  const ferma = creaInfornata();
  inforna(ferma);
  vai(ferma, -0.7, -0.7, 9);
  assert.deepEqual(vai(ferma, -0.7, -1.25, 0.6), ['ripresa']);
  assert.deepEqual(vai(ferma, -1.25, -0.45, 0.8), ['servita']);
  assert.ok(ferma.lati[0] > ferma.lati[1] * (1 + SBILANCIO), `il lato del fuoco ${ferma.lati[0].toFixed(1)} s, l’altro ${ferma.lati[1].toFixed(1)} s`);
  assert.ok(Math.abs((ferma.lati[0] + ferma.lati[1]) / 2 - ferma.tForno) < 1e-9, 'in media è il tempo di forno');

  const girata = creaInfornata();
  inforna(girata);
  vai(girata, -0.7, -0.7, 4.2);
  assert.deepEqual(vai(girata, -0.7, -1.25, 0.6), ['ripresa']);
  // verso la bocca, di nuovo in fondo, e via la pala: resta giù girata
  assert.deepEqual(vai(girata, -1.25, -0.95, 0.4), []);
  assert.deepEqual(vai(girata, -0.95, -1.25, 0.4), []);
  assert.deepEqual(vai(girata, -1.25, -0.7, 0.6), ['girata']);
  assert.equal(girata.giri, 1);
  vai(girata, -0.7, -0.7, 4.2);
  assert.deepEqual(vai(girata, -0.7, -1.25, 0.6), ['ripresa']);
  assert.deepEqual(vai(girata, -1.25, -0.45, 0.8), ['servita']);
  assert.ok(Math.abs(girata.lati[0] - girata.lati[1]) < 1.6, `pari: ${girata.lati[0].toFixed(1)} e ${girata.lati[1].toFixed(1)} s`);
  assert.ok(votoCotturaLati(girata.lati) > votoCotturaLati(ferma.lati) + 8, `${votoCotturaLati(girata.lati)} contro ${votoCotturaLati(ferma.lati)}`);
  assert.equal(votoCotturaLati([11, 11]), 100);
});

test('voto finale: i pesi fanno cento e le fasce sono quattro', () => {
  assert.equal(votoFinale({ stesa: 100, sugo: 100, condimento: 100, cottura: 100 }), 100);
  assert.equal(votoFinale({ stesa: 0, sugo: 0, condimento: 0, cottura: 0 }), 0);
  // una pizza bianca non ha il voto del pomodoro: gli altri tre pesano come prima fra loro
  assert.equal(votoFinale({ stesa: 100, sugo: null, condimento: 100, cottura: 100 }), 100);
  assert.equal(votoFinale({ stesa: 100, sugo: null, condimento: 0, cottura: 0 }), 33);
  assert.equal(votoFinale({ stesa: 0, sugo: null, condimento: 0, cottura: 100 }), 40);
  assert.deepEqual([10, 55, 75, 90].map(fascia), [0, 1, 2, 3]);
});

test('ricette: sono quelle del menù, con i condimenti che il menù dice', async () => {
  const { ALL_ITEMS } = await import('../src/data/menu.js');
  const nelMenu = new Map(ALL_ITEMS.map((voce) => [voce.id, voce]));
  for (const [id, r] of Object.entries(RICETTE)) {
    const voce = nelMenu.get(id);
    assert.ok(voce, `${id} non è nel menù`);
    assert.equal(r.id, id);
    assert.equal(r.nome.it, voce.nameIT);
    assert.ok(r.condimenti.length >= 1 && r.condimenti.length <= 5, 'sul banco ci stanno cinque ciotole');
    for (const c of r.condimenti) {
      assert.ok(NEL_MENU[c.tipo], `${c.tipo}: manca la parola del menù`);
      assert.ok(voce.descIT.toLowerCase().includes(NEL_MENU[c.tipo]), `${id}: «${NEL_MENU[c.tipo]}» non sta in «${voce.descIT}»`);
      assert.ok(c.pezzi >= 3 && c.pezzi <= 8);
    }
    // il passo del pomodoro c'è se il menù dice «pelati»: una pizza bianca lo salta
    assert.equal(!r.bianca, voce.descIT.toLowerCase().includes('pelati'), `${id}: pomodoro sì o no, lo dice il menù («${voce.descIT}»)`);
  }
  assert.equal(RICETTE.paradiso.bianca, true);
  assert.equal(RICETTE.paradiso.condimenti.map((c) => c.tipo).join(), 'mozzarella,mele,gorgonzola');
  assert.equal(RICETTE.merel.condimenti.map((c) => c.tipo).join(), 'mozzarella,salame,tonno,carciofi');
  assert.deepEqual([...SERVIZIO].sort(), Object.keys(RICETTE).sort(), 'il servizio le fa tutte, una volta');
});
