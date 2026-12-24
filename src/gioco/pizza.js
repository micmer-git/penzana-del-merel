// Mani in pasta — la pizza che si vede: un disco che si deforma con l'impasto, il
// pomodoro che ci finisce sopra, i pezzi appoggiati, e la cottura.
// Le regole stanno in logica.js; qui si disegna soltanto.
//
// Due tele, grandi quanto il quadrato di banco attorno alla pizza:
//  · il colore;
//  · i «dati»: rosso = rilievo grosso, verde = ruvido, blu = rilievo fine. Il
//    materiale ne ricava la pendenza in metri veri (quattro prese attorno al pixel),
//    così il pomodoro è bagnato e in rilievo sull'impasto opaco, da ogni distanza.
// La cottura non è una tinta: quando la pizza entra nel forno si compone UNA volta
// la sua versione cotta — il cornicione e il pomodoro di una pizza vera scansionata
// (public/mani-in-pasta/pizza/), stirati sulla forma che ha fatto chi gioca, e le
// mozzarelle fuse dove le ha messe — e cuocendo si sfuma dalla cruda a quella.

import * as THREE from 'three';
import {
  creaImpasto, creaSugo, raggioVerso, raggioMedio, progressoStesa, versa, livelloCottura,
  R_INIZIO, R_GRIGLIA, SETTORI,
} from './logica.js';
import { teleImpasto, timbriSugo, creaRumore } from './trame.js';
import { creaPezzo, cuociPezzo, buttaPezzo } from './pezzi.js';

const ANELLI = 22;
const SPICCHI = 72;
const TAU = Math.PI * 2;
/** Quanto banco copre la tela, in metri. */
const METRI = 2 * R_GRIGLIA;
/** Quanti metri vale il rosso pieno, e il blu pieno, nella tela dei dati. */
const ALTO = 0.016;
const FINE = 0.0016;
const GIRI = 720;

const scalino = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const tela = (n, leggi = false) => {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return [c, c.getContext('2d', leggi ? { willReadFrequently: true } : undefined)];
};

/** Quello che tutte le pizze hanno in comune, per misura di tela. */
const comuni = {};
function comune(lato) {
  if (comuni[lato]) return comuni[lato];
  const base = teleImpasto(lato);
  const px = (c) => c.getContext('2d').getImageData(0, 0, lato, lato).data;
  return (comuni[lato] = { base, pxColore: px(base.colore), pxDati: px(base.dati), timbri: timbriSugo(lato >= 1024 ? 160 : 96) });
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
    this.caso = creaRumore(5).caso;
    this.impasto = creaImpasto();
    this.sugo = creaSugo();
    this.pezzi = []; // { tipo, x, z, mesh }
    this.cottura = 0; // secondi di forno
    this.lato = lato;
    this._sporca = true;
    this._gradino = -1;
    this._giro = this.caso() * TAU; // ogni pizza prende la scansione girata a modo suo
    this._cotta = null; // le tele della versione cotta, quando entra nel forno
    this.macchie = null;

    const c = comune(lato);
    [this.telaSugo, this.ctxSugo] = tela(lato, true);
    [this.telaSugoDati, this.ctxSugoDati] = tela(lato);
    [this.tela, this.ctx] = tela(lato);
    [this.telaDati, this.ctxDati] = tela(lato);
    this.trama = new THREE.CanvasTexture(this.tela);
    this.trama.colorSpace = THREE.SRGBColorSpace;
    this.tramaDati = new THREE.CanvasTexture(this.telaDati);
    for (const t of [this.trama, this.tramaDati]) {
      t.flipY = false; // così il pixel (x, y) della tela è il punto (x, z) della pizza
      t.anisotropy = 4;
    }
    this._comune = c;

    const nv = 1 + ANELLI * SPICCHI + SPICCHI;
    this.pos = new Float32Array(nv * 3);
    this.uv = new Float32Array(nv * 2);
    const indici = [];
    const v = (i, j) => 1 + (i - 1) * SPICCHI + (j % SPICCHI);
    for (let j = 0; j < SPICCHI; j++) indici.push(0, v(1, j + 1), v(1, j));
    for (let i = 1; i <= ANELLI; i++)
      for (let j = 0; j < SPICCHI; j++) {
        const a = v(i, j), b = v(i, j + 1);
        const c2 = i < ANELLI ? v(i + 1, j) : 1 + ANELLI * SPICCHI + j;
        const d = i < ANELLI ? v(i + 1, j + 1) : 1 + ANELLI * SPICCHI + ((j + 1) % SPICCHI);
        indici.push(a, b, c2, b, d, c2);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    geo.setIndex(indici);

    this.materiale = new THREE.MeshStandardMaterial({ map: this.trama, roughnessMap: this.tramaDati, roughness: 1, metalness: 0, envMapIntensity: 0.9 });
    this.materiale.onBeforeCompile = (sh) => {
      // gli assi del banco visti dalla telecamera: lungo quelli corre la tela
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAsseX;\nvarying vec3 vAsseZ;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvAsseX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));\nvAsseZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAsseX;\nvarying vec3 vAsseZ;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // la pendenza della pizza, dai dati: metri di altezza su metri di banco
          float e = ${(1 / lato).toFixed(8)};
          vec4 dx = texture2D(roughnessMap, vMapUv + vec2(e, 0.0)) - texture2D(roughnessMap, vMapUv - vec2(e, 0.0));
          vec4 dz = texture2D(roughnessMap, vMapUv + vec2(0.0, e)) - texture2D(roughnessMap, vMapUv - vec2(0.0, e));
          vec2 pend = (vec2(dx.r, dz.r) * ${ALTO.toFixed(5)} + vec2(dx.b, dz.b) * ${FINE.toFixed(5)}) / (2.0 * e * ${METRI.toFixed(4)});
          normal = normalize(normal - pend.x * vAsseX - pend.y * vAsseZ);
        }`);
    };
    this.disco = new THREE.Mesh(geo, this.materiale);
    this.disco.frustumCulled = false;
    this.disco.castShadow = this.disco.receiveShadow = true;
    this.gruppo.add(this.disco);

    this.aggiornaForma();
    this.ridisegna();
  }

  /** Altezza del cornicione adesso: cresce stendendo e gonfia cuocendo. */
  get _bordo() {
    return 0.009 * progressoStesa(this.impasto) + 0.013 * Math.min(1, livelloCottura(this.cottura));
  }

  /** Spessore al centro: la pallina è alta, il disco è sottile. */
  get _spessore() {
    return 0.044 * (R_INIZIO / raggioMedio(this.impasto)) ** 1.5;
  }

  /** Altezza della superficie a una frazione f del raggio (0 centro, 1 orlo). */
  _profilo(f) {
    const cupola = this._spessore * (0.35 + 0.65 * Math.cos((f * Math.PI) / 2));
    const cornicione = scalino(0.7, 0.9, f) * (1 - 0.8 * scalino(0.93, 1, f));
    return cupola + cornicione * this._bordo;
  }

  /** Altezza della pizza in un punto (x, z) rispetto al suo centro. */
  altezzaIn(x, z) {
    const r = raggioVerso(this.impasto, Math.atan2(z, x));
    return this._profilo(Math.min(1, Math.hypot(x, z) / r));
  }

  /** Le bolle del cornicione cotto in un punto della tela (u, v in 0..1), in metri. */
  _bolla(u, v) {
    const c = this._cotta;
    if (!c || !c.pxDati) return 0;
    const n = this.lato;
    const x = Math.min(n - 1, Math.max(0, Math.round(u * n))), y = Math.min(n - 1, Math.max(0, Math.round(v * n)));
    return ((c.pxDati[(y * n + x) * 4] - 122) / 255) * ALTO;
  }

  aggiornaForma() {
    const { pos, uv } = this;
    const gonfia = scalino(0.1, 1, Math.min(1, livelloCottura(this.cottura))) * 0.55;
    pos[0] = 0; pos[1] = this._profilo(0); pos[2] = 0;
    uv[0] = 0.5; uv[1] = 0.5;
    for (let j = 0; j < SPICCHI; j++) {
      const ang = (j / SPICCHI) * TAU;
      const r = raggioVerso(this.impasto, ang);
      const c = Math.cos(ang), s = Math.sin(ang);
      for (let i = 1; i <= ANELLI; i++) {
        // gli anelli si stringono verso l'orlo, dove il cornicione gira
        const f = 1 - (1 - i / ANELLI) ** 1.35;
        const k = (1 + (i - 1) * SPICCHI + j);
        const u = 0.5 + (c * r * f) / METRI, w = 0.5 + (s * r * f) / METRI;
        pos[k * 3] = c * r * f;
        pos[k * 3 + 1] = this._profilo(f) + (gonfia ? Math.max(-0.001, this._bolla(u, w)) * gonfia : 0);
        pos[k * 3 + 2] = s * r * f;
        uv[k * 2] = u;
        uv[k * 2 + 1] = w;
      }
      const k = 1 + ANELLI * SPICCHI + j; // l'orlo che chiude sul banco
      pos[k * 3] = c * r * 0.985;
      pos[k * 3 + 1] = 0;
      pos[k * 3 + 2] = s * r * 0.985;
      uv[k * 2] = 0.5 + (c * r) / METRI;
      uv[k * 2 + 1] = 0.5 + (s * r) / METRI;
    }
    const g = this.disco.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
    g.computeVertexNormals();
  }

  _px(m) {
    return (0.5 + m / METRI) * this.lato;
  }

  /** Una mestolata in (x, z): segna la griglia delle regole e stampa il pomodoro sulle due tele. */
  versaSugo(x, z, raggio = 0.03) {
    const nuove = versa(this.sugo, x, z, raggio);
    const cx = this._px(x), cy = this._px(z);
    const lato = (raggio / METRI) * this.lato * 2.75;
    const timbro = this._comune.timbri[Math.floor(this.caso() * this._comune.timbri.length)];
    const giro = this.caso() * TAU;
    for (const [ctx, img] of [[this.ctxSugo, timbro.colore], [this.ctxSugoDati, timbro.dati]]) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(giro);
      ctx.drawImage(img, -lato / 2, -lato / 2, lato, lato);
      ctx.restore();
    }
    this._sporca = true;
    return nuove;
  }

  /** Appoggia un pezzo in (x, z). */
  aggiungi(tipo, x, z, mesh = null) {
    const m = mesh || creaPezzo(tipo);
    m.position.set(x, this.altezzaIn(x, z) - 0.002, z);
    this.gruppo.add(m);
    this.pezzi.push({ tipo, x, z, mesh: m, giro: this.caso() * TAU, quale: Math.floor(this.caso() * 64) });
    return m;
  }

  /** Porta la cottura a `secondi` di forno e aggiorna quello che si vede. */
  cuoci(secondi) {
    if (!this._cotta) this._componiCotta();
    this.cottura = secondi;
    const ora = livelloCottura(secondi);
    const gradino = Math.round(ora * 40);
    if (gradino === this._gradino) return;
    this._gradino = gradino;
    this.aggiornaForma();
    const fuse = !!this._cotta.fuse;
    for (const p of this.pezzi) {
      cuociPezzo(p.mesh, ora, fuse && p.tipo === 'mozzarella');
      p.mesh.position.y = this.altezzaIn(p.x, p.z) - 0.002;
    }
    this._sporca = true;
  }

  /**
   * La versione cotta, composta una volta sola quando la pizza entra nel forno:
   * per ogni pixel della tela si cerca lo stesso punto (stesso angolo, stessa
   * frazione del raggio) sulla pizza scansionata.
   */
  _componiCotta() {
    const n = this.lato, s = scansione || null;
    const { pxColore, pxDati } = this._comune;
    const sugo = this.ctxSugo.getImageData(0, 0, n, n).data;
    const [telaC, ctxC] = tela(n);
    const [telaD, ctxD] = tela(n, true);
    const imgC = ctxC.createImageData(n, n), imgD = ctxD.createImageData(n, n);
    const raggi = new Float32Array(GIRI);
    for (let i = 0; i < GIRI; i++) raggi[i] = raggioVerso(this.impasto, (i / GIRI) * TAU);
    const cg = Math.cos(this._giro), sg = Math.sin(this._giro);
    for (let y = 0, k = 0; y < n; y++) {
      const mz = ((y + 0.5) / n - 0.5) * METRI;
      for (let x = 0; x < n; x++, k += 4) {
        const mx = ((x + 0.5) / n - 0.5) * METRI;
        const r = Math.hypot(mx, mz);
        let ang = Math.atan2(mz, mx);
        if (ang < 0) ang += TAU;
        const f = r / raggi[Math.min(GIRI - 1, Math.floor((ang / TAU) * GIRI))];
        // l'impasto nudo che cuoce: crema, oro
        let R = pxColore[k] * 0.97, G = pxColore[k + 1] * 0.83, B = pxColore[k + 2] * 0.6;
        let dR = pxDati[k], dG = pxDati[k + 1], dB = pxDati[k + 2];
        if (s && f < 1.04 && r > 1e-6) {
          const ff = Math.min(1, f) * s.raggio / r;
          const ux = (mx * cg - mz * sg) * ff, uz = (mx * sg + mz * cg) * ff;
          const i = (Math.min(s.L - 1, Math.max(0, Math.round((0.5 + uz) * s.L))) * s.L + Math.min(s.L - 1, Math.max(0, Math.round((0.5 + ux) * s.L)))) * 4;
          // dove c'è il pomodoro di chi gioca, o dove comincia il cornicione, vale la pizza vera
          const peso = Math.max(Math.min(1, (sugo[k + 3] / 255) * 1.7), scalino(s.cornicione - 0.09, s.cornicione - 0.01, f));
          R += (s.pxC[i] - R) * peso; G += (s.pxC[i + 1] - G) * peso; B += (s.pxC[i + 2] - B) * peso;
          dR += (s.pxD[i] - dR) * peso; dG += (s.pxD[i + 1] - dG) * peso; dB += (128 - dB) * peso * 0.6;
        }
        imgC.data[k] = R; imgC.data[k + 1] = G; imgC.data[k + 2] = B; imgC.data[k + 3] = 255;
        imgD.data[k] = dR; imgD.data[k + 1] = dG; imgD.data[k + 2] = dB; imgD.data[k + 3] = 255;
      }
    }
    ctxC.putImageData(imgC, 0, 0);
    ctxD.putImageData(imgD, 0, 0);
    if (!s) {
      // senza la pizza vera: il pomodoro di chi gioca, più scuro e asciutto
      ctxC.drawImage(this.telaSugo, 0, 0);
      ctxC.globalCompositeOperation = 'multiply';
      ctxC.globalAlpha = 0.35;
      ctxC.drawImage(this.telaSugo, 0, 0);
      ctxC.globalCompositeOperation = 'source-over';
      ctxC.globalAlpha = 1;
      ctxD.drawImage(this.telaSugoDati, 0, 0);
    }
    // le mozzarelle fuse, dove le ha messe chi gioca
    const m = s && s.mozzarelle;
    if (m) {
      for (const p of this.pezzi) {
        if (p.tipo !== 'mozzarella') continue;
        const cella = m.pezzi[p.quale % m.pezzi.length];
        const sx = (cella.i % m.colonne) * m.cella, sy = Math.floor(cella.i / m.colonne) * m.cella;
        // sciogliendosi si allarga: una volta e tre quarti il pezzo crudo. Il fiocco occupa
        // solo una parte della sua cella: `riempimento` dice quanta.
        const lato = ((0.042 * 1.75) / (cella.riempimento || 0.8) / METRI) * n;
        for (const [ctx, img] of [[ctxC, m.colore], [ctxD, m.dati]]) {
          ctx.save();
          ctx.translate(this._px(p.x), this._px(p.z));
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
    this._cotta = { colore: telaC, dati: telaD, pxDati: ctxD.getImageData(0, 0, n, n).data, fuse: !!m };
    this._preparaMacchie();
  }

  /** Le bruciature: decise una volta, quando entra nel forno. Si vedono solo se la si lascia troppo. */
  _preparaMacchie() {
    this.macchie = [];
    for (let i = 0; i < 90; i++) {
      const ang = this.caso() * TAU;
      const sulBordo = i < 70;
      const f = sulBordo ? 0.84 + this.caso() * 0.15 : this.caso() * 0.75;
      const r = raggioVerso(this.impasto, ang) * f;
      const k = this.lato / 512;
      this.macchie.push({
        x: this._px(Math.cos(ang) * r),
        y: this._px(Math.sin(ang) * r),
        r: (sulBordo ? 2.5 + this.caso() * 6.5 : 1.5 + this.caso() * 3) * k,
        sx: 0.6 + this.caso() * 0.9,
        rot: this.caso() * Math.PI,
        forza: 0.35 + this.caso() * 0.65,
      });
    }
  }

  /** Ricompone le due tele. Costa: si chiama solo quando qualcosa è cambiato. */
  ridisegna(forza = false) {
    if (!this._sporca && !forza) return;
    this._sporca = false;
    const n = this.lato;
    const { ctx, ctxDati } = this;
    const l = livelloCottura(this.cottura);
    for (const c of [ctx, ctxDati]) {
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
    }
    ctx.drawImage(this._comune.base.colore, 0, 0);
    ctx.drawImage(this.telaSugo, 0, 0);
    ctxDati.drawImage(this._comune.base.dati, 0, 0);
    ctxDati.drawImage(this.telaSugoDati, 0, 0);
    if (l > 0 && this._cotta) {
      // dalla cruda alla cotta
      const quanto = scalino(0.08, 1, Math.min(1, l));
      ctx.globalAlpha = ctxDati.globalAlpha = quanto;
      ctx.drawImage(this._cotta.colore, 0, 0);
      ctxDati.drawImage(this._cotta.dati, 0, 0);
      ctx.globalAlpha = ctxDati.globalAlpha = 1;
    }
    if (l > 1 && this.macchie) {
      // troppo: il nero mangia prima il cornicione, poi tutto
      const oltre = l - 1;
      for (const m of this.macchie) {
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.rot);
        ctx.scale(m.sx, 1);
        const rr = m.r * (1 + 1.6 * oltre);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rr);
        const a = Math.min(0.95, m.forza * oltre * 2.2);
        g.addColorStop(0, `rgba(18,10,6,${a})`);
        g.addColorStop(0.6, `rgba(52,26,10,${a * 0.7})`);
        g.addColorStop(1, 'rgba(90,48,16,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'multiply';
      const b = Math.round(255 - 205 * oltre);
      ctx.fillStyle = `rgb(${b},${Math.round(b * 0.93)},${Math.round(b * 0.86)})`;
      ctx.fillRect(0, 0, n, n);
      ctx.globalCompositeOperation = 'source-over';
    }
    this.trama.needsUpdate = true;
    this.tramaDati.needsUpdate = true;
  }

  butta() {
    for (const p of this.pezzi) buttaPezzo(p.mesh);
    this.disco.geometry.dispose();
    this.materiale.dispose();
    this.trama.dispose();
    this.tramaDati.dispose();
  }
}

export { SETTORI };
