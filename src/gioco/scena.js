// Mani in pasta — la stanza: il forno a legna, il banco di marmo, gli attrezzi.
// Tutto in metri, con la testa di chi gioca in TESTA (logica.js) che guarda verso -z.
//
// Le superfici sono fotografie vere (materiali.js), gli oggetti scansioni vere, e
// le ombre le fanno due luci sole: la lampada sul banco e il fuoco che esce dalla
// bocca del forno. Due mappe d'ombra si disegnano una volta per fotogramma, non
// una per occhio: un telefono le regge.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BANCO_Y, CENTRO, FORNO, FUOCO } from './logica.js';
import { telaFarina, telaFuliggine, telaOmbra, teleSugo, trama, tramaRilievo, creaRumore } from './trame.js';
import { inMetri } from './materiali.js';
import { creaFuoco } from './fuoco.js';

/**
 * Dove stanno le cose sul banco (x, z). Niente tocca niente: lo controlla la prova
 * automatica (`ingombri()` qui sotto), che confronta queste impronte con gli oggetti veri.
 * Il banco va da x = ±0.8 e da z = −0.81 a −0.05; da z = −0.66 in là, al centro,
 * sporge la soglia del forno; l'impasto steso al massimo arriva a 19 cm dal centro.
 */
export const POSTI = {
  pentola: [-0.36, -0.5],
  // tre a destra in fila, due a sinistra davanti alla pentola: la quinta serve solo alla 4 Stagioni
  ciotole: [[0.335, -0.36], [0.335, -0.53], [0.335, -0.19], [-0.42, -0.3], [-0.3, -0.17]],
  campanello: [0.236, -0.104], // fuori dalla strada del piatto della pala, che sul banco passa largo ±17,5 cm
  cartoni: [0.614, -0.613],
  tagliere: [-0.66, -0.56],
  brocca: [-0.68, -0.69],
  strofinaccio: [0.67, -0.235],
  palaPiede: new THREE.Vector3(0.5, BANCO_Y, -0.18), // vicino a chi gioca: si prende a braccio raccolto
  palaCima: new THREE.Vector3(0.56, BANCO_Y + 1.05, -0.775),
};

/** La bocca del forno: mezza larghezza, piedritto, freccia dell'arco. */
export const BOCCA = { a: 0.27, piedritto: 0.06, freccia: 0.22 };
const FACCIA_Z = FORNO.boccaZ;
const SPESSORE = 0.16;
const CUPOLA = { z: -1.42, r: 0.62, schiaccia: 0.8 };
const STANZA = { mezza: 2.2, alta: 3.2, fondo: 1.7 };

/** Le misure degli oggetti scansionati, dopo la scala con cui stanno sul banco (metri). */
const SCALA_CIOTOLA = 1.15;
const SCALA_PENTOLA = 0.82;
export const CIOTOLA = { raggio: 0.0655 * SCALA_CIOTOLA, alta: 0.073 * SCALA_CIOTOLA };
export const PENTOLA = { raggio: 0.151 * SCALA_PENTOLA, alta: 0.108 * SCALA_PENTOLA, manici: 0.183 * SCALA_PENTOLA, pelo: 0.058, giro: 0.5 };

/** La pala: piatto 35×37 cm, manico 95 cm. L'origine è al centro del piatto. */
export const PALA = { piatto: 0.37, manico: 0.95 };

function sagomaBocca(percorso, y0) {
  percorso.moveTo(-BOCCA.a, y0);
  percorso.lineTo(-BOCCA.a, y0 + BOCCA.piedritto);
  percorso.absellipse(0, y0 + BOCCA.piedritto, BOCCA.a, BOCCA.freccia, Math.PI, 0, true);
  percorso.lineTo(BOCCA.a, y0);
  percorso.lineTo(-BOCCA.a, y0);
}

const ombreSi = (o, fa = true, prende = true) => {
  o.castShadow = fa;
  o.receiveShadow = prende;
  return o;
};

/** Un numero a caso ripetibile: la stanza è la stessa a ogni partita. */
function creaCaso(seme) {
  let s = seme >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * Costruisce la stanza. `magazzino` dà superfici e oggetti fotografati; gli oggetti
 * arrivano dopo, ognuno al suo posto. Torna i pezzi che il gioco muove e una
 * funzione `aggiorna(t)` per il fuoco.
 */
export function creaScena(renderer, magazzino, { ombre = 1024 } = {}) {
  const scena = new THREE.Scene();
  scena.background = new THREE.Color(0x0b0705);
  const caso = creaCaso(1959);

  // ------------------------------------------------------------ luce d'ambiente
  // finché la fotografia della stanza non arriva, un chiarore caldo dall'alto
  const riserva = new THREE.HemisphereLight(0xffd9b0, 0x1c120c, 0.35);
  scena.add(riserva);
  const accendiAmbiente = () => magazzino.ambiente().then((t) => {
    if (!t) return;
    scena.environment = t;
    scena.environmentIntensity = 0.3;
    scena.environmentRotation.y = 0.6; // il camino della fotografia dalla parte del forno
    riserva.intensity = 0.06;
  });
  accendiAmbiente();

  // ------------------------------------------------------------ materiali
  const S = (nome, opz) => magazzino.superficie(nome, opz);
  const M = {
    // la fotografia è di un muro a corsi alti: la si stringe finché un corso fa otto centimetri e mezzo
    mattoni: S('mattoni', { scala: 0.4 }),
    intonaco: S('intonaco', { color: 0xf1e3cf }),
    soffitto: S('intonaco', { color: 0x8a7663 }),
    pavimento: S('pavimento'),
    cotto: S('cotto', { scala: 0.6, color: 0xd9a583 }),
    volta: S('volta', { scala: 0.55, side: THREE.BackSide, vertexColors: true }),
    // i conci dell'arco: ognuno prende un mattone intero dalla fotografia del muro (UV già in 0..1)
    mattone: S('mattoni', { scala: 1 / 3, vertexColors: true, rilievo: 1.2 }),
    malta: S('intonaco', { scala: 0.3, color: 0xa39a8c }),
    banco: S('banco', { envMapIntensity: 1.5 }),
    legno: S('legno', { giro: Math.PI / 2 }),
    legnoScuro: S('legnoScuro', { scala: 1.6 }),
    trave: S('legnoScuro', { scala: 2.4, color: 0x8d7460 }),
    cartone: S('cartone'),
    tovaglia: S('tovaglia'),
    ottone: new THREE.MeshStandardMaterial({ color: 0xd9aa55, roughness: 0.2, metalness: 1, envMapIntensity: 2.2 }),
    ferro: new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.55, metalness: 0.7 }),
    sugo: new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0, envMapIntensity: 1.2 }),
  };
  {
    const t = teleSugo(256);
    M.sugo.map = trama(t.colore, [1.5, 1.5]);
    M.sugo.bumpMap = tramaRilievo(t.rilievo, [1.5, 1.5]);
    M.sugo.bumpScale = 1.6;
  }

  // ------------------------------------------------------------ luci
  // la lampada sul banco: luce calda dall'alto, con le ombre delle mani
  // il paralume stringe il fascio sul banco: non deve entrare nella bocca del forno
  const lampada = new THREE.SpotLight(0xffd6a0, 7.6, 5, 0.54, 0.95, 1.6);
  lampada.position.set(0.0, 2.02, -0.22);
  lampada.target.position.set(0, BANCO_Y, -0.4);
  lampada.castShadow = ombre > 0;
  if (ombre > 0) {
    lampada.shadow.mapSize.set(ombre, ombre);
    lampada.shadow.camera.near = 0.35;
    lampada.shadow.camera.far = 3.2;
    lampada.shadow.bias = -0.0008;
    // quanto si scosta chi riceve l'ombra: un centimetro toglieva l'ombra di contatto ai condimenti,
    // che sono alti pochi millimetri. Si scosta di qualche punto della mappa, non di più.
    lampada.shadow.normalBias = 0.002 * (2048 / ombre);
    lampada.shadow.radius = 2.5;
  }
  scena.add(lampada, lampada.target);
  // il chiarore della sala alle spalle: senza ombre, quanto basta a leggere il muro e la lavagna
  const sala = new THREE.PointLight(0xffc48a, 2.6, 7, 1.3);
  sala.position.set(0.3, 2.45, 1.0);
  scena.add(sala);

  // ------------------------------------------------------------ stanza
  const stanza = new THREE.Group();
  scena.add(stanza);
  const parete = (w, h, mat) => ombreSi(new THREE.Mesh(inMetri(new THREE.PlaneGeometry(w, h)), mat), false, true);
  const larga = STANZA.mezza * 2, fonda = STANZA.fondo - (FACCIA_Z - SPESSORE);
  const zMezzo = (STANZA.fondo + FACCIA_Z - SPESSORE) / 2;
  const dietro = parete(larga, STANZA.alta, M.intonaco);
  dietro.position.set(0, STANZA.alta / 2, STANZA.fondo);
  dietro.rotation.y = Math.PI;
  const sinistra = parete(fonda, STANZA.alta, M.intonaco);
  sinistra.position.set(-STANZA.mezza, STANZA.alta / 2, zMezzo);
  sinistra.rotation.y = Math.PI / 2;
  const destra = parete(fonda, STANZA.alta, M.intonaco);
  destra.position.set(STANZA.mezza, STANZA.alta / 2, zMezzo);
  destra.rotation.y = -Math.PI / 2;
  const pavimento = parete(larga, fonda, M.pavimento);
  pavimento.rotation.x = -Math.PI / 2;
  pavimento.position.set(0, 0, zMezzo);
  const soffitto = parete(larga, fonda, M.soffitto);
  soffitto.rotation.x = Math.PI / 2;
  soffitto.position.set(0, STANZA.alta, zMezzo);
  stanza.add(dietro, sinistra, destra, pavimento, soffitto);
  for (const x of [-1.45, 0, 1.45]) {
    const trave = ombreSi(new THREE.Mesh(inMetri(new RoundedBoxGeometry(0.17, 0.2, fonda, 2, 0.012)), M.trave), false, true);
    trave.position.set(x, STANZA.alta - 0.1, zMezzo);
    stanza.add(trave);
  }

  // ------------------------------------------------------------ il muro del forno
  const forno = new THREE.Group();
  scena.add(forno);
  const y0 = FORNO.pianoY;
  const facciata = new THREE.Shape();
  facciata.moveTo(-STANZA.mezza, 0);
  facciata.lineTo(STANZA.mezza, 0);
  facciata.lineTo(STANZA.mezza, STANZA.alta);
  facciata.lineTo(-STANZA.mezza, STANZA.alta);
  facciata.lineTo(-STANZA.mezza, 0);
  const buco = new THREE.Path();
  sagomaBocca(buco, y0);
  facciata.holes.push(buco);
  // le UV dell'estrusione sono già in metri
  const muroForno = ombreSi(new THREE.Mesh(new THREE.ExtrudeGeometry(facciata, { depth: SPESSORE, bevelEnabled: false, curveSegments: 36 }), M.mattoni));
  muroForno.position.z = FACCIA_Z - SPESSORE;
  forno.add(muroForno);

  // l'arco: la malta sotto, e sopra i mattoni a coltello uno per uno
  const anello = new THREE.Shape();
  const eaF = BOCCA.a + 0.125, ebF = BOCCA.freccia + 0.125;
  anello.moveTo(-eaF, y0);
  anello.lineTo(-eaF, y0 + BOCCA.piedritto);
  anello.absellipse(0, y0 + BOCCA.piedritto, eaF, ebF, Math.PI, 0, true);
  anello.lineTo(eaF, y0);
  anello.lineTo(BOCCA.a, y0);
  anello.lineTo(BOCCA.a, y0 + BOCCA.piedritto);
  anello.absellipse(0, y0 + BOCCA.piedritto, BOCCA.a, BOCCA.freccia, 0, Math.PI, false);
  anello.lineTo(-BOCCA.a, y0);
  anello.lineTo(-eaF, y0);
  const malta = ombreSi(new THREE.Mesh(new THREE.ExtrudeGeometry(anello, { depth: 0.012, bevelEnabled: false, curveSegments: 36 }), M.malta), false, true);
  malta.position.z = FACCIA_Z;
  forno.add(malta);

  const conci = [];
  const interi = magazzino.elenco.superfici.mattoni?.interi || [];
  /** Un concio: `fumo` (0..1) dice quanto l'ha annerito il forno. */
  const mattone = (w, h, d, x, y, z, rot, fumo = 0) => {
    const g = new RoundedBoxGeometry(w, h, d, 2, 0.004);
    const uv = g.attributes.uv, p = g.attributes.position;
    if (interi.length) {
      // un mattone intero della fotografia, per il lungo: il concio ne prende un pezzo delle sue proporzioni
      const [u0, y0f, u1, y1f] = interi[Math.floor(caso() * interi.length)];
      const alto = y1f - y0f;
      const lungo = Math.min(u1 - u0, alto * (h / w));
      const da = u0 + caso() * (u1 - u0 - lungo);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, da + uv.getY(i) * lungo, 1 - y1f + uv.getX(i) * alto);
    } else inMetri(g, caso() * 3, caso() * 3);
    const chiaro = 0.82 + caso() * 0.3;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      // il bordo verso la bocca è quello che il fumo lecca
      const dentro = 0.5 - p.getY(i) / h;
      const k = chiaro * (1 - fumo * (0.35 + 0.5 * dentro));
      col[i * 3] = k; col[i * 3 + 1] = k * (1 - fumo * 0.08); col[i * 3 + 2] = k * (1 - fumo * 0.14);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.rotateZ(rot);
    g.translate(x, y, z);
    conci.push(g);
  };
  const N_CONCI = 15;
  const ea = BOCCA.a + 0.0625, eb = BOCCA.freccia + 0.0625;
  for (let i = 0; i < N_CONCI; i++) {
    const ang = Math.PI * (i + 0.5) / N_CONCI;
    const rot = Math.atan2(Math.sin(ang) * ea, Math.cos(ang) * eb) - Math.PI / 2;
    mattone(0.054 + caso() * 0.004, 0.115, 0.05, Math.cos(ang) * ea, y0 + BOCCA.piedritto + Math.sin(ang) * eb, FACCIA_Z + 0.02 + caso() * 0.007, rot, 0.08 + 0.34 * Math.sin(ang) ** 2);
  }
  for (const lato of [-1, 1]) mattone(BOCCA.piedritto - 0.006, 0.115, 0.05, lato * ea, y0 + BOCCA.piedritto / 2, FACCIA_Z + 0.023, lato * Math.PI / 2, 0.2);
  forno.add(ombreSi(new THREE.Mesh(mergeGeometries(conci), M.mattone)));
  conci.forEach((g) => g.dispose());

  // la fuliggine sopra la bocca: scurisce il muro attorno all'arco, non l'arco né la bocca
  {
    const largo = 1.3, alto = 0.95, giu = y0 + BOCCA.piedritto;
    const sagoma = new THREE.Shape();
    sagoma.moveTo(-largo / 2, giu);
    sagoma.lineTo(largo / 2, giu);
    sagoma.lineTo(largo / 2, giu + alto);
    sagoma.lineTo(-largo / 2, giu + alto);
    sagoma.lineTo(-largo / 2, giu);
    const arco = new THREE.Path();
    arco.moveTo(-eaF, giu);
    arco.absellipse(0, giu, eaF, ebF, Math.PI, 0, true);
    arco.lineTo(-eaF, giu);
    sagoma.holes.push(arco);
    const g = new THREE.ShapeGeometry(sagoma, 28);
    const p = g.attributes.position, uv = g.attributes.uv;
    // la tela ha il nero in basso al centro: lo si porta in cima all'arco
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + largo / 2) / largo, 1 - (p.getY(i) - giu - ebF * 0.72) / alto);
    const fuliggine = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: trama(telaFuliggine(256)), transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
    fuliggine.position.z = FACCIA_Z + 0.004;
    fuliggine.renderOrder = 1;
    forno.add(fuliggine);
  }

  // la soglia di pietra e il rialzo che la porta
  const soglia = ombreSi(new THREE.Mesh(inMetri(new RoundedBoxGeometry(0.84, 0.05, 0.34, 2, 0.008)), M.cotto));
  soglia.position.set(0, y0 - 0.025, FACCIA_Z - 0.03);
  soglia.name = 'soglia';
  forno.add(soglia);
  const rialzo = ombreSi(new THREE.Mesh(inMetri(new THREE.BoxGeometry(0.8, y0 - 0.05 - BANCO_Y, 0.12)), M.mattoni));
  rialzo.position.set(0, (y0 - 0.05 + BANCO_Y) / 2, FACCIA_Z + 0.06);
  forno.add(rialzo);

  // dentro: il piano di cotto e la volta, più nera in alto e in fondo
  const piano = ombreSi(new THREE.Mesh(new THREE.CircleGeometry(CUPOLA.r, 56).rotateX(-Math.PI / 2), M.cotto), false, true);
  {
    const p = piano.geometry.attributes.position, uv = piano.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  }
  piano.position.set(0, y0 + 0.001, CUPOLA.z);
  forno.add(piano);
  const geoVolta = new THREE.SphereGeometry(CUPOLA.r, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  {
    const p = geoVolta.attributes.position, uv = geoVolta.attributes.uv;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const alto = p.getY(i) / CUPOLA.r;
      const dietroQ = Math.max(0, -p.getZ(i) / CUPOLA.r);
      const k = Math.max(0.12, 0.95 - alto * 0.75 - dietroQ * 0.2);
      col[i * 3] = k; col[i * 3 + 1] = k * 0.93; col[i * 3 + 2] = k * 0.88;
      uv.setXY(i, uv.getX(i) * Math.PI * 2 * CUPOLA.r, uv.getY(i) * Math.PI * 0.5 * CUPOLA.r);
    }
    geoVolta.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const volta = new THREE.Mesh(geoVolta, M.volta);
  volta.scale.y = CUPOLA.schiaccia;
  volta.position.set(0, y0, CUPOLA.z);
  volta.receiveShadow = true;
  forno.add(volta);

  const fuoco = creaFuoco(magazzino, { ombre: ombre > 0 ? Math.max(512, ombre / 2) : 0 });
  // in fondo al centro: davanti, a destra e a sinistra, c'è posto per due pizze
  fuoco.gruppo.position.set(FUOCO.x, y0, FUOCO.z);
  fuoco.faro.position.set(0, 0.27, 0.06);
  fuoco.faro.target.position.set(0, -0.16, 1.5); // verso il banco, attraverso la bocca
  forno.add(fuoco.gruppo);

  // la mensola sopra il forno
  const mensola = ombreSi(new THREE.Mesh(inMetri(new RoundedBoxGeometry(1.66, 0.085, 0.24, 2, 0.01)), M.legnoScuro));
  mensola.position.set(-0.47, 1.985, FACCIA_Z + 0.12);
  forno.add(mensola);
  // la staffa di sinistra sta oltre la barra delle comande: davanti ai foglietti li coprirebbe
  for (const x of [-1.24, 0.16]) {
    const reggi = ombreSi(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.18), M.ferro));
    reggi.position.set(x, 1.875, FACCIA_Z + 0.09);
    forno.add(reggi);
  }

  // ------------------------------------------------------------ banco
  const banco = new THREE.Group();
  scena.add(banco);
  const lastra = ombreSi(new THREE.Mesh(inMetri(new RoundedBoxGeometry(1.6, 0.04, 0.76, 3, 0.006)), M.banco));
  lastra.position.set(0, BANCO_Y - 0.02, -0.43);
  const mobile = ombreSi(new THREE.Mesh(inMetri(new THREE.BoxGeometry(1.54, BANCO_Y - 0.04, 0.7)), M.legnoScuro));
  mobile.position.set(0, (BANCO_Y - 0.04) / 2, -0.44);
  banco.add(lastra, mobile);

  // la farina spolverata: prende luce e ombra come il resto
  const farina = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: trama(telaFarina(1024)), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  farina.position.set(CENTRO.x, BANCO_Y + 0.0012, CENTRO.z);
  farina.renderOrder = 1;
  farina.receiveShadow = true;
  banco.add(farina);

  // l'ombra di contatto: quella morbida che le due luci non fanno, sotto ogni cosa posata
  const matOmbra = new THREE.MeshBasicMaterial({ map: trama(telaOmbra(128)), transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -1.5 });
  const geoOmbra = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const ombra = (raggio, opacita = 0.5) => {
    const m = new THREE.Mesh(geoOmbra, matOmbra.clone());
    m.material.opacity = opacita;
    m.scale.set(raggio * 2, 1, raggio * 2);
    m.renderOrder = 2;
    return m;
  };
  const ombraFissa = (x, z, raggio, opacita) => {
    const m = ombra(raggio, opacita);
    m.position.set(x, BANCO_Y + 0.0018, z);
    banco.add(m);
    return m;
  };

  // ---- la pentola di rame col pomodoro, e il cucchiaio di legno
  const pentola = new THREE.Group();
  pentola.position.set(POSTI.pentola[0], BANCO_Y, POSTI.pentola[1]);
  {
    // i pelati schiacciati a mano: un pelo mosso, coi pezzi che affiorano
    const rP = PENTOLA.raggio - 0.012;
    const anelli = new THREE.RingGeometry(0.0001, rP, 56, 14).rotateX(-Math.PI / 2);
    const pp = anelli.attributes.position, uvp = anelli.attributes.uv;
    const rum = creaRumore(47);
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i), z = pp.getZ(i);
      const d = Math.hypot(x, z) / rP;
      const pezzi = Math.max(0, rum.strati(0.5 + x * 3.1, 0.5 + z * 3.1, 9, 2) - 0.52) * 0.022;
      const onda = (rum.strati(0.5 + x * 1.3, 0.2 + z * 1.3, 4, 2) - 0.5) * 0.004;
      // contro il rame il pomodoro sale un filo: è denso, bagna la parete
      pp.setY(i, (pezzi + onda) * (1 - d * d * d) + 0.0025 * d * d * d * d);
      uvp.setXY(i, 0.5 + x * 3.2, 0.5 + z * 3.2);
    }
    anelli.computeVertexNormals();
    const pelati = new THREE.Mesh(anelli, M.sugo);
    pelati.position.y = PENTOLA.pelo;
    pelati.receiveShadow = true;
    pentola.add(pelati);
    pentola.userData.pelati = pelati;
  }
  banco.add(pentola);
  ombraFissa(POSTI.pentola[0], POSTI.pentola[1], 0.17, 0.45);
  magazzino.oggetto('pentola').then((o) => {
    if (!o) {
      // di riserva: un tegame tornito
      const R = PENTOLA.raggio, A = PENTOLA.alta;
      const profilo = [[0.0, 0.004], [R - 0.02, 0.004], [R - 0.004, 0.02], [R, A - 0.002], [R + 0.004, A], [R - 0.006, 0.02], [R - 0.024, 0.012], [0, 0.012]].map(([x, y]) => new THREE.Vector2(x, y));
      o = ombreSi(new THREE.Mesh(new THREE.LatheGeometry(profilo, 40), M.ottone));
    } else {
      o.scale.setScalar(SCALA_PENTOLA);
      o.rotation.y = PENTOLA.giro;
    }
    o.name = 'pentola';
    pentola.add(o);
  });

  // il cucchiaio: l'origine è il fondo della paletta. In mano il manico sale verso
  // chi gioca, corto e basso come lo tiene il pizzaiolo: la mano resta vicino al
  // disco, dove la fotocamera la vede.
  const mestolo = new THREE.Group();
  const versoMano = new THREE.Vector3(0, 0.6, 0.8).normalize();
  // il pomodoro nella paletta: un pelo appena bombato, non una palla
  const sugoNellaCoppa = new THREE.Mesh(new THREE.SphereGeometry(0.0235, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.2, 1.22), M.sugo);
  sugoNellaCoppa.position.set(0, 0.0085, 0);
  mestolo.add(sugoNellaCoppa);
  mestolo.userData.sugo = sugoNellaCoppa;
  mestolo.userData.presa = new THREE.Vector3().addScaledVector(versoMano, 0.19); // dove si pizzica
  // a riposo sta nella pentola: la paletta nel pomodoro, il manico appoggiato all'orlo dalla parte di chi gioca
  const aRiposo = new THREE.Vector3(0.35, 0.26, 0.9).normalize();
  mestolo.userData.riposoP = new THREE.Vector3(POSTI.pentola[0] - 0.035 * aRiposo.x, BANCO_Y + PENTOLA.pelo - 0.006, POSTI.pentola[1] - 0.035 * aRiposo.z);
  mestolo.userData.riposoQ = new THREE.Quaternion().setFromUnitVectors(versoMano, aRiposo);
  mestolo.position.copy(mestolo.userData.riposoP);
  mestolo.quaternion.copy(mestolo.userData.riposoQ);
  scena.add(mestolo);
  magazzino.oggetto('cucchiaio').then((o) => {
    if (!o) {
      const asta = ombreSi(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.2, 10), M.legno));
      asta.position.copy(versoMano).multiplyScalar(0.1);
      asta.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), versoMano);
      mestolo.add(asta);
      return;
    }
    // il cucchiaio scansionato sta sdraiato lungo z: si trova da che parte ha la paletta
    // (dove è più largo) e lo si gira col manico verso la mano
    const mesh = o.getObjectByProperty('isMesh', true);
    const p = mesh.geometry.attributes.position;
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    let largoMin = 0, largoMax = 0;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), ax = Math.abs(p.getX(i));
      if (z > bb.max.z - 0.05) largoMax = Math.max(largoMax, ax);
      if (z < bb.min.z + 0.05) largoMin = Math.max(largoMin, ax);
    }
    const palettaInAvanti = largoMax > largoMin; // la paletta è dalla parte di +z
    const zPaletta = palettaInAvanti ? bb.max.z - 0.035 : bb.min.z + 0.035;
    const manico = new THREE.Vector3(0, 0, palettaInAvanti ? -1 : 1);
    const su = new THREE.Vector3(0, 1, 0);
    const lato = new THREE.Vector3().crossVectors(su, manico);
    // dove vanno quei tre assi: il manico verso la mano, il cavo della paletta in su
    const suNuovo = new THREE.Vector3(0, 1, 0).addScaledVector(versoMano, -versoMano.y).normalize();
    const latoNuovo = new THREE.Vector3().crossVectors(suNuovo, versoMano);
    const da = new THREE.Matrix4().makeBasis(lato, su, manico);
    const a = new THREE.Matrix4().makeBasis(latoNuovo, suNuovo, versoMano);
    o.quaternion.setFromRotationMatrix(a.multiply(da.invert()));
    o.position.set(0, -bb.min.y, -zPaletta).applyQuaternion(o.quaternion);
    o.position.y += 0.002;
    mestolo.add(o);
  });

  // il filo di pomodoro che cola dal mestolo: alto 1, con la cima nell'origine; la partita lo allunga
  const colata = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0075, 1, 12, 6, true).translate(0, -0.5, 0), M.sugo);
  {
    // non è un tubo: si stringe e si allarga mentre scende
    const pc = colata.geometry.attributes.position;
    for (let i = 0; i < pc.count; i++) {
      const k = 1 + 0.22 * Math.sin(pc.getY(i) * 17 + 1.3);
      pc.setX(i, pc.getX(i) * k);
      pc.setZ(i, pc.getZ(i) * k);
    }
    colata.geometry.computeVertexNormals();
  }
  colata.visible = false;
  colata.castShadow = true;
  scena.add(colata);

  // ---- le ciotole di legno: si mostrano quelle che servono alla ricetta
  /** L'interno di una ciotola: quanto è alta, sopra il banco, a ogni distanza dal suo centro. */
  const N_PROFILO = 28;
  const profiloCiotola = new Float32Array(N_PROFILO + 1);
  for (let k = 0; k <= N_PROFILO; k++) {
    // di riserva (e finché la scansione non arriva): una scodella tornita
    const d = k / N_PROFILO;
    profiloCiotola[k] = d < 0.5 ? 0.012 : d > 0.97 ? CIOTOLA.alta : 0.012 + (CIOTOLA.alta - 0.012) * ((d - 0.5) / 0.47) ** 1.7;
  }
  /** Altezza della ciotola sopra il banco a distanza `d` dal suo centro; 0 se si è fuori. */
  const altoCiotola = (d) => {
    const t = (d / CIOTOLA.raggio) * N_PROFILO;
    if (t >= N_PROFILO) return 0;
    const i = Math.floor(t);
    return profiloCiotola[i] + (profiloCiotola[i + 1] - profiloCiotola[i]) * (t - i);
  };
  const ciotole = POSTI.ciotole.map(([x, z], i) => {
    const g = new THREE.Group();
    g.position.set(x, BANCO_Y, z);
    g.rotation.y = i * 1.7;
    g.visible = false;
    g.userData.ombra = ombraFissa(x, z, CIOTOLA.raggio * 1.45, 0.42);
    g.userData.ombra.visible = false;
    banco.add(g);
    return g;
  });
  magazzino.oggetto('ciotola').then((o) => {
    if (!o) {
      const profilo = [];
      for (let k = 0; k <= N_PROFILO; k++) profilo.push(new THREE.Vector2((k / N_PROFILO) * CIOTOLA.raggio, profiloCiotola[k]));
      profilo.push(new THREE.Vector2(CIOTOLA.raggio + 0.004, CIOTOLA.alta - 0.002), new THREE.Vector2(CIOTOLA.raggio * 0.55, 0), new THREE.Vector2(0, 0));
      o = ombreSi(new THREE.Mesh(new THREE.LatheGeometry(profilo, 36), M.legno));
    } else {
      o.scale.setScalar(SCALA_CIOTOLA);
      // l'interno vero della scansione: un raggio dall'alto a ogni distanza, tutt'intorno
      o.updateMatrixWorld(true);
      const raggio = new THREE.Raycaster();
      const giu = new THREE.Vector3(0, -1, 0), da = new THREE.Vector3();
      for (let k = 0; k <= N_PROFILO; k++) {
        const d = Math.min(0.985, k / N_PROFILO) * CIOTOLA.raggio;
        let alto = 0, visti = 0;
        for (let a = 0; a < 8; a++) {
          da.set(Math.cos(a * 0.785 + 0.2) * d, 0.5, Math.sin(a * 0.785 + 0.2) * d);
          raggio.set(da, giu);
          const colpo = raggio.intersectObject(o, true)[0];
          if (colpo) { alto = Math.max(alto, colpo.point.y); visti++; }
        }
        if (visti) profiloCiotola[k] = alto;
      }
      profiloCiotola[N_PROFILO] = Math.max(profiloCiotola[N_PROFILO], profiloCiotola[N_PROFILO - 1]);
    }
    o.name = 'ciotola';
    ciotole.forEach((g, i) => g.add(i ? o.clone() : o));
  });

  /** Mostra le ciotole che servono a una ricetta: una per condimento. I pezzi ce li mette la partita. */
  function preparaCiotole(condimenti) {
    ciotole.forEach((g, i) => {
      const c = condimenti[i];
      g.visible = g.userData.ombra.visible = !!c;
      g.userData.tipo = c ? c.tipo : null;
    });
  }

  // ---- la pala: un piatto di legno smussato in punta e il manico lungo
  const pala = new THREE.Group();
  {
    const s = new THREE.Shape();
    const mw = 0.175, lz = PALA.piatto / 2;
    s.moveTo(-0.03, lz);
    s.lineTo(-mw + 0.03, lz - 0.02);
    s.quadraticCurveTo(-mw, lz - 0.03, -mw, lz - 0.07);
    s.lineTo(-mw, -lz + 0.05);
    s.quadraticCurveTo(-mw, -lz - 0.045, 0, -lz - 0.06);
    s.quadraticCurveTo(mw, -lz - 0.045, mw, -lz + 0.05);
    s.lineTo(mw, lz - 0.07);
    s.quadraticCurveTo(mw, lz - 0.03, mw - 0.03, lz - 0.02);
    s.lineTo(0.03, lz);
    s.lineTo(-0.03, lz);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 2, curveSegments: 14 });
    g.rotateX(Math.PI / 2); // la sagoma è disegnata in (x, z): la si sdraia
    g.translate(0, 0.004, 0);
    const piatto = ombreSi(new THREE.Mesh(inMetri(g), M.legno));
    const gm = new THREE.CylinderGeometry(0.0125, 0.0145, PALA.manico, 14).rotateX(Math.PI / 2);
    const uvm = gm.attributes.uv;
    for (let i = 0; i < uvm.count; i++) uvm.setXY(i, uvm.getX(i) * 0.08, uvm.getY(i) * PALA.manico);
    const manico = ombreSi(new THREE.Mesh(gm, M.legno));
    manico.position.z = lz + PALA.manico / 2 - 0.01;
    pala.add(piatto, manico);
  }
  // a riposo sta in piedi contro il muro, piatto in alto
  const versoGiu = POSTI.palaPiede.clone().sub(POSTI.palaCima).normalize();
  pala.userData.riposoQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), versoGiu);
  pala.userData.riposoP = POSTI.palaPiede.clone().addScaledVector(versoGiu, -(PALA.piatto / 2 + PALA.manico));
  pala.userData.presa = POSTI.palaPiede.clone().addScaledVector(versoGiu, -0.22); // 22 cm sopra il piede
  pala.position.copy(pala.userData.riposoP);
  pala.quaternion.copy(pala.userData.riposoQ);
  scena.add(pala);

  // ---- il campanello di fine pizza: ottone lucido
  const campanello = new THREE.Group();
  campanello.position.set(POSTI.campanello[0], BANCO_Y, POSTI.campanello[1]);
  {
    const base = ombreSi(new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.012, 32), M.ferro));
    base.position.y = 0.006;
    const profilo = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI / 2;
      profilo.push(new THREE.Vector2(Math.cos(a) * 0.042 + (i < 3 ? 0.002 * (3 - i) : 0), 0.012 + Math.sin(a) * 0.034));
    }
    const calotta = ombreSi(new THREE.Mesh(new THREE.LatheGeometry(profilo, 36), M.ottone));
    const pulsante = ombreSi(new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.018, 14), M.ottone));
    pulsante.position.y = 0.054;
    const testa = ombreSi(new THREE.Mesh(new THREE.SphereGeometry(0.0095, 14, 10), M.ottone));
    testa.position.y = 0.064;
    campanello.add(base, calotta, pulsante, testa);
  }
  campanello.visible = false;
  banco.add(campanello);

  // ---- i cartoni d'asporto, col marchio vero
  const cartoni = new THREE.Group();
  cartoni.position.set(POSTI.cartoni[0], BANCO_Y, POSTI.cartoni[1]);
  cartoni.name = 'cartoni';
  const geoCartone = inMetri(new RoundedBoxGeometry(0.34, 0.042, 0.34, 1, 0.003));
  for (let i = 0; i < 4; i++) {
    const c = ombreSi(new THREE.Mesh(geoCartone, M.cartone));
    c.position.set((i % 2) * 0.008, 0.021 + i * 0.0425, (i % 3) * 0.005);
    c.rotation.y = (i % 2 ? 1 : -1) * 0.012 * i; // quasi in pila: storti di un dito
    cartoni.add(c);
  }
  banco.add(cartoni);
  ombraFissa(POSTI.cartoni[0], POSTI.cartoni[1], 0.27, 0.45);

  // ---- lo strofinaccio a quadri, piegato davanti ai cartoni
  {
    const g = new RoundedBoxGeometry(0.2, 0.014, 0.3, 3, 0.006);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.0025 * Math.sin(p.getX(i) * 40) * Math.sin(p.getZ(i) * 31));
    g.computeVertexNormals();
    const strofinaccio = ombreSi(new THREE.Mesh(inMetri(g), M.tovaglia));
    strofinaccio.position.set(POSTI.strofinaccio[0], BANCO_Y + 0.008, POSTI.strofinaccio[1]);
    strofinaccio.rotation.y = 0.1;
    strofinaccio.name = 'strofinaccio';
    banco.add(strofinaccio);
    ombraFissa(POSTI.strofinaccio[0], POSTI.strofinaccio[1], 0.2, 0.3);
  }

  // ---- il tagliere con la brocca, in fondo a sinistra
  magazzino.oggetto('tagliere').then((o) => {
    if (!o) return;
    o.position.set(POSTI.tagliere[0], BANCO_Y, POSTI.tagliere[1]);
    o.rotation.y = Math.PI / 2 + 0.04;
    o.name = 'tagliere';
    banco.add(o);
    ombraFissa(POSTI.tagliere[0], POSTI.tagliere[1], 0.26, 0.4);
  });
  magazzino.oggetto('brocca').then((o) => {
    if (!o) return;
    o.scale.setScalar(0.58);
    o.position.set(POSTI.brocca[0], BANCO_Y + 0.041, POSTI.brocca[1]);
    o.rotation.y = 2.2;
    o.name = 'brocca';
    banco.add(o);
  });

  // ---- sulla mensola: le bottiglie e il lume
  // la mensola sta fuori dal fascio della lampada e da quello del fuoco: quello che ci sta
  // sopra non fa ombra, e non entra nelle mappe d'ombra (sono i due oggetti più fitti)
  const senzaOmbra = (o) => o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  magazzino.oggetto('bottiglie').then((o) => {
    if (!o) return;
    senzaOmbra(o);
    o.position.set(-1.05, 2.028, FACCIA_Z + 0.11);
    forno.add(o);
  });
  magazzino.oggetto('lume').then((o) => {
    if (!o) return;
    senzaOmbra(o);
    o.scale.setScalar(0.4);
    o.position.set(-0.05, 2.028, FACCIA_Z + 0.12);
    forno.add(o);
  });

  // ---- la lampada sopra il banco
  const bulbo = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.6, 3.6) }));
  bulbo.position.set(0, 2.1, -0.22);
  scena.add(bulbo);
  magazzino.oggetto('lampada').then((o) => {
    if (o) {
      o.scale.setScalar(0.86);
      o.position.set(0, STANZA.alta + 0.02, -0.22);
      o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
      scena.add(o);
      bulbo.position.y = STANZA.alta + 0.02 - 1.17 * 0.86;
    } else {
      const paralume = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f2a25, roughness: 0.5, side: THREE.DoubleSide }));
      paralume.position.set(0, 2.16, -0.22);
      scena.add(paralume);
    }
    lampada.position.y = bulbo.position.y - 0.05;
  });

  // ------------------------------------------------------------ la lavagna
  const telaLavagna = document.createElement('canvas');
  telaLavagna.width = 1024;
  telaLavagna.height = 448;
  const tramaLavagna = trama(telaLavagna);
  tramaLavagna.anisotropy = 8;
  const lavagna = new THREE.Group();
  lavagna.position.set(0, 1.715, FACCIA_Z + 0.014);
  const cornice = ombreSi(new THREE.Mesh(inMetri(new RoundedBoxGeometry(0.88, 0.41, 0.026, 2, 0.006)), M.legnoScuro));
  // il gesso si deve leggere anche nel buio della cucina: la scritta tiene un po' di luce sua
  const ardesia = new THREE.Mesh(new THREE.PlaneGeometry(0.81, 0.34), new THREE.MeshStandardMaterial({
    map: tramaLavagna, roughness: 0.92, envMapIntensity: 0.3, emissive: 0xffffff, emissiveMap: tramaLavagna, emissiveIntensity: 0.55,
  }));
  ardesia.position.z = 0.0135;
  ardesia.receiveShadow = true;
  lavagna.add(cornice, ardesia);
  scena.add(lavagna);

  // ------------------------------------------------------------ il segno: «pizzica qui»
  // un anello d'oro sdraiato attorno alla cosa da prendere: si capisce che è un invito, non un oggetto
  const faro = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.035, 8, 64).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.25, 0.36), transparent: true, opacity: 0.85, depthWrite: false }),
  );
  faro.renderOrder = 9;
  faro.visible = false;
  scena.add(faro);

  // ------------------------------------------------------------ le cose vere alle pareti
  const caricatore = new THREE.TextureLoader();
  const quadro = (file, x, y, lato, alto) => {
    caricatore.load(file, (foto) => {
      foto.colorSpace = THREE.SRGBColorSpace;
      foto.anisotropy = 4;
      const prop = foto.image.width / foto.image.height;
      const g = new THREE.Group();
      const largo = alto * prop;
      g.add(ombreSi(new THREE.Mesh(inMetri(new RoundedBoxGeometry(largo + 0.07, alto + 0.07, 0.024, 2, 0.006)), M.legnoScuro)));
      const f = new THREE.Mesh(new THREE.PlaneGeometry(largo, alto), new THREE.MeshStandardMaterial({ map: foto, roughness: 0.35, envMapIntensity: 0.6 }));
      f.position.z = 0.0125;
      g.add(f);
      if (lato === 0) g.position.set(x, y, FACCIA_Z + 0.013);
      else {
        g.position.set(lato * (STANZA.mezza - 0.013), y, x);
        g.rotation.y = -lato * Math.PI / 2;
      }
      scena.add(g);
    }, undefined, () => {});
  };
  quadro('/img/tarcisio_e_fiore_locanda.jpg', -1.5, 1.5, 0, 0.44);
  quadro('/img/50_anni_orezzo_tarcisio.jpg', 1.42, 1.56, 0, 0.44);
  quadro('/img/trattoria_alpina_historical_photo.png', -0.2, 1.6, -1, 0.52);
  const marchio = { trama: null, quando: [] };
  caricatore.load('/img/la_penzana_logo.jpg', (logo) => {
    marchio.trama = logo;
    marchio.quando.forEach((fn) => fn(logo));
    logo.colorSpace = THREE.SRGBColorSpace;
    logo.anisotropy = 4;
    const prop = logo.image.width / logo.image.height;
    const l = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2 * Math.min(1.4, prop), 0.2 / Math.max(1, 1 / prop)).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: logo, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1 }),
    );
    l.position.set(0.008, 4 * 0.0425 + 0.0006, 0.005);
    l.receiveShadow = true;
    cartoni.add(l);
  }, undefined, () => {});

  /** Il fuoco che respira, e il faro che pulsa. */
  function aggiorna(t) {
    fuoco.aggiorna(t);
    if (faro.visible) {
      const p = 0.5 + 0.5 * Math.sin(t * 4.2);
      faro.scale.setScalar((faro.userData.raggio || 0.03) * (0.94 + 0.12 * p));
      faro.material.opacity = 0.35 + 0.5 * p;
    }
  }

  /**
   * Il telefono non regge (lo dice visore.js, un gradino alla volta): prima via le
   * ombre del fuoco, poi quelle della lampada più piccole, poi via anche quelle.
   */
  function alleggerisci(gradino) {
    if (gradino >= 2 && fuoco.faro.castShadow) fuoco.faro.castShadow = false;
    if (gradino >= 4 && lampada.castShadow && lampada.shadow.mapSize.x > 512) {
      lampada.shadow.mapSize.set(512, 512);
      lampada.shadow.map?.dispose();
      lampada.shadow.map = null;
    }
    if (gradino >= 5) lampada.castShadow = false;
  }

  /**
   * Le impronte delle cose ferme sul banco: servono alla fisica (i pezzi e le mani non ci
   * passano dentro) e alla prova che controlla che niente tocchi niente.
   * Tonde: { x, z, r, alto }. Squadrate: { x, z, mx, mz (mezzi lati), giro, alto }.
   * `sopra`: sta appoggiata su quell'altra, e va bene così.
   */
  function impronte() {
    const lista = [
      { nome: 'pentola', tondo: true, x: POSTI.pentola[0], z: POSTI.pentola[1], r: PENTOLA.raggio, alto: PENTOLA.alta, pentola: true },
      { nome: 'manici', x: POSTI.pentola[0], z: POSTI.pentola[1], mx: PENTOLA.manici, mz: 0.03, giro: PENTOLA.giro, alto: PENTOLA.alta, sopra: 'pentola' },
      { nome: 'cartoni', x: POSTI.cartoni[0], z: POSTI.cartoni[1], mx: 0.183, mz: 0.183, giro: 0, alto: 0.172 },
      { nome: 'tagliere', x: POSTI.tagliere[0], z: POSTI.tagliere[1], mx: 0.132, mz: 0.232, giro: 0, alto: 0.041 },
      { nome: 'brocca', tondo: true, x: POSTI.brocca[0], z: POSTI.brocca[1], r: 0.059, alto: 0.21, sopra: 'tagliere' },
      { nome: 'strofinaccio', x: POSTI.strofinaccio[0], z: POSTI.strofinaccio[1], mx: 0.118, mz: 0.162, giro: 0, alto: 0.02 },
      { nome: 'soglia', x: 0, z: FACCIA_Z - 0.03, mx: 0.42, mz: 0.17, giro: 0, alto: FORNO.pianoY - BANCO_Y },
      { nome: 'pala', tondo: true, x: POSTI.palaPiede.x, z: POSTI.palaPiede.z, r: 0.02, alto: 0, soloProva: true },
    ];
    ciotole.forEach((g, i) => {
      if (g.visible) lista.push({ nome: `ciotola ${i + 1}`, tondo: true, x: g.position.x, z: g.position.z, r: CIOTOLA.raggio, alto: CIOTOLA.alta, ciotola: i });
    });
    if (campanello.visible) lista.push({ nome: 'campanello', tondo: true, x: POSTI.campanello[0], z: POSTI.campanello[1], r: 0.053, alto: 0.074 });
    return lista;
  }

  /** Per la prova: ogni impronta con l'ingombro vero del suo oggetto (o null se non è ancora arrivato). */
  function ingombri() {
    const scatola = new THREE.Box3();
    const veri = {
      pentola: pentola.getObjectByName('pentola'), cartoni, soglia, campanello: campanello.visible ? campanello : null,
      tagliere: banco.getObjectByName('tagliere'), brocca: banco.getObjectByName('brocca'), strofinaccio: banco.getObjectByName('strofinaccio'),
    };
    ciotole.forEach((g, i) => { veri[`ciotola ${i + 1}`] = g.visible && g.getObjectByName('ciotola') ? g : null; });
    veri.manici = veri.pentola;
    scena.updateMatrixWorld(true);
    return impronte().map((im) => {
      const o = veri[im.nome];
      let vero = null;
      if (o) {
        scatola.setFromObject(o, true); // vertice per vertice: un oggetto girato non si gonfia
        vero = [scatola.min.x, scatola.min.z, scatola.max.x, scatola.max.z, scatola.max.y - BANCO_Y];
      }
      return { ...im, vero };
    });
  }

  return {
    scena, materiali: M, aggiorna, alleggerisci, luceFuoco: fuoco.luce, lampada, fuoco,
    colata, impronte, ingombri, altoCiotola,
    /** Dopo che la scheda grafica è stata persa e ridata: la luce d'ambiente va rifatta. */
    riaccendi() {
      scena.environment = null;
      riserva.intensity = 0.35;
      return accendiAmbiente();
    },
    pentola, mestolo, ciotole, preparaCiotole, pala, campanello, faro,
    /** Il marchio dei cartoni arriva dopo: `fn(trama)` viene chiamata quando c'è. */
    conMarchio(fn) {
      if (marchio.trama) fn(marchio.trama);
      else marchio.quando.push(fn);
    },
    lavagna: { tela: telaLavagna, trama: tramaLavagna },
    ombra,
  };
}
