// Mani in pasta — la pizza che si vede: l'impasto che da pallina diventa disco, il
// pomodoro che ci cola sopra, i pezzi appoggiati, e la cottura.
// Le regole stanno in logica.js; qui si disegna soltanto.
//
// · La forma: una griglia a raggiera, fitta sull'orlo, alta quanto dice il volume
//   del panetto (allargando si assottiglia), col cornicione dove non è stato
//   schiacciato, le fossette dove le dita hanno appena premuto, e in forno il
//   cornicione che gonfia e fa le bolle — di più dal lato del fuoco.
// · Il pomodoro non è dipinto: è la griglia di spessori di logica.js passata al
//   materiale come una piccola fotografia. Il materiale ne fa il colore (un velo è
//   arancio sull'impasto, uno strato è rosso cupo), il lucido e il rilievo.
// · La cottura: quando la pizza entra nel forno si compone UNA volta la sua
//   versione cotta — il cornicione e il pomodoro di una pizza vera scansionata
//   (public/mani-in-pasta/pizza/), stirati sulla forma che ha fatto chi gioca, e le
//   mozzarelle fuse dove sono finite — e il materiale sfuma dalla cruda a quella,
//   punto per punto, secondo quanto ha cotto quel lato.

import * as THREE from 'three';
import {
  creaImpasto, creaSugo, terrenoSugo, raggioVerso, bordoVerso, bordoMedio, raggioMedio, progressoStesa, areaImpasto,
  versa, scorri, spalma, sugoIn, livelloCottura,
  R_GRIGLIA, N_GRIGLIA, LARGO_CORNICIONE, VOLUME_IMPASTO, SETTORI,
} from './logica.js';
import { teleImpasto, teleSugo, creaRumore } from './trame.js';
import { INGREDIENTI, cuociPezzo, buttaPezzo } from './ingredienti.js';

/** La griglia: anelli dentro, anelli sul cornicione (fitti verso l'orlo), spicchi. */
const DENTRO = 30;
const ORLO = 14;
const ANELLI = DENTRO + ORLO;
const SPICCHI = 112;
const FOSSE = 14; // quante impronte di dita restano insieme sull'impasto
const TAU = Math.PI * 2;
/** Quanto banco copre la tela, in metri. */
const METRI = 2 * R_GRIGLIA;
/** Quanti metri vale il rosso pieno, e il blu pieno, nella tela dei dati. */
const ALTO = 0.016;
const FINE = 0.0016;
const GIRI = 720;
/** Il bianco della fotografia del pomodoro: sei millimetri. */
const MM_PIENO = 6;
/** Da che parte sta il fuoco, vista dalla pizza appena infornata: a sinistra (−x). */
const VERSO_FUOCO = Math.PI;

const scalino = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const tela = (n, leggi = false) => {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return [c, c.getContext('2d', leggi ? { willReadFrequently: true } : undefined)];
};

/** Quello che tutte le pizze hanno in comune, per misura di tela: l'impasto crudo e il pomodoro. */
const comuni = {};
function comune(lato) {
  if (comuni[lato]) return comuni[lato];
  const base = teleImpasto(lato);
  const px = (c) => c.getContext('2d').getImageData(0, 0, lato, lato).data;
  const piastrella = (c, colore) => {
    const t = new THREE.CanvasTexture(c);
    if (colore) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const fissa = (c, colore) => {
    const t = new THREE.CanvasTexture(c);
    if (colore) t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false; // così il pixel (x, y) della tela è il punto (x, z) della pizza
    t.anisotropy = 4;
    return t;
  };
  const sugo = teleSugo(256);
  const vuota = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  vuota.needsUpdate = true;
  return (comuni[lato] = {
    pxColore: px(base.colore), pxDati: px(base.dati),
    colore: fissa(base.colore, true), dati: fissa(base.dati, false),
    pomodoro: piastrella(sugo.colore, true), pomodoroRilievo: piastrella(sugo.rilievo, false), vuota,
  });
}

/** La pizza vera scansionata: null = non chiesta, false = non c'è, oggetto = pronta. */
let scansione = null;

/** Va a prendere la pizza scansionata. Si chiama una volta, all'avvio: se non arriva, la cottura si disegna a mano. */
export async function preparaPizzaCotta(base) {
  if (scansione !== null) return;
  scansione = false;
  try {
    const risposta = await fetch(`${base}pizza/pizza.json`);
    if (!risposta.ok) return;
    const info = await risposta.json();
    const foto = (file) => new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error(file));
      i.src = `${base}pizza/${file}`;
    });
    const [colore, rilievo, arm] = await Promise.all(['cotta-colore.webp', 'cotta-rilievo.webp', 'cotta-arm.webp'].map(foto));
    const L = info.lato || colore.naturalWidth;
    const pixel = (img, w = L, h = L) => {
      const [, ctx] = tela(Math.max(w, h), true);
      ctx.canvas.width = w;
      ctx.canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const pxC = pixel(colore), pxR = pixel(rilievo), pxA = pixel(arm);
    // il piano del pomodoro: l'altezza media lontano dal cornicione
    let somma = 0, quanti = 0;
    const rg = (info.raggio || 0.47) * 0.6 * L;
    for (let y = 0; y < L; y += 4) for (let x = 0; x < L; x += 4) {
      if (Math.hypot(x - L / 2, y - L / 2) < rg) { somma += pxR[(y * L + x) * 4]; quanti++; }
    }
    const piano = somma / Math.max(1, quanti);
    // quanti millimetri vale il bianco del rilievo: la misura vera della scansione, un po' caricata
    // perché sotto la lampada le bolle del cornicione si leggano
    const guadagno = (((info.rilievoMmScansione || info.rilievoMm || 8) * 1.6) / 1000) / ALTO;
    // i dati della scansione, già nella lingua della tela dei dati
    const pxD = new Uint8ClampedArray(L * L * 4);
    for (let i = 0; i < L * L; i++) {
      pxD[i * 4] = 122 + (pxR[i * 4] - piano) * guadagno;
      pxD[i * 4 + 1] = pxA[i * 4 + 1];
      pxD[i * 4 + 2] = 128;
      pxD[i * 4 + 3] = 255;
    }
    const pronta = { L, raggio: info.raggio || 0.47, cornicione: info.cornicione || 0.8, pxC, pxD, mozzarelle: null };
    // le mozzarelle fuse: un atlante di macchie ritagliate dalla stessa pizza
    if (info.mozzarelle) {
      try {
        const [mC, mR, mA] = await Promise.all(['mozzarelle-colore.webp', 'mozzarelle-rilievo.webp', 'mozzarelle-arm.webp'].map(foto));
        const w = mC.naturalWidth, h = mC.naturalHeight;
        const c = pixel(mC, w, h), r = pixel(mR, w, h), a = pixel(mA, w, h);
        const [telaD, ctxD] = tela(Math.max(w, h));
        telaD.width = w;
        telaD.height = h;
        const img = ctxD.createImageData(w, h);
        for (let i = 0; i < w * h; i++) {
          img.data[i * 4] = 138 + (r[i * 4] - 128) * guadagno * 0.8; // la mozzarella fusa sta un filo sopra il pomodoro
          img.data[i * 4 + 1] = a[i * 4 + 1];
          img.data[i * 4 + 2] = 128;
          img.data[i * 4 + 3] = c[i * 4 + 3];
        }
        ctxD.putImageData(img, 0, 0);
        pronta.mozzarelle = { colore: mC, dati: telaD, ...info.mozzarelle };
      } catch { /* senza atlante le mozzarelle restano pezzi che si sciolgono */ }
    }
    scansione = pronta;
  } catch { scansione = false; }
}

export class Pizza {
  constructor({ lato = 1024 } = {}) {
    this.gruppo = new THREE.Group();
    const rumore = creaRumore(5 + Math.floor(Math.random() * 90));
    this.caso = rumore.caso;
    this._rumore = rumore;
    this.impasto = creaImpasto();
    this.sugo = creaSugo();
    this.pezzi = []; // { tipo, x, z, dy, mesh, giro, quale }
    /** Secondi di forno dei due lati: quello che all'inizio guarda il fuoco, e l'altro. */
    this.lati = [0, 0];
    this.lato = lato;
    this._gradino = -1;
    this._giro = this.caso() * TAU; // ogni pizza prende la scansione girata a modo suo
    this._cotta = null; // le tele della versione cotta, quando entra nel forno
    this._formaSporca = true;
    this._sugoSporco = false;
    this._sugoVivo = 0; // secondi per cui il pomodoro continua a colare
    this._terreno = false;
    /** Le fossette lasciate dalle dita: { x, z, r, fondo (metri), eta }. */
    this.fossette = [];

    const c = (this._comune = comune(lato));

    // ---- la griglia a raggiera
    const nv = 1 + ANELLI * SPICCHI;
    this.pos = new Float32Array(nv * 3);
    this.uv = new Float32Array(nv * 2);
    /** L'ombra che l'impasto si fa da sé: nella piega sotto il cornicione, nelle fossette, dove tocca il banco. */
    this.buio = new Float32Array(nv * 3).fill(1);
    /** Quanto dista ogni punto dall'orlo, in larghezze di cornicione: dice al pomodoro dove fermarsi. */
    this.orlo = new Float32Array(nv).fill(3);
    const indici = [];
    const v = (i, j) => 1 + (i - 1) * SPICCHI + (j % SPICCHI);
    for (let j = 0; j < SPICCHI; j++) indici.push(0, v(1, j + 1), v(1, j));
    for (let i = 1; i < ANELLI; i++)
      for (let j = 0; j < SPICCHI; j++) {
        const a = v(i, j), b = v(i, j + 1), c2 = v(i + 1, j), d = v(i + 1, j + 1);
        indici.push(a, b, c2, b, d, c2);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(this.buio, 3));
    geo.setAttribute('orlo', new THREE.BufferAttribute(this.orlo, 1));
    geo.setIndex(indici);

    // ---- un impasto steso a mano non è mai uguale tutt'intorno
    this._ondaBordo = new Float32Array(SPICCHI);
    this._ondaOrlo = new Float32Array(SPICCHI);
    for (let j = 0; j < SPICCHI; j++) {
      const a = (j / SPICCHI) * TAU;
      this._ondaBordo[j] = 1 + 0.5 * (rumore.strati(0.5 + Math.cos(a) * 0.32, 0.5 + Math.sin(a) * 0.32, 5, 2) - 0.5);
      this._ondaOrlo[j] = 1 + 0.3 * (rumore.strati(0.5 + Math.cos(a) * 0.4, 0.3 + Math.sin(a) * 0.4, 9, 2) - 0.5);
    }
    this._ondaDentro = new Float32Array(nv);
    for (let i = 1; i <= ANELLI; i++)
      for (let j = 0; j < SPICCHI; j++) {
        const a = (j / SPICCHI) * TAU, f = i / ANELLI;
        this._ondaDentro[v(i, j)] = 1 + 0.36 * (rumore.strati(0.5 + Math.cos(a) * f * 0.45, 0.5 + Math.sin(a) * f * 0.45, 7, 3) - 0.5);
      }
    this._ondaDentro[0] = 1;

    // ---- le bolle del cornicione: decise subito, si vedono solo cuocendo
    this.bolle = [];
    for (let k = 0; k < 13; k++) {
      const sulBordo = k < 10;
      this.bolle.push({
        ang: ((k + this.caso() * 0.8) / (sulBordo ? 10 : 3)) * TAU,
        dentro: sulBordo ? LARGO_CORNICIONE * (0.3 + this.caso() * 0.35) : 0.04 + this.caso() * 0.07, // quanto sta dentro l'orlo
        largo: sulBordo ? 0.007 + this.caso() * 0.008 : 0.006 + this.caso() * 0.005,
        alto: sulBordo ? 0.0035 + this.caso() * 0.0055 : 0.002 + this.caso() * 0.002,
        x: 0, z: 0,
      });
    }

    // ---- la fotografia del pomodoro: uno spessore per cella
    this._pxSugo = new Uint8Array(N_GRIGLIA * N_GRIGLIA);
    this.tramaSugo = new THREE.DataTexture(this._pxSugo, N_GRIGLIA, N_GRIGLIA, THREE.RedFormat, THREE.UnsignedByteType);
    this.tramaSugo.minFilter = this.tramaSugo.magFilter = THREE.LinearFilter;
    this.tramaSugo.needsUpdate = true;

    this.uni = {
      tSugo: { value: this.tramaSugo },
      tPomodoro: { value: c.pomodoro },
      tPomodoroRilievo: { value: c.pomodoroRilievo },
      tCotta: { value: c.vuota },
      tCottaDati: { value: c.vuota },
      uLivelli: { value: new THREE.Vector2(0, 0) },
      // le fossette, per il materiale: (x, z, raggio, fondo). La maglia le scava, la luce le disegna punto per punto
      uFosse: { value: Array.from({ length: FOSSE }, () => new THREE.Vector4(0, 0, 1, 0)) },
      uQuanteFosse: { value: 0 },
    };
    this.materiale = new THREE.MeshStandardMaterial({ map: c.colore, roughnessMap: c.dati, roughness: 1, metalness: 0, envMapIntensity: 0.9, vertexColors: true });
    this.materiale.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float orlo;\nvarying float vOrlo;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOrlo = orlo;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
        varying float vOrlo;
        uniform sampler2D tSugo;
        uniform vec4 uFosse[${FOSSE}];
        uniform int uQuanteFosse;
        float pzFossa(vec2 p) {
          float giu = 0.0;
          for (int i = 0; i < ${FOSSE}; i++) {
            if (i >= uQuanteFosse) break;
            vec2 d = p - uFosse[i].xy;
            float q = dot(d, d) / (uFosse[i].z * uFosse[i].z);
            if (q < 5.0) giu += uFosse[i].w * exp(-q * 1.4);
          }
          return giu;
        }
        uniform sampler2D tPomodoro;
        uniform sampler2D tPomodoroRilievo;
        uniform sampler2D tCotta;
        uniform sampler2D tCottaDati;
        uniform vec2 uLivelli;
        // lo spessore del pomodoro fra una cella e l'altra: una curva, non una scaletta
        float pzSpesso(vec2 uv) {
          vec2 p = uv * ${N_GRIGLIA.toFixed(1)} - 0.5;
          vec2 i = floor(p), f = p - i;
          vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
          vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
          vec2 w3 = f * f * f / 6.0;
          vec2 w2 = 1.0 - w0 - w1 - w3;
          vec2 g0 = w0 + w1, g1 = w2 + w3;
          vec2 h0 = (i - 0.5 + w1 / g0) / ${N_GRIGLIA.toFixed(1)}, h1 = (i + 1.5 + w3 / g1) / ${N_GRIGLIA.toFixed(1)};
          return (texture2D(tSugo, vec2(h0.x, h0.y)).r * g0.x + texture2D(tSugo, vec2(h1.x, h0.y)).r * g1.x) * g0.y
            + (texture2D(tSugo, vec2(h0.x, h1.y)).r * g0.x + texture2D(tSugo, vec2(h1.x, h1.y)).r * g1.x) * g1.y;
        }
        float pzCaso(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float pzRumore(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(pzCaso(i), pzCaso(i + vec2(1.0, 0.0)), f.x), mix(pzCaso(i + vec2(0.0, 1.0)), pzCaso(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        // ---- il pomodoro: dallo spessore al colore
        vec2 pzDal = (vMapUv - 0.5) * ${METRI.toFixed(4)};
        vec3 pzPom = texture2D(tPomodoro, vMapUv * 3.4).rgb * 0.76;
        float pzGrana = texture2D(tPomodoroRilievo, vMapUv * 3.4).r;
        // l'orlo della macchia non è una riga dritta: lo sposta la polpa
        float pzMm = pzSpesso(vMapUv + (vec2(pzRumore(pzDal * 70.0), pzRumore(pzDal * 70.0 + 31.7)) - 0.5) * 0.007) * ${MM_PIENO.toFixed(1)};
        // contro il cornicione il pomodoro si ferma con un orlo suo, non con la scaletta della griglia
        pzMm *= smoothstep(0.3, 0.8, vOrlo + (pzRumore(pzDal * 48.0) - 0.5) * 0.5 + (pzGrana - 0.5) * 0.2);
        float pzCopre = smoothstep(0.1, 0.4, pzMm + (pzGrana - 0.5) * 0.3);
        float pzDenso = smoothstep(0.18, 1.0, pzMm);
        // la passata copre anche da sottile: solo un velo lascia vedere l'impasto; dove fa pozza è più cupa
        vec3 pzPieno = pzPom * mix(vec3(1.0), vec3(0.78, 0.72, 0.72), smoothstep(1.8, 5.0, pzMm));
        vec3 pzRosso = mix(mix(diffuseColor.rgb, pzPom * vec3(1.2, 1.1, 1.0), 0.8), pzPieno, pzDenso);
        vec3 pzCrudo = mix(diffuseColor.rgb, pzRosso, pzCopre);
        // ---- la cottura: il lato verso il fuoco è più avanti dell'altro
        float pzVerso = clamp(0.5 - pzDal.y / 0.26, 0.0, 1.0);
        float pzLivello = mix(uLivelli.y, uLivelli.x, pzVerso);
        float pzCotta = smoothstep(0.06, 1.0, min(pzLivello, 1.0));
        vec4 pzDatiCotta = texture2D(tCottaDati, vMapUv);
        diffuseColor.rgb = mix(pzCrudo, texture2D(tCotta, vMapUv).rgb, pzCotta);
        // ---- troppo: il nero mangia prima le bolle e il cornicione, poi tutto
        float pzOltre = clamp(pzLivello - 1.0, 0.0, 1.0);
        float pzNero = 0.0;
        if (pzOltre > 0.0) {
          float n = pzRumore(pzDal * 300.0) * 0.5 + pzRumore(pzDal * 95.0) * 0.5;
          pzNero = smoothstep(1.02 - pzOltre * 1.25, 1.3 - pzOltre * 1.25, n * 0.62 + (pzDatiCotta.r - 0.48) * 1.5 + 0.33);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.016, 0.012), pzNero);
          diffuseColor.rgb *= 1.0 - 0.8 * pzOltre * pzOltre;
        }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor, mix(0.4, 0.17, pzDenso) + (pzGrana - 0.5) * 0.16, pzCopre), pzDatiCotta.g, pzCotta);
        roughnessFactor = mix(roughnessFactor, 0.94, max(pzNero, pzOltre * 0.6));
        // dove il dito ha premuto resta una conca: dentro è un po' più buio
        float pzGiu = pzFossa(pzDal);
        diffuseColor.rgb *= 1.0 - min(0.2, pzGiu * 45.0);
        // la crosta cotta ha pori e farina bruciata più fini di quanto la sua fotografia tenga da vicino
        diffuseColor.rgb *= 1.0 + pzCotta * (1.0 - smoothstep(0.9, 1.7, vOrlo)) * (texture2D(roughnessMap, vMapUv * 7.0).b - 0.5) * 0.32;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // il rilievo, in metri: la grana dell'impasto, il pelo del pomodoro, le bolle della cotta
          // (le altezze si contano dal loro mezzo: se il pomodoro spegnesse un rilievo che parte da zero,
          // sul suo orlo ci sarebbe uno scalino di millimetri, e la luce ci disegnerebbe una riga nera)
          float cruda = ((texelRoughness.r - 0.46) * ${ALTO.toFixed(5)} + (texelRoughness.b - 0.5) * ${FINE.toFixed(5)}) * (1.0 - 0.8 * pzCopre)
            + pzCopre * (pzGrana - 0.5) * 0.0009 + smoothstep(0.0, 3.0, pzMm) * 0.0012;
          // il cornicione cotto, visto da vicino: la crosta ha una grana più fine della sua fotografia
          float pzCrosta = pzCotta * (1.0 - smoothstep(0.9, 1.7, vOrlo));
          vec3 pzFine = texture2D(roughnessMap, vMapUv * 7.0).rgb;
          float alto = mix(cruda, (pzDatiCotta.r - 0.46) * ${ALTO.toFixed(5)}, pzCotta) + pzCrosta * (pzFine.b - 0.5) * 0.0011 - pzGiu;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          vec3 pend = sign(det) * (dFdx(alto) * r1 + dFdy(alto) * r2);
          normal = normalize(abs(det) * normal - pend);
        }`);
    };
    this.disco = new THREE.Mesh(geo, this.materiale);
    this.disco.frustumCulled = false;
    this.disco.castShadow = this.disco.receiveShadow = true;
    this.gruppo.add(this.disco);

    this.aggiornaForma();
  }

  // ---------------------------------------------------------------- la forma

  /** Le misure che valgono per tutto l'impasto adesso: si ricalcolano quando cambia. */
  _misure() {
    const imp = this.impasto;
    const p = progressoStesa(imp);
    const area = areaImpasto(imp);
    const disco = scalino(0.08, 0.72, p); // 0 = pallina, 1 = disco col cornicione
    const bordo = 0.0045 + 0.0075 * p; // il cornicione crudo sopra il piano: l'aria spinta verso l'orlo
    const giro = TAU * (raggioMedio(imp) - LARGO_CORNICIONE / 2);
    const volumeBordo = disco * bordoMedio(imp) * giro * LARGO_CORNICIONE * bordo * 0.6;
    this._m = {
      disco, bordo,
      cupola: (1.5 * VOLUME_IMPASTO) / area, // mezza sfera schiacciata: il colmo è una volta e mezza lo spessore medio
      centro: Math.max(0.002, (VOLUME_IMPASTO - volumeBordo) / area),
      l0: Math.min(1, livelloCottura(this.lati[0])), l1: Math.min(1, livelloCottura(this.lati[1])),
    };
    for (const b of this.bolle) {
      const r = raggioVerso(imp, b.ang) - b.dentro;
      b.x = Math.cos(b.ang) * r;
      b.z = Math.sin(b.ang) * r;
    }
    return this._m;
  }

  /** Quanto ha cotto (0..1) il punto che sta in quella direzione. */
  _cottoVerso(x, z) {
    const m = this._m;
    const verso = Math.min(1, Math.max(0, 0.5 - z / 0.26)); // il fuoco è in fondo: cuoce prima la metà dietro
    return m.l1 + (m.l0 - m.l1) * verso;
  }

  /**
   * L'altezza dell'impasto in un punto: `d` dal centro, lungo un raggio lungo `r`.
   * `onda`, `ondaBordo`: le irregolarità di quel punto. Senza pomodoro e senza fossette.
   */
  _alto(d, r, ang, x, z, onda = 1, ondaBordo = 1) {
    const m = this._m;
    const e = Math.max(0, r - d); // quanto manca all'orlo
    const f = Math.min(1, d / r);
    const cupola = m.cupola * Math.sqrt(Math.max(0, 1 - f * f));
    // il disco: sottile, con l'orlo tondo…
    const spesso = m.centro * onda;
    const tondo = e < spesso ? Math.sqrt(Math.max(0, 1 - (1 - e / spesso) ** 2)) : 1;
    let disco = spesso * tondo;
    // …e il cornicione, se lì non è stato schiacciato: sale ripido da fuori, scende dolce verso dentro
    const cotto = this._cottoVerso(x, z);
    const gonfio = scalino(0.12, 1, cotto);
    const t = e / LARGO_CORNICIONE;
    if (t < 1) {
      const quanto = bordoVerso(this.impasto, ang);
      disco += (m.bordo * ondaBordo * quanto + gonfio * (0.004 + 0.0075 * quanto) * ondaBordo) * Math.sin(Math.PI * t ** 0.68) ** 0.9;
    }
    let h = cupola + (disco - cupola) * m.disco;
    if (gonfio > 0) {
      // in forno tutto si alza un filo, e le bolle saltano fuori
      h += gonfio * 0.0012 * tondo;
      for (const b of this.bolle) {
        const q = ((x - b.x) ** 2 + (z - b.z) ** 2) / (b.largo * b.largo);
        if (q < 6) h += gonfio * b.alto * Math.exp(-q * 1.2);
      }
    }
    return h;
  }

  /** Quanto scavano le fossette in (x, z), in metri. */
  _fossa(x, z) {
    let giu = 0;
    for (const f of this.fossette) {
      const q = ((x - f.x) ** 2 + (z - f.z) ** 2) / (f.r * f.r);
      if (q < 5) giu += f.fondo * Math.exp(-q * 1.4);
    }
    return giu;
  }

  /**
   * Altezza della pizza in un punto (x, z) rispetto al suo centro: l'impasto, e sopra il
   * pomodoro (`sugo`: quanta parte del suo spessore contare, 1 tutto, 0 niente).
   */
  altezzaIn(x, z, sugo = 1) {
    if (!this._m) this._misure();
    const ang = Math.atan2(z, x);
    const r = raggioVerso(this.impasto, ang);
    const d = Math.hypot(x, z);
    if (d >= r) return 0;
    let h = this._alto(d, r, ang, x, z);
    if (sugo && this._terreno) h += (sugoIn(this.sugo, x, z) / 1000) * sugo * (1 - 0.7 * this._cottoVerso(x, z));
    // il dito scende nella conca che ha fatto: la maglia è scesa uguale
    if (this.fossette.length) h -= Math.min(h * 0.6, this._fossa(x, z));
    return h;
  }

  /** L'impasto è cambiato (lo dice chi lo stende): la forma si rifà al prossimo fotogramma. */
  sporca() {
    this._formaSporca = true;
  }

  /** Dove finisce l'impasto in quella direzione (rispetto al centro). */
  raggioVerso(ang) {
    return raggioVerso(this.impasto, ang);
  }

  /** Le dita hanno premuto qui: resta una fossetta, che l'impasto riassorbe piano. */
  premi(x, z, forza = 1) {
    if (!this._m) this._misure();
    const fondo = Math.min(0.0045, this.altezzaIn(x, z, 0) * 0.42) * Math.min(1, forza);
    if (fondo < 0.0003) return;
    for (const f of this.fossette) {
      if ((f.x - x) ** 2 + (f.z - z) ** 2 < 0.012 * 0.012) {
        f.x = x; f.z = z; f.fondo = Math.max(f.fondo, fondo); f.eta = 0;
        this._formaSporca = true;
        return;
      }
    }
    if (this.fossette.length >= FOSSE) this.fossette.shift();
    this.fossette.push({ x, z, r: 0.013 + this.caso() * 0.005, fondo, eta: 0 });
    this._formaSporca = true;
  }

  aggiornaForma() {
    const { pos, uv, buio, orlo } = this;
    const imp = this.impasto;
    const m = this._misure();
    const archi = this._archi || (this._archi = new Float32Array(ORLO + 1));
    for (let j = 0; j < SPICCHI; j++) {
      const ang = (j / SPICCHI) * TAU;
      const r = raggioVerso(imp, ang) * (1 + (this._ondaOrlo[j] - 1) * 0.05 * m.disco);
      const c = Math.cos(ang), s = Math.sin(ang);
      const largo = Math.min(LARGO_CORNICIONE, r * 0.5);
      let dPrima = 0, hPrima = 0;
      for (let i = 1; i <= ANELLI; i++) {
        // dentro gli anelli sono larghi; sul cornicione si infittiscono verso l'orlo, dove la curva è stretta
        const d = i <= DENTRO ? (r - largo) * (i / DENTRO) ** 0.92 : r - largo * (1 - (i - DENTRO) / ORLO) ** 2.1;
        const k = 1 + (i - 1) * SPICCHI + j;
        const x = c * d, z = s * d;
        const h = i === ANELLI ? 0 : this._alto(d, r, ang, x, z, this._ondaDentro[k], this._ondaBordo[j]);
        // l'ombra propria: la piega dove il cornicione scende sul disco, e l'orlo che tocca il banco
        const t = (r - d) / largo;
        buio[k * 3] = buio[k * 3 + 1] = buio[k * 3 + 2] = 1 - 0.13 * m.disco * Math.exp(-((t - 1.15) ** 2) / 0.09) - (i === ANELLI ? 0.4 : i === ANELLI - 1 ? 0.16 : 0);
        orlo[k] = Math.min(3, t);
        pos[k * 3] = x;
        pos[k * 3 + 1] = h;
        pos[k * 3 + 2] = z;
        if (i <= DENTRO) {
          uv[k * 2] = 0.5 + x / METRI;
          uv[k * 2 + 1] = 0.5 + z / METRI;
        } else {
          // quanta strada ha fatto la superficie dal piede del cornicione, salendo e scendendo
          archi[i - DENTRO] = archi[i - DENTRO - 1] + Math.hypot(d - dPrima, h - hPrima);
        }
        if (i === DENTRO) archi[0] = 0;
        dPrima = d;
        hPrima = h;
      }
      // sul cornicione la trama segue la superficie, non la pianta: sul fianco, visto da sopra, non c'è
      // spazio, e una trama stesa dall'alto lì viene tirata in strisce
      const tutta = archi[ORLO] || 1;
      for (let i = DENTRO + 1; i <= ANELLI; i++) {
        const k = 1 + (i - 1) * SPICCHI + j;
        const ro = r - largo + (largo * archi[i - DENTRO]) / tutta;
        uv[k * 2] = 0.5 + (c * ro) / METRI;
        uv[k * 2 + 1] = 0.5 + (s * ro) / METRI;
      }
    }
    pos[0] = 0; pos[1] = this._alto(0, 1, 0, 0, 0); pos[2] = 0;
    uv[0] = 0.5; uv[1] = 0.5;
    const g = this.disco.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.orlo.needsUpdate = true;
    // Le normali si prendono dall'impasto nudo. Il pomodoro e le fossette cambiano la maglia dopo
    // (i pezzi e le dita ci si appoggiano), ma la loro luce la fa il materiale, punto per punto:
    // sono più fini della maglia, e disegnati coi triangoli fanno la scaletta.
    g.computeVertexNormals();
    const vive = this.uni.uFosse.value;
    this.uni.uQuanteFosse.value = this.fossette.length;
    this.fossette.forEach((f, i) => vive[i].set(f.x, f.z, f.r, f.fondo));
    const conSugo = this._terreno, fosse = this.fossette.length > 0;
    if (conSugo || fosse) {
      const ultimo = 1 + (ANELLI - 1) * SPICCHI; // l'orlo resta sul banco
      for (let k = 0; k < ultimo; k++) {
        const x = pos[k * 3], z = pos[k * 3 + 2];
        if (conSugo) {
          // contro il cornicione il pelo del pomodoro scende piano, come nel materiale
          const t = Math.min(1, Math.max(0, (orlo[k] - 0.3) / 0.5));
          pos[k * 3 + 1] += (sugoIn(this.sugo, x, z) / 1000) * (1 - 0.7 * this._cottoVerso(x, z)) * t * t * (3 - 2 * t);
        }
        if (fosse) {
          const giu = this._fossa(x, z);
          if (giu > 0) pos[k * 3 + 1] -= Math.min(pos[k * 3 + 1] * 0.6, giu);
        }
      }
    }
    this._formaSporca = false;
  }

  // ---------------------------------------------------------------- il pomodoro

  /** Prima mestolata: da qui l'impasto è il terreno su cui il pomodoro scorre. */
  iniziaSugo() {
    if (this._terreno) return;
    terrenoSugo(this.sugo, this.impasto);
    this._terreno = true;
  }

  /** Versa `ml` millilitri in (x, z). */
  versaSugo(x, z, ml) {
    this.iniziaSugo();
    versa(this.sugo, x, z, ml);
    this._sugoVivo = 6;
    this._sugoSporco = true;
  }

  /** Il fondo del mestolo passa in (x, z) andando verso (dx, dz). Torna i millilitri che ha spostato. */
  spalmaSugo(x, z, dx, dz) {
    if (!this._terreno) return 0;
    const mosso = spalma(this.sugo, x, z, dx, dz);
    if (mosso > 0) {
      this._sugoVivo = Math.max(this._sugoVivo, 3);
      this._sugoSporco = true;
    }
    return mosso;
  }

  _fotografaSugo() {
    const mm = this.sugo.mm, px = this._pxSugo;
    for (let a = 0; a < px.length; a++) px[a] = Math.min(255, (mm[a] / MM_PIENO) * 255);
    this.tramaSugo.needsUpdate = true;
    this._sugoSporco = false;
  }

  // ---------------------------------------------------------------- ogni fotogramma

  /** Il pomodoro cola, le fossette si chiudono; la forma si rifà solo se qualcosa è cambiato. */
  aggiorna(dt) {
    if (this._sugoVivo > 0) {
      this._sugoVivo -= dt;
      if (scorri(this.sugo, dt) > 0.004) this._sugoSporco = true;
      else if (this._sugoVivo < 5) this._sugoVivo = 0; // fermo: non serve guardarlo ancora
    }
    if (this._sugoSporco) {
      this._fotografaSugo();
      this._formaSporca = true;
    }
    if (this.fossette.length) {
      for (const f of this.fossette) {
        f.eta += dt;
        f.fondo *= Math.exp(-dt / 2.4); // l'impasto è elastico: torna su in un paio di secondi
      }
      this.fossette = this.fossette.filter((f) => f.fondo > 0.00025);
      this._formaSporca = true;
    }
    if (this._formaSporca) this.aggiornaForma();
  }

  // ---------------------------------------------------------------- i pezzi

  /** Un pezzo che si è fermato sulla pizza diventa suo: la segue sulla pala e nel forno. (x, y, z) rispetto al centro. */
  prendi(mesh, tipo, x, z, y) {
    this.gruppo.add(mesh);
    mesh.position.set(x, y, z);
    this.pezzi.push({ tipo, x, z, dy: y - this.altezzaIn(x, z), mesh, giro: this.caso() * TAU, quale: Math.floor(this.caso() * 64) });
  }

  // ---------------------------------------------------------------- la cottura

  /** Porta la cottura a questi secondi di forno, lato per lato, e aggiorna quello che si vede. */
  cuoci(lati) {
    if (!this._cotta) this._componiCotta();
    this.lati[0] = lati[0];
    this.lati[1] = lati[1];
    const l0 = livelloCottura(lati[0]), l1 = livelloCottura(lati[1]);
    this.uni.uLivelli.value.set(l0, l1);
    const gradino = Math.round(l0 * 48) * 100 + Math.round(l1 * 48);
    if (gradino === this._gradino) return;
    this._gradino = gradino;
    this.aggiornaForma();
    const fuse = !!this._cotta.fuse;
    for (const p of this.pezzi) {
      const verso = Math.min(1, Math.max(0, 0.5 - p.z / 0.26));
      const livello = l1 + (l0 - l1) * verso;
      cuociPezzo(p.mesh, livello);
      p.mesh.position.y = this.altezzaIn(p.x, p.z) + p.dy;
      if (fuse && INGREDIENTI[p.tipo]?.fonde) {
        // la pizza disegna da sé il formaggio sciolto: il pezzo ci sparisce dentro
        const resta = 1 - Math.min(1, Math.max(0, (livello - 0.3) / 0.45));
        p.mesh.visible = resta > 0.02;
        p.mesh.material.transparent = true;
        p.mesh.material.opacity = resta;
        p.mesh.castShadow = resta > 0.5;
      }
    }
  }

  /** La cottura media, 0 cruda → 1 giusta → 2 carbone. */
  get livello() {
    return (livelloCottura(this.lati[0]) + livelloCottura(this.lati[1])) / 2;
  }

  /**
   * La versione cotta, composta una volta sola quando la pizza entra nel forno:
   * per ogni pixel della tela si cerca lo stesso punto (stesso angolo, stessa
   * frazione del raggio) sulla pizza scansionata.
   */
  _componiCotta() {
    const n = this.lato, s = scansione || null;
    const { pxColore, pxDati } = this._comune;
    const [telaC, ctxC] = tela(n);
    const [telaD, ctxD] = tela(n, true);
    const imgC = ctxC.createImageData(n, n), imgD = ctxD.createImageData(n, n);
    const raggi = new Float32Array(GIRI);
    for (let i = 0; i < GIRI; i++) raggi[i] = raggioVerso(this.impasto, (i / GIRI) * TAU);
    const cg = Math.cos(this._giro), sg = Math.sin(this._giro);
    const haSugo = this._terreno;
    const ru = this._rumore;
    for (let y = 0, k = 0; y < n; y++) {
      const mz = ((y + 0.5) / n - 0.5) * METRI;
      for (let x = 0; x < n; x++, k += 4) {
        const mx = ((x + 0.5) / n - 0.5) * METRI;
        const r = Math.hypot(mx, mz);
        let ang = Math.atan2(mz, mx);
        if (ang < 0) ang += TAU;
        const f = r / raggi[Math.min(GIRI - 1, Math.floor((ang / TAU) * GIRI))];
        // l'impasto nudo che cuoce: crema e oro a chiazze, e le bollicine che bruniscono per prime
        let R = pxColore[k] * 0.97, G = pxColore[k + 1] * 0.83, B = pxColore[k + 2] * 0.6;
        let dR = pxDati[k], dG = pxDati[k + 1], dB = pxDati[k + 2];
        const mm = haSugo && f < 1.3 ? sugoIn(this.sugo, mx, mz) : 0;
        if (f < 1.02 && mm < 0.45) {
          const u = x / n, v = y / n;
          const chiazza = ru.strati(u, v, 8, 3);
          const bolla = scalino(0.57, 0.78, ru.strati(u + 0.37, v + 0.11, 23, 3));
          R *= 0.9 + 0.16 * chiazza; G *= 0.82 + 0.3 * chiazza; B *= 0.7 + 0.5 * chiazza;
          R += (168 - R) * bolla * 0.6; G += (104 - G) * bolla * 0.6; B += (46 - B) * bolla * 0.6;
          dR = Math.min(255, dR + bolla * 26); // la bolla è una gobba
          dG = Math.max(0, dG - 40 + 30 * chiazza); // l'olio lo lascia appena lucido
        }
        if (s && f < 1.04 && r > 1e-6) {
          const ff = Math.min(1, f) * s.raggio / r;
          const ux = (mx * cg - mz * sg) * ff, uz = (mx * sg + mz * cg) * ff;
          // fra un punto e l'altro della fotografia si mescola: al punto più vicino, da vicino, si vedono i quadretti
          const qx = Math.min(s.L - 1.001, Math.max(0, (0.5 + ux) * s.L - 0.5)), qz = Math.min(s.L - 1.001, Math.max(0, (0.5 + uz) * s.L - 0.5));
          const ix = Math.floor(qx), iz = Math.floor(qz), fx = qx - ix, fz = qz - iz;
          const i = (iz * s.L + ix) * 4, i1 = i + 4, i2 = i + s.L * 4, i3 = i2 + 4;
          const w0 = (1 - fx) * (1 - fz), w1 = fx * (1 - fz), w2 = (1 - fx) * fz, w3 = fx * fz;
          const leggi = (px, c) => px[i + c] * w0 + px[i1 + c] * w1 + px[i2 + c] * w2 + px[i3 + c] * w3;
          // dove c'è il pomodoro di chi gioca, o dove comincia il cornicione, vale la pizza vera
          // (sulla bianca la pizza vera entra solo dal cornicione: più dentro porterebbe il suo pomodoro)
          const peso = Math.max(Math.min(1, mm / 0.45), haSugo ? scalino(s.cornicione - 0.09, s.cornicione - 0.01, f) : scalino(s.cornicione - 0.005, s.cornicione + 0.04, f));
          R += (leggi(s.pxC, 0) - R) * peso; G += (leggi(s.pxC, 1) - G) * peso; B += (leggi(s.pxC, 2) - B) * peso;
          dR += (leggi(s.pxD, 0) - dR) * peso; dG += (leggi(s.pxD, 1) - dG) * peso; dB += (128 - dB) * peso * 0.6;
        } else if (mm > 0.05) {
          // senza la pizza vera, o caduto sul banco: il pomodoro di chi gioca, più scuro e asciutto
          const peso = Math.min(1, mm / 0.45);
          R += (112 - R) * peso; G += (22 - G) * peso; B += (10 - B) * peso;
          dG += (120 - dG) * peso;
        }
        imgC.data[k] = R; imgC.data[k + 1] = G; imgC.data[k + 2] = B; imgC.data[k + 3] = 255;
        imgD.data[k] = dR; imgD.data[k + 1] = dG; imgD.data[k + 2] = dB; imgD.data[k + 3] = 255;
      }
    }
    ctxC.putImageData(imgC, 0, 0);
    ctxD.putImageData(imgD, 0, 0);
    const px = (m) => (0.5 + m / METRI) * n;
    // la leopardatura: le bolle del cornicione si bruciacchiano in cima
    for (const b of this.bolle) {
      const rr = (b.largo / METRI) * n * 0.9;
      const g = ctxC.createRadialGradient(px(b.x), px(b.z), 0, px(b.x), px(b.z), rr);
      const forza = Math.min(0.85, b.alto / 0.0075);
      g.addColorStop(0, `rgba(36,20,10,${forza})`);
      g.addColorStop(0.55, `rgba(92,50,20,${forza * 0.55})`);
      g.addColorStop(1, 'rgba(150,90,40,0)');
      ctxC.fillStyle = g;
      ctxC.beginPath();
      ctxC.arc(px(b.x), px(b.z), rr, 0, TAU);
      ctxC.fill();
    }
    // i formaggi fusi, dove sono finiti
    const m = s && s.mozzarelle;
    if (m) {
      for (const p of this.pezzi) {
        if (!INGREDIENTI[p.tipo]?.fonde) continue;
        const cella = m.pezzi[p.quale % m.pezzi.length];
        const sx = (cella.i % m.colonne) * m.cella, sy = Math.floor(cella.i / m.colonne) * m.cella;
        // sciogliendosi si allarga: una volta e tre quarti il pezzo crudo. Il fiocco occupa
        // solo una parte della sua cella: `riempimento` dice quanta.
        const crudo = (p.mesh.userData.fisica?.raggio || 0.021) * 2;
        const lato = ((crudo * (this._terreno ? 1.75 : 2.3)) / (cella.riempimento || 0.8) / METRI) * n;
        for (const [ctx, img] of [[ctxC, m.colore], [ctxD, m.dati]]) {
          ctx.save();
          ctx.translate(px(p.x), px(p.z));
          ctx.rotate(p.giro);
          if (ctx === ctxC) {
            // l'alone del latte che cola nel pomodoro: senza, il fiocco sembra incollato sopra
            ctx.shadowColor = 'rgba(250,214,150,0.7)';
            ctx.shadowBlur = lato * 0.11;
          }
          ctx.drawImage(img, sx, sy, m.cella, m.cella, -lato / 2, -lato / 2, lato, lato);
          ctx.restore();
        }
      }
    }
    const trama = (c, colore) => {
      const t = new THREE.CanvasTexture(c);
      if (colore) t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.anisotropy = 4;
      return t;
    };
    this._cotta = { colore: trama(telaC, true), dati: trama(telaD, false), fuse: !!m };
    this.uni.tCotta.value = this._cotta.colore;
    this.uni.tCottaDati.value = this._cotta.dati;
  }

  butta() {
    for (const p of this.pezzi) buttaPezzo(p.mesh);
    this.disco.geometry.dispose();
    this.materiale.dispose();
    this.tramaSugo.dispose();
    if (this._cotta) {
      this._cotta.colore.dispose();
      this._cotta.dati.dispose();
    }
  }
}

export { SETTORI };
