// Mani in pasta — la stanza: il forno a legna, il banco di marmo, gli attrezzi.
// Tutto in metri, con la testa di chi gioca in TESTA (logica.js) che guarda verso -z.
//
// Niente ombre vere (costano troppo in due occhi su un telefono): la luce del fuoco
// e una lampada sul banco, più le macchie scure sotto mani e ciotole.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BANCO_Y, CENTRO, FORNO } from './logica.js';
import {
  teleMattoni, telaIntonaco, telaMarmo, telaLegno, telaCotto, telaFarina, telaFuliggine, telaOmbra, telaAlone,
  trama, tramaRilievo,
} from './trame.js';
import { creaPezzo } from './pezzi.js';

/** Dove stanno le cose sul banco (x, z). */
export const POSTI = {
  pentola: [-0.35, -0.47],
  ciotole: [[0.35, -0.47], [0.33, -0.27], [-0.33, -0.27], [0.21, -0.655]],
  campanello: [-0.2, -0.6],
  palaPiede: new THREE.Vector3(0.5, BANCO_Y, -0.18), // vicino a chi gioca: si prende a braccio raccolto
  palaCima: new THREE.Vector3(0.56, BANCO_Y + 1.05, -0.775),
};

/** La bocca del forno: mezza larghezza, piedritto, freccia dell'arco. */
export const BOCCA = { a: 0.27, piedritto: 0.06, freccia: 0.22 };
const FACCIA_Z = FORNO.boccaZ;
const SPESSORE = 0.14;
const CUPOLA = { z: -1.42, r: 0.62, schiaccia: 0.8 };

/** La pala: piatto 35×37 cm, manico 95 cm. L'origine è al centro del piatto. */
export const PALA = { piatto: 0.37, manico: 0.95 };

function sagomaBocca(percorso, y0) {
  percorso.moveTo(-BOCCA.a, y0);
  percorso.lineTo(-BOCCA.a, y0 + BOCCA.piedritto);
  percorso.absellipse(0, y0 + BOCCA.piedritto, BOCCA.a, BOCCA.freccia, Math.PI, 0, true);
  percorso.lineTo(BOCCA.a, y0);
  percorso.lineTo(-BOCCA.a, y0);
}

/** Una fiamma: un piano che guarda in avanti, disegnato dal rumore che sale. */
function creaFiamma(seme, larga, alta) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: { t: { value: 0 }, seme: { value: seme } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision mediump float;
      varying vec2 vUv;
      uniform float t, seme;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      float strati(vec2 p) { return n(p) * 0.55 + n(p * 2.1) * 0.3 + n(p * 4.3) * 0.15; }
      void main() {
        vec2 uv = vUv;
        float q = strati(vec2(uv.x * 3.0 + seme * 7.0, uv.y * 2.6 - t * 1.7 + seme));
        float largo = (1.0 - uv.y) * 0.42 + 0.05;
        float dx = abs(uv.x - 0.5 + (q - 0.5) * 0.5 * uv.y);
        float corpo = smoothstep(largo, largo * 0.25, dx);
        float cima = smoothstep(1.0, 0.1, uv.y + (q - 0.5) * 0.7);
        float a = corpo * cima * smoothstep(0.0, 0.08, uv.y);
        vec3 col = mix(vec3(1.0, 0.22, 0.02), vec3(1.0, 0.86, 0.4), a * a);
        gl_FragColor = vec4(col * a * 1.5, a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larga, alta).translate(0, alta / 2, 0), mat);
  m.renderOrder = 5;
  return m;
}

/**
 * Costruisce la stanza. Torna i pezzi che il gioco muove e una funzione
 * `aggiorna(t)` per il fuoco.
 */
export function creaScena(renderer) {
  const scena = new THREE.Scene();
  scena.background = new THREE.Color(0x120c08);

  // un po' di riflesso d'ambiente per l'acciaio e il marmo
  const pmrem = new THREE.PMREMGenerator(renderer);
  scena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scena.environmentIntensity = 0.18;
  pmrem.dispose();

  // ------------------------------------------------------------ materiali
  const mattoni = teleMattoni(512);
  const mattoniScuri = teleMattoni(256, { scuro: 0.55 });
  const M = {
    mattoni: new THREE.MeshStandardMaterial({
      map: trama(mattoni.colore, [2, 2]), bumpMap: tramaRilievo(mattoni.rilievo, [2, 2]), bumpScale: 2.5, roughness: 0.92,
    }),
    volta: new THREE.MeshStandardMaterial({
      map: trama(mattoniScuri.colore, [7, 2.5]), bumpMap: tramaRilievo(mattoniScuri.rilievo, [7, 2.5]), bumpScale: 2,
      roughness: 0.95, side: THREE.BackSide,
    }),
    intonaco: new THREE.MeshStandardMaterial({ map: trama(telaIntonaco(256), [1.2, 1.2]), roughness: 0.96 }),
    marmo: new THREE.MeshStandardMaterial({ map: trama(telaMarmo(512), [2, 1]), roughness: 0.46, metalness: 0.02 }),
    legno: new THREE.MeshStandardMaterial({ map: trama(telaLegno(256), [1, 1]), roughness: 0.7 }),
    legnoChiaro: new THREE.MeshStandardMaterial({ map: trama(telaLegno(256, 1), [1, 1]), roughness: 0.62 }),
    cotto: new THREE.MeshStandardMaterial({ map: trama(telaCotto(256), [3, 3]), roughness: 0.9 }),
    pietra: new THREE.MeshStandardMaterial({ color: 0x9a9288, roughness: 0.85 }),
    acciaio: new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.28, metalness: 0.9 }),
    ceramica: new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.25, side: THREE.DoubleSide }),
    ottone: new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.3, metalness: 0.85 }),
    cartone: new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.9 }),
    ferro: new THREE.MeshStandardMaterial({ color: 0x26221f, roughness: 0.7, metalness: 0.4 }),
  };

  // ------------------------------------------------------------ luci
  scena.add(new THREE.HemisphereLight(0xffe0bd, 0x241710, 0.3));
  const lampada = new THREE.PointLight(0xffdcb0, 1.5, 6, 1.6);
  lampada.position.set(0, 2.2, -0.3);
  scena.add(lampada);
  const luceFuoco = new THREE.PointLight(0xff7a2a, 3.2, 6, 1.8);
  luceFuoco.position.set(-0.3, FORNO.pianoY + 0.2, -1.52);
  scena.add(luceFuoco);

  // ------------------------------------------------------------ stanza
  const stanza = new THREE.Group();
  scena.add(stanza);
  const muro = (w, h, mat) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  const intonacoLargo = M.intonaco.clone();
  intonacoLargo.map = M.intonaco.map.clone();
  intonacoLargo.map.repeat.set(4, 3);
  // il muro di fondo gira attorno al forno: due fianchi e la fascia sopra
  const fondo = new THREE.Group();
  for (const [x, y, w, h] of [[-1.56, 1.6, 1.28, 3.2], [1.56, 1.6, 1.28, 3.2], [0, 2.55, 1.84, 1.3]]) {
    const pezzo = muro(w, h, intonacoLargo);
    pezzo.position.set(x, y, FACCIA_Z - 0.06);
    fondo.add(pezzo);
  }
  const dietro = muro(4.4, 3.2, intonacoLargo);
  dietro.position.set(0, 1.6, 1.7);
  dietro.rotation.y = Math.PI;
  const sinistra = muro(2.6, 3.2, intonacoLargo);
  sinistra.position.set(-2.2, 1.6, 0.42);
  sinistra.rotation.y = Math.PI / 2;
  const destra = muro(2.6, 3.2, intonacoLargo);
  destra.position.set(2.2, 1.6, 0.42);
  destra.rotation.y = -Math.PI / 2;
  const pavimento = muro(4.4, 2.6, M.cotto.clone());
  pavimento.material.map = M.cotto.map.clone();
  pavimento.material.map.repeat.set(8, 5);
  pavimento.material.color.setHex(0xb98a6a);
  pavimento.rotation.x = -Math.PI / 2;
  pavimento.position.set(0, 0, 0.42);
  const soffitto = muro(4.4, 2.6, new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9 }));
  soffitto.rotation.x = Math.PI / 2;
  soffitto.position.set(0, 3.2, 0.42);
  stanza.add(fondo, dietro, sinistra, destra, pavimento, soffitto);
  for (const x of [-1.4, 0, 1.4]) {
    const trave = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 2.6), M.legno);
    trave.position.set(x, 3.11, 0.42);
    stanza.add(trave);
  }

  // ------------------------------------------------------------ forno
  const forno = new THREE.Group();
  scena.add(forno);
  const y0 = FORNO.pianoY;
  const facciata = new THREE.Shape();
  const sotto = BANCO_Y - 1.08, sopra = 1.9, mezza = 0.92;
  facciata.moveTo(-mezza, sotto);
  facciata.lineTo(mezza, sotto);
  facciata.lineTo(mezza, sopra);
  facciata.lineTo(-mezza, sopra);
  facciata.lineTo(-mezza, sotto);
  const buco = new THREE.Path();
  sagomaBocca(buco, y0);
  facciata.holes.push(buco);
  const geoFacciata = new THREE.ExtrudeGeometry(facciata, { depth: SPESSORE, bevelEnabled: false, curveSegments: 28 });
  // le UV dell'estrusione sono già in metri: con la ripetizione 2×2 fa mezzo metro a piastrella
  const muroForno = new THREE.Mesh(geoFacciata, M.mattoni);
  muroForno.position.z = FACCIA_Z - SPESSORE;
  forno.add(muroForno);

  // i conci dell'arco, a ventaglio
  const concio = new THREE.BoxGeometry(0.05, 0.115, 0.05);
  const matConci = [0x9a5238, 0x8a4a34, 0xa65d40].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
  const N_CONCI = 15;
  for (let i = 0; i < N_CONCI; i++) {
    const ang = Math.PI * (i + 0.5) / N_CONCI;
    const ea = BOCCA.a + 0.06, eb = BOCCA.freccia + 0.06;
    const c = new THREE.Mesh(concio, matConci[i % 3]);
    c.position.set(Math.cos(ang) * ea, y0 + BOCCA.piedritto + Math.sin(ang) * eb, FACCIA_Z + 0.012);
    c.rotation.z = Math.atan2(Math.sin(ang) * ea, Math.cos(ang) * eb) - Math.PI / 2;
    forno.add(c);
  }
  for (const lato of [-1, 1]) {
    const piede = new THREE.Mesh(new THREE.BoxGeometry(0.115, BOCCA.piedritto + 0.02, 0.05), matConci[1]);
    piede.position.set(lato * (BOCCA.a + 0.06), y0 + BOCCA.piedritto / 2, FACCIA_Z + 0.012);
    forno.add(piede);
  }

  const fuliggine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.62),
    new THREE.MeshBasicMaterial({ map: trama(telaFuliggine(256)), transparent: true, depthWrite: false }),
  );
  fuliggine.position.set(0, y0 + BOCCA.piedritto + BOCCA.freccia + 0.2, FACCIA_Z + 0.004);
  fuliggine.renderOrder = 1;
  forno.add(fuliggine);

  const soglia = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 0.3), M.pietra);
  soglia.position.set(0, y0 - 0.025, FACCIA_Z - 0.03);
  forno.add(soglia);
  const rialzo = new THREE.Mesh(new THREE.BoxGeometry(0.72, y0 - 0.05 - BANCO_Y, 0.12), M.mattoni);
  rialzo.position.set(0, (y0 - 0.05 + BANCO_Y) / 2, FACCIA_Z + 0.06);
  forno.add(rialzo);

  const mensola = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.2), M.legno);
  mensola.position.set(0, sopra + 0.05, FACCIA_Z - 0.02);
  forno.add(mensola);

  const piano = new THREE.Mesh(new THREE.CircleGeometry(CUPOLA.r, 48), M.cotto);
  piano.rotation.x = -Math.PI / 2;
  piano.position.set(0, y0 + 0.001, CUPOLA.z);
  forno.add(piano);
  const volta = new THREE.Mesh(new THREE.SphereGeometry(CUPOLA.r, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2), M.volta);
  volta.scale.y = CUPOLA.schiaccia;
  volta.position.set(0, y0, CUPOLA.z);
  forno.add(volta);

  // il fuoco: tre ciocchi, la brace, le fiamme
  const fuoco = new THREE.Group();
  fuoco.position.set(-0.32, y0, -1.5);
  forno.add(fuoco);
  const matCiocco = new THREE.MeshStandardMaterial({ color: 0x1a110b, roughness: 1, emissive: 0xc02a06, emissiveIntensity: 0.12 });
  for (const [x, z, ry, rz] of [[0, 0, 0.5, 0.08], [0.05, -0.09, -0.4, -0.05], [-0.03, 0.05, 1.4, 0.3]]) {
    const ciocco = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.34, 9), matCiocco);
    ciocco.rotation.set(Math.PI / 2, ry, rz);
    ciocco.position.set(x, 0.04 + Math.abs(rz) * 0.15, z);
    fuoco.add(ciocco);
  }
  const brace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.52),
    new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0.75, toneMapped: false, map: trama(telaAlone(64)), blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  brace.rotation.x = -Math.PI / 2;
  brace.position.y = 0.004;
  fuoco.add(brace);
  const fiamme = [];
  for (const [x, z, larga, alta, ry] of [[0, 0, 0.34, 0.36, 0.25], [0.07, -0.07, 0.26, 0.3, -0.5], [-0.06, 0.05, 0.24, 0.27, 0.9], [0.02, 0.02, 0.3, 0.4, 1.7]]) {
    const f = creaFiamma(fiamme.length + 1, larga, alta);
    f.position.set(x, 0.03, z);
    f.rotation.y = ry;
    fuoco.add(f);
    fiamme.push(f);
  }

  // ------------------------------------------------------------ banco
  const banco = new THREE.Group();
  scena.add(banco);
  const lastra = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.04, 0.74), M.marmo);
  lastra.position.set(0, BANCO_Y - 0.02, -0.43);
  const mobile = new THREE.Mesh(new THREE.BoxGeometry(1.5, BANCO_Y - 0.04, 0.68), M.legno);
  mobile.position.set(0, (BANCO_Y - 0.04) / 2, -0.44);
  banco.add(lastra, mobile);
  const farina = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.66),
    new THREE.MeshBasicMaterial({ map: trama(telaFarina(512)), transparent: true, depthWrite: false }),
  );
  farina.rotation.x = -Math.PI / 2;
  farina.position.set(CENTRO.x, BANCO_Y + 0.0015, CENTRO.z);
  farina.renderOrder = 1;
  banco.add(farina);

  // ombre finte: una macchia morbida sul banco sotto ogni cosa
  const tramaOmbra = trama(telaOmbra(128));
  const matOmbra = new THREE.MeshBasicMaterial({ map: tramaOmbra, transparent: true, depthWrite: false, opacity: 0.5 });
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
    m.position.set(x, BANCO_Y + 0.002, z);
    banco.add(m);
    return m;
  };

  // la pentola del pomodoro, col mestolo dentro
  const pentola = new THREE.Group();
  pentola.position.set(POSTI.pentola[0], BANCO_Y, POSTI.pentola[1]);
  const fianco = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.086, 0.115, 36, 1, true), M.acciaio.clone());
  fianco.material.side = THREE.DoubleSide;
  fianco.position.y = 0.0575;
  const fondoPentola = new THREE.Mesh(new THREE.CircleGeometry(0.086, 30), M.acciaio);
  fondoPentola.rotation.x = -Math.PI / 2;
  fondoPentola.position.y = 0.002;
  const pelati = new THREE.Mesh(new THREE.CircleGeometry(0.088, 30), new THREE.MeshStandardMaterial({ color: 0x8a1a0e, roughness: 0.3 }));
  pelati.rotation.x = -Math.PI / 2;
  pelati.position.y = 0.085;
  pentola.add(fianco, fondoPentola, pelati);
  for (const lato of [-1, 1]) {
    const manico = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 12, Math.PI), M.acciaio);
    manico.rotation.set(Math.PI / 2, 0, (lato * Math.PI) / 2);
    manico.position.set(lato * 0.092, 0.095, 0);
    pentola.add(manico);
  }
  banco.add(pentola);
  ombraFissa(POSTI.pentola[0], POSTI.pentola[1], 0.14, 0.55);

  // il mestolo: l'origine è il fondo della coppa. In mano il manico sale verso chi
  // gioca, corto e basso come lo tiene il pizzaiolo: la mano resta vicino al disco,
  // dove la fotocamera la vede.
  const mestolo = new THREE.Group();
  const coppa = new THREE.Mesh(new THREE.SphereGeometry(0.034, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.acciaio.clone());
  coppa.material.side = THREE.DoubleSide;
  coppa.position.y = 0.034;
  const sugoNellaCoppa = new THREE.Mesh(new THREE.CircleGeometry(0.031, 18), pelati.material);
  sugoNellaCoppa.rotation.x = -Math.PI / 2;
  sugoNellaCoppa.position.y = 0.03;
  const versoMano = new THREE.Vector3(0, 0.6, 0.8);
  const asta = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.17, 8), M.acciaio);
  asta.position.set(0, 0.034, 0).addScaledVector(versoMano, 0.085);
  asta.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), versoMano);
  mestolo.add(coppa, sugoNellaCoppa, asta);
  mestolo.userData.presa = new THREE.Vector3(0, 0.034, 0).addScaledVector(versoMano, 0.165); // dove si pizzica
  mestolo.userData.riposoP = new THREE.Vector3(POSTI.pentola[0], BANCO_Y + 0.05, POSTI.pentola[1]);
  mestolo.userData.riposoQ = new THREE.Quaternion().setFromUnitVectors(versoMano, new THREE.Vector3(0.12, 0.9, 0.42).normalize());
  mestolo.position.copy(mestolo.userData.riposoP);
  mestolo.quaternion.copy(mestolo.userData.riposoQ);
  scena.add(mestolo);

  // le ciotole: si riempiono quando si sceglie la ricetta
  const profilo = [[0.0, 0.004], [0.04, 0.004], [0.062, 0.018], [0.074, 0.05], [0.077, 0.052], [0.066, 0.02], [0.04, 0.01], [0, 0.01]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const geoCiotola = new THREE.LatheGeometry(profilo, 30);
  const ciotole = POSTI.ciotole.map(([x, z]) => {
    const g = new THREE.Group();
    g.position.set(x, BANCO_Y, z);
    g.add(new THREE.Mesh(geoCiotola, M.ceramica));
    g.visible = false;
    g.userData.ombra = ombraFissa(x, z, 0.11, 0.5);
    g.userData.ombra.visible = false;
    g.userData.contenuto = new THREE.Group();
    g.add(g.userData.contenuto);
    banco.add(g);
    return g;
  });

  /** Riempie le ciotole per una ricetta: una per condimento. */
  function preparaCiotole(condimenti) {
    ciotole.forEach((g, i) => {
      const c = condimenti[i];
      g.visible = g.userData.ombra.visible = !!c;
      g.userData.contenuto.clear();
      g.userData.tipo = c ? c.tipo : null;
      if (!c) return;
      for (let k = 0; k < 9; k++) {
        const p = creaPezzo(c.tipo);
        const a = (k / 8) * Math.PI * 2, r = k === 8 ? 0 : 0.03 + (k % 2) * 0.012;
        p.position.set(Math.cos(a) * r, 0.012 + (k % 3) * 0.006, Math.sin(a) * r);
        g.userData.contenuto.add(p);
      }
    });
  }

  // la pala
  const pala = new THREE.Group();
  const piatto = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.007, PALA.piatto), M.legnoChiaro);
  const punta = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.007, 24, 1, false, Math.PI / 2, Math.PI), M.legnoChiaro);
  punta.position.z = -PALA.piatto / 2;
  punta.scale.z = 0.35;
  const manico = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, PALA.manico, 10), M.legnoChiaro);
  manico.rotation.x = Math.PI / 2;
  manico.position.z = PALA.piatto / 2 + PALA.manico / 2;
  pala.add(piatto, punta, manico);
  // a riposo sta in piedi contro il muro, piatto in alto
  const versoGiu = POSTI.palaPiede.clone().sub(POSTI.palaCima).normalize();
  pala.userData.riposoQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), versoGiu);
  pala.userData.riposoP = POSTI.palaPiede.clone().addScaledVector(versoGiu, -(PALA.piatto / 2 + PALA.manico));
  pala.userData.presa = POSTI.palaPiede.clone().addScaledVector(versoGiu, -0.22); // 22 cm sopra il piede
  pala.position.copy(pala.userData.riposoP);
  pala.quaternion.copy(pala.userData.riposoQ);
  scena.add(pala);

  // il campanello di fine pizza
  const campanello = new THREE.Group();
  campanello.position.set(POSTI.campanello[0], BANCO_Y, POSTI.campanello[1]);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.012, 24), M.ferro);
  base.position.y = 0.006;
  const calotta = new THREE.Mesh(new THREE.SphereGeometry(0.04, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.ottone);
  calotta.position.y = 0.012;
  const pulsante = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10), M.ferro);
  pulsante.position.y = 0.058;
  campanello.add(base, calotta, pulsante);
  campanello.visible = false;
  banco.add(campanello);

  // i cartoni d'asporto, col marchio vero
  const cartoni = new THREE.Group();
  cartoni.position.set(-0.59, BANCO_Y, -0.63);
  cartoni.rotation.y = 0.18;
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.042, 0.34), M.cartone);
    c.position.set((i % 2) * 0.008, 0.021 + i * 0.043, (i % 3) * 0.005);
    c.rotation.y = (i % 2 ? 1 : -1) * 0.03 * i;
    cartoni.add(c);
  }
  banco.add(cartoni);
  ombraFissa(-0.59, -0.63, 0.27, 0.5);

  // la lampada sopra il banco
  const paralume = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f2a25, roughness: 0.5, side: THREE.DoubleSide }));
  paralume.position.set(0, 2.32, -0.3);
  const bulbo = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d0, toneMapped: false }));
  bulbo.position.set(0, 2.27, -0.3);
  const filo = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.8, 5), M.ferro);
  filo.position.set(0, 2.8, -0.3);
  scena.add(paralume, bulbo, filo);

  // ------------------------------------------------------------ la lavagna
  const telaLavagna = document.createElement('canvas');
  telaLavagna.width = 1024;
  telaLavagna.height = 448;
  const tramaLavagna = trama(telaLavagna);
  const lavagna = new THREE.Group();
  lavagna.position.set(0, 1.705, FACCIA_Z + 0.012);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.39, 0.02), M.legno);
  const ardesia = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.35), new THREE.MeshStandardMaterial({ map: tramaLavagna, roughness: 0.95 }));
  ardesia.position.z = 0.0105;
  lavagna.add(cornice, ardesia);
  scena.add(lavagna);

  // ------------------------------------------------------------ il faro: «pizzica qui»
  const faro = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xffc24a, transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }),
  );
  faro.renderOrder = 9;
  faro.visible = false;
  scena.add(faro);

  // ------------------------------------------------------------ le cose vere alle pareti
  const caricatore = new THREE.TextureLoader();
  const quadro = (file, x, y, lato, alto) => {
    caricatore.load(file, (foto) => {
      foto.colorSpace = THREE.SRGBColorSpace;
      const prop = foto.image.width / foto.image.height;
      const g = new THREE.Group();
      const largo = alto * prop;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(largo + 0.05, alto + 0.05, 0.02), M.legno));
      const f = new THREE.Mesh(new THREE.PlaneGeometry(largo, alto), new THREE.MeshStandardMaterial({ map: foto, roughness: 0.6 }));
      f.position.z = 0.0105;
      g.add(f);
      if (lato === 0) g.position.set(x, y, FACCIA_Z - 0.048);
      else {
        g.position.set(lato * 2.188, y, x);
        g.rotation.y = -lato * Math.PI / 2;
      }
      scena.add(g);
    }, undefined, () => {});
  };
  quadro('/img/tarcisio_e_fiore_locanda.jpg', -1.42, 1.62, 0, 0.42);
  quadro('/img/50_anni_orezzo_tarcisio.jpg', 1.42, 1.62, 0, 0.42);
  quadro('/img/trattoria_alpina_historical_photo.png', -0.25, 1.6, -1, 0.5);
  caricatore.load('/img/la_penzana_logo.jpg', (logo) => {
    logo.colorSpace = THREE.SRGBColorSpace;
    const prop = logo.image.width / logo.image.height;
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.2 * Math.min(1.4, prop), 0.2 / Math.max(1, 1 / prop)), new THREE.MeshStandardMaterial({ map: logo, roughness: 0.9 }));
    l.rotation.x = -Math.PI / 2;
    l.position.set(0.008, 4 * 0.043 + 0.0015, 0.005);
    cartoni.add(l);
  }, undefined, () => {});

  /** Il fuoco che respira: fiamme e luce. */
  function aggiorna(t) {
    for (const f of fiamme) f.material.uniforms.t.value = t;
    const guizzo = 0.78 + 0.14 * Math.sin(t * 9.1) + 0.1 * Math.sin(t * 23.7 + 1.3) + 0.06 * Math.sin(t * 41.3);
    luceFuoco.intensity = 3.2 * guizzo;
    luceFuoco.position.x = -0.3 + 0.02 * Math.sin(t * 13.3);
    brace.material.opacity = 0.55 + 0.25 * guizzo;
    matCiocco.emissiveIntensity = 0.08 + 0.08 * guizzo;
    if (faro.visible) {
      const p = 0.5 + 0.5 * Math.sin(t * 5.2);
      faro.scale.setScalar(0.8 + 0.5 * p);
      faro.material.opacity = 0.45 + 0.45 * p;
    }
  }

  return {
    scena, materiali: M, aggiorna, luceFuoco, lampada,
    pentola, mestolo, ciotole, preparaCiotole, pala, campanello, faro,
    lavagna: { tela: telaLavagna, trama: tramaLavagna },
    ombra,
  };
}
