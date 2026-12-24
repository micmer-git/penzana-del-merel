// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  creaImpasto, stendi, raggioMedio, raggioVerso, stesaCompleta, votoStesa, progressoStesa,
  bordoMedio, areaImpasto, spessoreMedio, VOLUME_IMPASTO,
  creaSugo, terrenoSugo, versa, scorri, spalma, sugoIn, misuraSugo, votoSugo, SUGO_MINIMO, MESTOLO_ML, VERSA_ML_S,
  sullaPizza, votoCondimento,
  COTTURA, livelloCottura, statoCottura, votoCottura, votoCotturaLati, SBILANCIO,
  zPala, riferimentoPala, creaCorsa, passoCorsa, cuociLati, avvisoCottura, postoLibero, posaPala, nelPiatto, adagia,
  dalPiatto, adagiaSul, CUNEO, POSTI_FORNO, FUOCO, VOLTA, LAMA, FORNO, CENTRO,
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
  assert.ok(zPala(-5) >= -1.4);
});

test('la corsa sulla pala: una pizza cruda resta nel forno solo se spinta in fondo e poi lasciata', () => {
  const vai = (st, da, a, passi = 40) => {
    const eventi = [];
    for (let i = 0; i <= passi; i++) {
      const e = passoCorsa(st, da + ((a - da) * i) / passi);
      if (e && eventi[eventi.length - 1] !== e) eventi.push(e);
    }
    return eventi;
  };
  const st = creaCorsa(CENTRO.z, true);
  // spingere solo fino alla bocca non deposita, e nemmeno tornare indietro da lì
  assert.deepEqual(vai(st, -0.42, -0.9), []);
  assert.deepEqual(vai(st, -0.9, -0.5), []);
  // una pizza cruda riportata sul banco non è «uscita dal forno»
  assert.deepEqual(vai(st, -0.5, -0.4), []);
  // in fondo e indietro di un palmo: resta giù
  assert.deepEqual(vai(st, -0.4, -1.25), []);
  assert.deepEqual(vai(st, -1.25, -1.1), ['deposta']);
});

test('la corsa sulla pala: ripresa nel forno, o esce dalla bocca o viene rimessa giù (girata)', () => {
  const vai = (st, da, a, passi = 40) => {
    const eventi = [];
    for (let i = 0; i <= passi; i++) {
      const e = passoCorsa(st, da + ((a - da) * i) / passi);
      if (e && eventi[eventi.length - 1] !== e) eventi.push(e);
    }
    return eventi;
  };
  // tirata dritta fuori: nessun deposito per strada, e oltre la bocca è fuori
  const fuori = creaCorsa(-1.2, false);
  assert.deepEqual(vai(fuori, -1.2, FORNO.fuoriDa - 0.02), []);
  assert.deepEqual(vai(fuori, FORNO.fuoriDa - 0.02, -0.5), ['fuori']);
  // verso la bocca, di nuovo in fondo, e via la pala: resta giù
  const gira = creaCorsa(-1.2, false);
  assert.deepEqual(vai(gira, -1.2, -0.98), []);
  assert.deepEqual(vai(gira, -0.98, -1.25), []);
  assert.deepEqual(vai(gira, -1.25, -1.1), ['deposta']);
  // un tremito della mano (due dita avanti e indietro) non la rimette giù
  const trema = creaCorsa(-1.2, false);
  assert.deepEqual(vai(trema, -1.2, -1.15), []);
  assert.deepEqual(vai(trema, -1.15, -1.24), []);
  assert.deepEqual(vai(trema, -1.24, -1.1), []);
});

test('il forno: girandola a metà cuoce pari, senza girarla un lato resta indietro', () => {
  const dt = 1 / 30;
  const cuoci = (lati, giri, secondi) => { for (let t = 0; t < secondi; t += dt) cuociLati(lati, giri, dt); };
  const ferma = [0, 0];
  cuoci(ferma, 0, COTTURA.cotta);
  assert.ok(ferma[0] > ferma[1] * (1 + SBILANCIO), `la metà verso il fuoco ${ferma[0].toFixed(1)} s, l’altra ${ferma[1].toFixed(1)} s`);
  assert.ok(Math.abs((ferma[0] + ferma[1]) / 2 - COTTURA.cotta) < 0.1, 'in media è il tempo di forno');
  const girata = [0, 0];
  cuoci(girata, 0, COTTURA.cotta * 0.6);
  assert.equal(avvisoCottura(girata, 0), 'gira', 'a metà cottura il forno chiede di girarla');
  assert.equal(avvisoCottura(girata, 1), null, 'appena girata non lo chiede più');
  cuoci(girata, 1, COTTURA.cotta * 0.6);
  assert.ok(Math.abs(girata[0] - girata[1]) < 0.5, `pari: ${girata[0].toFixed(1)} e ${girata[1].toFixed(1)} s`);
  assert.equal(avvisoCottura(girata, 1), 'pronta');
  assert.ok(votoCotturaLati(girata) > votoCotturaLati(ferma) + 8, `${votoCotturaLati(girata)} contro ${votoCotturaLati(ferma)}`);
  assert.equal(votoCotturaLati([COTTURA.cotta + 2, COTTURA.cotta + 2]), 100);
  // dimenticata: prima chiede di toglierla, poi brucia
  cuoci(girata, 1, COTTURA.bruciata - COTTURA.cotta);
  assert.equal(avvisoCottura(girata, 1), 'brucia');
  // c'è il tempo di stendere la pizza dopo: almeno mezzo minuto fra «pronta» e «brucia»
  const lenta = [0, 0];
  let pronta = -1, brucia = -1;
  for (let t = 0; t < 200 && brucia < 0; t += dt) {
    cuociLati(lenta, t < COTTURA.cotta * 0.7 ? 0 : 1, dt);
    const a = avvisoCottura(lenta, 1);
    if (a === 'pronta' && pronta < 0) pronta = t;
    if (a === 'brucia') brucia = t;
  }
  assert.ok(pronta > 0 && brucia - pronta > 30, `pronta a ${pronta.toFixed(0)} s, brucia a ${brucia.toFixed(0)} s`);
});

test('i due posti del forno: la pala arriva a uno senza passare sull’altro, e non tocca i piedritti', () => {
  assert.equal(postoLibero([null, null], 0.2, -1.3), 0);
  assert.equal(postoLibero([null, null], -0.2, -1.3), 1);
  assert.equal(postoLibero([{}, null], 0.2, -1.3), 1, 'occupato quello vicino, va nell’altro');
  assert.equal(postoLibero([{}, {}], 0, -1.3), -1);
  const [destra, sinistra] = POSTI_FORNO;
  assert.ok(Math.hypot(destra.x - sinistra.x, destra.z - sinistra.z) >= 2 * R_MASSIMO + 0.02, 'due pizze stese al massimo non si toccano');
  for (const [posto, altro] of [[destra, sinistra], [sinistra, destra]]) {
    // la mano che porta il piatto su quel posto: si cerca, come fa chi gioca guardando la pala
    let meglio = null;
    for (let x = -0.34; x <= 0.34; x += 0.005) for (let z = -0.72; z <= -0.3; z += 0.005) {
      const q = posaPala(x, z, -0.3);
      const d = Math.hypot(q.x - posto.x, q.z - posto.z);
      if (!meglio || d < meglio.d) meglio = { d, x, z };
    }
    assert.ok(meglio.d < 0.02, `il piatto arriva sul posto (scarto ${(meglio.d * 100).toFixed(1)} cm)`);
    assert.ok(Math.sign(meglio.x) === -Math.sign(posto.x), 'la mano da una parte, il piatto dall’altra: il manico fa perno nella bocca');
    assert.ok(Math.abs(meglio.x) < 0.25 && meglio.z > -0.72, `con la mano a portata di braccio (${meglio.x.toFixed(2)}, ${meglio.z.toFixed(2)})`);
    // lungo tutta la spinta, con la mano che va dritta verso quel punto
    for (let k = 0; k <= 1; k += 0.01) {
      const q = posaPala(meglio.x * k, -0.3 + (meglio.z + 0.3) * k, -0.3);
      // la pizza dell'altro posto, vista dal piatto: deve restare fuori dal suo rettangolo
      const p = nelPiatto(q, altro.x, altro.z);
      // passa a più di due dita dall'orlo di una pizza da 33 cm: lì la partita non fa nemmeno scavalcare il piatto
      assert.ok(dalPiatto(p) > R_PIZZA + 0.02, `a ${Math.round(k * 100)}% della spinta il piatto passa sull’altra pizza (a ${(dalPiatto(p) * 100).toFixed(1)} cm dal suo centro)`);
      // gli angoli del piatto dentro lo spessore della bocca (da z −0.80 a −0.96, larga ±0.27)
      const s = Math.sin(q.giro), c = Math.cos(q.giro);
      for (const [lato, avanti] of [[-LAMA.mezza, LAMA.punta], [LAMA.mezza, LAMA.punta], [-LAMA.mezza, -LAMA.coda], [LAMA.mezza, -LAMA.coda]]) {
        const x = q.x + lato * c + avanti * s, z = q.z + lato * s - avanti * c;
        if (z < FORNO.boccaZ && z > FORNO.boccaZ - 0.16) assert.ok(Math.abs(x) < 0.27, `a ${Math.round(k * 100)}% un angolo del piatto entra nel piedritto (x ${x.toFixed(3)}, z ${z.toFixed(3)})`);
      }
    }
  }
  // il piatto non entra nella brace, da nessuna parte lo si spinga; e una pizza sul piatto non tocca i ciocchi
  for (let x = -0.4; x <= 0.4; x += 0.02) for (let z = -0.3; z >= -0.8; z -= 0.01) {
    const q = posaPala(x, z, -0.3);
    const s = Math.sin(q.giro), c = Math.cos(q.giro);
    for (const lato of [-LAMA.mezza, 0, LAMA.mezza]) {
      const px = q.x + lato * c + LAMA.punta * s, pz = q.z + lato * s - LAMA.punta * c;
      assert.ok(Math.hypot(px - FUOCO.x, pz - FUOCO.z) >= 0.3 - 1e-9, `mano (${x.toFixed(2)}, ${z.toFixed(2)}): la punta è nella brace`);
      assert.ok(pz > -0.96 || Math.hypot(px, pz - VOLTA.z) <= 0.62 - 0.01, `mano (${x.toFixed(2)}, ${z.toFixed(2)}): la punta è nel muro della volta`);
    }
    assert.ok(Math.hypot(q.x - FUOCO.x, q.z - FUOCO.z) >= 0.3 + R_MASSIMO, `mano (${x.toFixed(2)}, ${z.toFixed(2)}): la pizza sul piatto è nella brace`);
  }
  for (const posto of POSTI_FORNO) assert.ok(Math.hypot(posto.x - FUOCO.x, posto.z - FUOCO.z) >= 0.3 + R_MASSIMO + 0.02, 'una pizza al suo posto, stesa al massimo, non tocca la brace');
  // mezzo millimetro di mano non fa mai saltare il piatto: nemmeno sfiorando la brace, dove il fermo si scioglie
  for (let z = -0.3; z >= -0.75; z -= 0.01) {
    let prima = null;
    for (let x = -0.4; x <= 0.4; x += 0.0005) {
      const q = posaPala(x, z, -0.3);
      if (prima) {
        const passo = Math.hypot(q.x - prima.x, q.z - prima.z) + LAMA.punta * Math.abs(q.giro - prima.giro);
        assert.ok(passo < 0.012, `mano (${x.toFixed(4)}, ${z.toFixed(2)}): la punta salta di ${(passo * 1000).toFixed(1)} mm`);
      }
      prima = q;
    }
  }
  // la pala è continua dove comincia a far perno: niente scatto entrando nella bocca
  for (const x of [-0.15, 0, 0.12]) {
    let prima = null;
    for (let z = -0.3; z > -0.7; z -= 0.002) {
      const q = posaPala(x, z, -0.3);
      if (prima) assert.ok(Math.hypot(q.x - prima.x, q.z - prima.z) < 0.012 && Math.abs(q.giro - prima.giro) < 0.03, `scatto a z mano ${z.toFixed(3)}`);
      prima = q;
    }
  }
});

test('la pizza col piatto sotto: sta in bilico, poi si corica, e il piatto non la attraversa mai', () => {
  const alto = 0.0135;
  assert.deepEqual(adagia(-0.01, 0.165, alto), { su: 0, piega: 0, sopra: 0 });
  for (const r of [0.15, 0.165, 0.19]) for (const pende of [0, 0.03, 0.06, 0.1]) {
    const tp = Math.tan(pende);
    let prima = adagia(0, r, alto, pende);
    for (let sotto = 0.002; sotto <= 2 * r + 0.1; sotto += 0.002) {
      const a = adagia(sotto, r, alto, pende);
      const dove = `r ${r}, pende ${pende}, sotto ${sotto.toFixed(3)}`;
      const m = Math.tan(a.piega), corda = 2 * r - sotto;
      const lontano = a.su - m * r; // il bordo lontano
      assert.ok(lontano >= -1e-9, `${dove}: il bordo lontano affonda nel piano di ${(-lontano * 1000).toFixed(2)} mm`);
      assert.ok(Math.abs(a.su - prima.su) < 0.004 && Math.abs(a.piega - prima.piega) < 0.02, `${dove}: scatto (${prima.su.toFixed(4)} → ${a.su.toFixed(4)} m, ${prima.piega.toFixed(3)} → ${a.piega.toFixed(3)} rad)`);
      if (sotto >= CUNEO) {
        // sopra la punta (se la punta è sotto il disco) e sopra il piatto sotto il bordo vicino: mai dentro
        if (corda > 0) assert.ok(lontano + m * corda >= alto - 1e-9, `${dove}: la punta buca la pizza di ${((alto - lontano - m * corda) * 1000).toFixed(2)} mm`);
        const vicino = lontano + m * 2 * r, piatto = alto + tp * Math.min(sotto, 2 * r + 0.0) + (corda < 0 ? tp * 0 : 0);
        assert.ok(vicino >= piatto - 1e-9 || corda < 0, `${dove}: il piatto buca il bordo vicino di ${((piatto - vicino) * 1000).toFixed(2)} mm`);
      }
      // coricata: alla quota e con la pendenza del piatto sotto il suo centro
      if (a.sopra === 1) {
        assert.ok(Math.abs(a.piega - pende) < 1e-9, `${dove}: coricata prende la pendenza del piatto`);
        assert.ok(Math.abs(a.su - (alto + tp * (r - corda))) < 1e-9, `${dove}: e sta sulla sua faccia`);
      }
      prima = a;
    }
    assert.equal(prima.sopra, 1);
  }
});

test('la pizza col piatto sotto, da qualunque parte arrivi: il piatto non la attraversa, lei non affonda e non scatta', () => {
  const alto = 0.0135;
  for (const r of [0.15, R_PIZZA, R_MASSIMO]) for (const pende of [0, 0.05, 0.1]) for (const giro of [0, 0.35, -0.7]) {
    const s = Math.sin(giro), c = Math.cos(giro), tp = Math.tan(pende);
    // il piatto passa sulla pizza (ferma in 0, 0) di punta, di sbieco e di fianco, più o meno centrato
    for (const dir of [0, 0.5, 1, 1.5, -0.8]) for (const fuoriAsse of [-0.16, -0.06, 0, 0.1]) {
      let prima = null;
      for (let t = -0.6; t <= 0.25; t += 0.002) {
        const px = Math.sin(dir) * t + Math.cos(dir) * fuoriAsse, pz = -Math.cos(dir) * t + Math.sin(dir) * fuoriAsse;
        const a = adagiaSul({ x: px, z: pz, giro }, 0, 0, r, alto, pende);
        const dove = `r ${r}, pende ${pende}, giro ${giro}, da ${dir}, fuori asse ${fuoriAsse}, a ${t.toFixed(3)}`;
        const ripida = Math.hypot(a.gx, a.gz);
        assert.ok(a.su - ripida * r >= -1e-9, `il bordo basso della pizza affonda nel piano (${dove})`);
        if (a.sd >= r) {
          assert.equal(a.su, 0, `il piatto non la tocca e lei si alza (${dove})`);
          prima = a;
          continue;
        }
        // la faccia del piatto, dove sta sotto il disco, non lo supera
        const cu = Math.min(1, Math.max(0, (r - a.sd) / CUNEO)), cuneo = cu * cu * (3 - 2 * cu);
        for (let i = 0; i <= 10; i++) for (let j = 0; j <= 14; j++) {
          const l = -LAMA.mezza + (i / 10) * 2 * LAMA.mezza, av = -LAMA.coda + (j / 14) * (LAMA.punta + LAMA.coda);
          const wx = px + l * c + av * s, wz = pz + l * s - av * c;
          if (Math.hypot(wx, wz) > r) continue;
          const faccia = (alto + tp * (LAMA.punta - av)) * cuneo;
          assert.ok(a.su + a.gx * wx + a.gz * wz >= faccia - 1e-7, `il piatto entra nella pizza di ${((faccia - a.su - a.gx * wx - a.gz * wz) * 1000).toFixed(2)} mm (${dove})`);
        }
        // coricata: sta sul piatto, con la sua pendenza
        if (a.sopra >= 1) {
          // (se sporge oltre la punta di un piatto che pende, il suo bordo tocca il piano e la tiene un filo più su)
          const sulPiatto = alto + tp * (LAMA.punta - a.avanti);
          assert.ok(Math.abs(a.su - Math.max(sulPiatto, tp * r)) < 1e-9, `coricata non sta sulla faccia del piatto (${dove})`);
          assert.ok(Math.abs(ripida - tp) < 1e-9, `coricata non ha la pendenza del piatto (${dove})`);
        }
        // due millimetri di corsa non la fanno scattare
        if (prima && a.avanti > -0.05) {
          const passo = Math.abs(a.su - prima.su) + r * Math.hypot(a.gx - prima.gx, a.gz - prima.gz);
          assert.ok(passo < 0.008, `scatta di ${(passo * 1000).toFixed(1)} mm in 2 mm di corsa (${dove})`);
        }
        prima = a;
      }
    }
  }
  // di punta e centrata è la regola del bilico di prima: stessa quota, stessa pendenza
  for (const pende of [0, 0.06]) for (let sotto = 0.002; sotto < 0.3; sotto += 0.004) {
    const r = R_PIZZA;
    const a = adagiaSul({ x: 0, z: r + LAMA.punta - sotto, giro: 0 }, 0, 0, r, alto, pende);
    const v = adagia(sotto, r, alto, pende);
    assert.ok(Math.abs(a.su - v.su) < 0.004, `di punta, sotto di ${(sotto * 100).toFixed(1)} cm: ${(a.su * 1000).toFixed(1)} mm contro ${(v.su * 1000).toFixed(1)}`);
  }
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
