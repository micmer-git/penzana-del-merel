// La fisica dei condimenti: cadere, coricarsi, rotolare, appoggiarsi, farsi spingere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mondo, creaCorpo, altoDi, ammucchia } from '../src/gioco/fisica.js';

const piano = () => 0;
const grumo = (p, altro = {}) => creaCorpo({ forma: 'grumo', raggio: 0.02, mezzoAlto: 0.01, massa: 0.012, p, ...altro });
const fetta = (p, altro = {}) => creaCorpo({ forma: 'disco', raggio: 0.022, mezzoAlto: 0.001, massa: 0.004, p, ...altro });
const oliva = (p, altro = {}) => creaCorpo({ forma: 'sfera', raggio: 0.008, massa: 0.004, rimbalzo: 0.3, p, ...altro });

/** Fa girare il mondo per `secondi`, e intanto guarda quanto il più basso è sceso sotto il suolo. */
function gira(mondo, secondi, dita = []) {
  let sotto = 0;
  for (let t = 0; t < secondi; t += 1 / 60) {
    mondo.avanza(1 / 60, dita);
    for (const c of mondo.corpi) sotto = Math.max(sotto, mondo.suolo(c.p[0], c.p[2]) - (c.p[1] - c.ext));
  }
  return sotto;
}

test('un tocco di mozzarella lasciato da 15 cm cade, si ferma sul banco e non ci entra', () => {
  const mondo = new Mondo({ suolo: piano });
  const c = mondo.aggiungi(grumo([0, 0.15, 0]));
  let tCaduta = 0;
  for (let t = 0; t < 3 && !c.tocca; t += 1 / 60) { mondo.avanza(1 / 60); tCaduta = t; }
  assert.ok(Math.abs(tCaduta - Math.sqrt((2 * 0.14) / 9.81)) < 0.04, `cade in ${tCaduta.toFixed(2)} s, come un sasso`);
  const sotto = gira(mondo, 1.5);
  assert.ok(sotto < 0.0006, `mai sotto il banco (${(sotto * 1000).toFixed(2)} mm)`);
  assert.ok(c.fermo, 'dopo un secondo e mezzo è fermo');
  assert.ok(Math.abs(c.p[1] - 0.01) < 0.0006, `appoggiato sulla sua pancia: ${c.p[1].toFixed(4)}`);
});

test('una fetta lasciata di taglio si corica', () => {
  const mondo = new Mondo({ suolo: piano });
  const s = Math.sin(1.4 / 2), k = Math.cos(1.4 / 2); // 80° attorno a z
  const c = mondo.aggiungi(fetta([0, 0.1, 0], { q: [0, 0, s, k] }));
  gira(mondo, 2);
  const alto = altoDi(c.q);
  assert.ok(Math.abs(alto[1]) > 0.995, `piatta (alto.y = ${alto[1].toFixed(3)})`);
  assert.ok(Math.abs(c.p[1] - 0.001) < 0.0006, `alta quanto il suo spessore: ${c.p[1].toFixed(4)}`);
  assert.ok(c.fermo);
});

test('due tocchi lasciati nello stesso punto non finiscono uno dentro l’altro', () => {
  const mondo = new Mondo({ suolo: piano });
  const a = mondo.aggiungi(grumo([0, 0.1, 0]));
  gira(mondo, 1);
  const b = mondo.aggiungi(grumo([0.003, 0.12, 0.001]));
  gira(mondo, 2.5);
  const piatto = Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]);
  const sopra = Math.abs(a.p[1] - b.p[1]);
  assert.ok(piatto > 0.03 || sopra > 0.012, `scostati di ${(piatto * 1000).toFixed(1)} mm, dislivello ${(sopra * 1000).toFixed(1)} mm`);
  assert.ok(mondo.tuttiFermi, 'e stanno fermi');
});

test('una fetta sopra un’altra sta più in alto, appoggiata, non dentro', () => {
  const mondo = new Mondo({ suolo: piano });
  const a = mondo.aggiungi(fetta([0, 0.05, 0]));
  gira(mondo, 1);
  const b = mondo.aggiungi(fetta([0.012, 0.06, 0]));
  gira(mondo, 2);
  assert.ok(b.p[1] > a.p[1] + 0.0008, `la seconda è sopra: ${(b.p[1] * 1000).toFixed(2)} mm contro ${(a.p[1] * 1000).toFixed(2)}`);
  assert.ok(b.p[1] < 0.012, 'ma non per aria');
  assert.ok(Math.abs(altoDi(b.q)[1]) > 0.8, 'appena inclinata');
  assert.ok(b.fermo);
});

test('un’oliva rotola giù da un pendio e si ferma in piano', () => {
  // un pendio del 30% fino a x = 0, poi piano
  const mondo = new Mondo({ suolo: (x) => (x < 0 ? -x * 0.3 : 0) });
  const c = mondo.aggiungi(oliva([-0.1, 0.03 + 0.0085, 0]));
  gira(mondo, 0.5);
  assert.ok(c.v[0] > 0.1, `prende velocità in discesa (${c.v[0].toFixed(2)} m/s)`);
  assert.ok(Math.hypot(...c.w) > 5, 'e gira su se stessa');
  gira(mondo, 6);
  assert.ok(c.p[0] > 0.02, `è arrivata in piano (${c.p[0].toFixed(3)})`);
  assert.ok(c.fermo, 'e alla fine si ferma');
  assert.ok(Math.abs(c.p[1] - 0.008) < 0.0006);
});

test('sul pomodoro l’oliva si ferma prima che sul marmo', () => {
  const lancia = (colla) => {
    const mondo = new Mondo({ suolo: piano, colla: () => colla });
    const c = mondo.aggiungi(oliva([0, 0.008, 0], { v: [0.5, 0, 0] }));
    gira(mondo, 6);
    return c.p[0];
  };
  const marmo = lancia(0), pomodoro = lancia(1);
  assert.ok(pomodoro < marmo * 0.5, `marmo ${marmo.toFixed(3)} m, pomodoro ${pomodoro.toFixed(3)} m`);
});

test('un tocco di mozzarella sul cornicione inclinato non scivola via', () => {
  const mondo = new Mondo({ suolo: (x) => 0.004 + Math.max(0, 0.01 - Math.abs(x) * 0.4) }); // una gobba dolce
  const c = mondo.aggiungi(grumo([0.012, 0.06, 0]));
  gira(mondo, 2.5);
  assert.ok(Math.abs(c.p[0] - 0.012) < 0.02, `è rimasto lì (${c.p[0].toFixed(3)})`);
  assert.ok(c.fermo);
});

test('un dito che arriva di lato sposta il pezzo, non lo attraversa', () => {
  const mondo = new Mondo({ suolo: piano });
  const c = mondo.aggiungi(grumo([0, 0.05, 0]));
  gira(mondo, 1);
  const dito = { x: -0.06, y: 0.012, z: 0, r: 0.009, vx: 0.2, vy: 0, vz: 0 };
  for (let t = 0; t < 0.4; t += 1 / 60) { dito.x += dito.vx / 60; mondo.avanza(1 / 60, [dito]); }
  assert.ok(c.p[0] > 0.01, `spinto avanti: ${c.p[0].toFixed(3)}`);
  assert.ok(c.p[0] - dito.x >= 0.029 - 1e-4, `mai dentro il dito (${((c.p[0] - dito.x) * 1000).toFixed(1)} mm)`);
  gira(mondo, 1.5);
  assert.ok(c.fermo, 'tolto il dito si ferma');
  assert.ok(c.p[0] < 0.2, 'senza schizzare via');
});

test('un pezzo tenuto segue le dita; lasciato in corsa, vola avanti', () => {
  const mondo = new Mondo({ suolo: piano });
  const c = mondo.aggiungi(grumo([0, 0.2, 0]));
  c.tenuto = [0, 0.2, 0];
  for (let t = 0; t < 0.5; t += 1 / 60) { c.tenuto[0] += 0.6 / 60; mondo.avanza(1 / 60); }
  assert.ok(Math.abs(c.p[0] - c.tenuto[0]) < 0.03, `sta con le dita (${((c.tenuto[0] - c.p[0]) * 1000).toFixed(1)} mm indietro)`);
  assert.ok(Math.abs(c.p[1] - 0.2) < 0.005, 'non cade finché è tenuto');
  const x = c.p[0];
  c.tenuto = null;
  gira(mondo, 2);
  assert.ok(c.p[0] > x + 0.06, `lanciato: atterra ${((c.p[0] - x) * 100).toFixed(0)} cm più avanti`);
  assert.ok(c.fermo);
});

test('l’orlo di una ciotola è un muro: chi ci arriva di lato non ci sale', () => {
  const mondo = new Mondo({ suolo: (x) => (x > 0.05 ? 0.06 : 0) });
  const c = mondo.aggiungi(oliva([0, 0.008, 0], { v: [0.6, 0, 0] }));
  gira(mondo, 3);
  assert.ok(c.p[0] < 0.05, `resta di qua (${c.p[0].toFixed(3)})`);
  assert.ok(c.p[1] < 0.02, 'e a terra');
});

test('una foglia cade più piano di un tocco di mozzarella', () => {
  const quando = (forma) => {
    const mondo = new Mondo({ suolo: piano });
    const c = mondo.aggiungi(creaCorpo({ forma, raggio: 0.02, mezzoAlto: 0.001, massa: 0.001, p: [0, 0.4, 0] }));
    let t = 0;
    while (!c.tocca && t < 5) { mondo.avanza(1 / 60); t += 1 / 60; }
    return t;
  };
  assert.ok(quando('foglia') > quando('grumo') * 1.25, `foglia ${quando('foglia').toFixed(2)} s, grumo ${quando('grumo').toFixed(2)} s`);
});

test('la stessa caduta dà sempre lo stesso risultato', () => {
  const prova = () => {
    const mondo = new Mondo({ suolo: (x, z) => 0.002 * Math.sin(x * 40) * Math.cos(z * 40) });
    const c = mondo.aggiungi(grumo([0.01, 0.2, -0.02], { v: [0.3, 0, 0.1], w: [3, 1, 2] }));
    gira(mondo, 2);
    return [...c.p, ...c.q];
  };
  assert.deepEqual(prova(), prova());
});

test('una ciotola si riempie: i pezzi stanno dentro, sopra il fondo, e non si compenetrano', () => {
  const R = 0.055;
  const interno = (x, z) => { const d = Math.hypot(x, z); return d < R ? 0.012 + 0.03 * (d / R) ** 2 : 0.06; };
  let s = 7;
  const caso = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const corpi = ammucchia({ pezzi: Array.from({ length: 12 }, () => ({ forma: 'grumo', raggio: 0.02, mezzoAlto: 0.011, massa: 0.012 })), suolo: interno, raggio: 0.03, quota: 0.09, caso });
  assert.equal(corpi.length, 12);
  for (const c of corpi) {
    assert.ok(Math.hypot(c.p[0], c.p[2]) < R, 'dentro la ciotola');
    assert.ok(c.p[1] - c.ext > interno(c.p[0], c.p[2]) - 0.001, 'sopra il fondo');
    assert.ok(c.p[1] < 0.12, 'non per aria');
  }
  let peggio = 0;
  for (let i = 0; i < corpi.length; i++) for (let j = i + 1; j < corpi.length; j++) {
    const a = corpi[i], b = corpi[j];
    const d = Math.hypot((a.p[0] - b.p[0]) / (a.r + b.r), (a.p[1] - b.p[1]) / (a.ext + b.ext), (a.p[2] - b.p[2]) / (a.r + b.r));
    peggio = Math.max(peggio, 1 - d);
  }
  assert.ok(peggio < 0.45, `la coppia più incastrata si sovrappone del ${(peggio * 100).toFixed(0)}% (gli ellissoidi sono larghi)`);
});

test('una foglia caduta a cavallo di un altro pezzo si ferma: non resta a tremare in bilico', () => {
  // misure dei pezzi veri: mezzo pomodorino e una foglia di basilico
  let peggio = '';
  const dove = [];
  for (let k = 0; k < 12; k++) {
    const mondo = new Mondo({ suolo: piano, colla: () => 0.3 });
    const sotto = mondo.aggiungi(creaCorpo({ forma: 'grumo', raggio: 0.013, mezzoAlto: 0.0072, lungo: 0.014, massa: 0.006, p: [0, 0.0072, 0] }));
    gira(mondo, 0.6);
    const a = (k / 12) * Math.PI * 2, d = 0.006 + 0.002 * k;
    const foglia = mondo.aggiungi(creaCorpo({
      forma: 'foglia', raggio: 0.0161, mezzoAlto: 0.0038, lungo: 0.0254, massa: 0.0004, rimbalzo: 0.02, attrito: 0.7,
      p: [Math.cos(a) * d, 0.07, Math.sin(a) * d], w: [(k % 3) - 1, 0.5, ((k + 1) % 3) - 1],
    }));
    gira(mondo, 3);
    if (!foglia.fermo || !sotto.fermo) peggio += ` caduta ${k}: foglia ${foglia.fermo ? 'ferma' : 'in moto'}, sotto ${sotto.fermo ? 'fermo' : 'in moto'};`;
    // e da ferma non si muove più
    const y = foglia.p[1];
    gira(mondo, 0.5);
    assert.ok(Math.abs(foglia.p[1] - y) < 1e-6, `caduta ${k}: ferma vuol dire ferma`);
    assert.ok(foglia.p[1] - foglia.ext > -0.0006, `caduta ${k}: non sotto il banco`);
    // o gli sta in testa, o gli sta di fianco: mai mezza dentro
    const lontana = Math.hypot(foglia.p[0] - sotto.p[0], foglia.p[2] - sotto.p[2]);
    const inTesta = foglia.p[1] - foglia.ext > sotto.p[1] + sotto.ext - 0.001;
    const diFianco = lontana > sotto.r * 0.9 + foglia.r * 0.8 - 0.0015;
    assert.ok(inTesta || diFianco, `caduta ${k}: a ${(lontana * 1000).toFixed(1)} mm, alta ${(foglia.p[1] * 1000).toFixed(1)} mm: né sopra né di fianco`);
    dove.push(inTesta ? 'sopra' : 'fianco');
  }
  assert.ok(dove.includes('sopra') && dove.includes('fianco'), `le due pose capitano tutte e due: ${dove.join(' ')}`);
  assert.equal(peggio, '', peggio);
});
