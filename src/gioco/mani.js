// Mani in pasta — le mani nella scena. Tre sorgenti, la stessa uscita:
//  · la fotocamera del telefono (MediaPipe Hand Landmarker), col telefono nel visore;
//  · il mouse o il dito, per provare senza visore;
//  · una mano «finta» guidata dalle prove automatiche.
// Il gioco vede solo `mani[i]`: palmo, punto del pizzico, velocità, e gli eventi
// 'preso' / 'lasciato'.

import * as THREE from 'three';
import {
  manoInCamera, fuocale, creaPizzico, aggiornaPizzico, FiltroEuro, manoDiRiserva, OSSA,
} from './mani-geometria.js';
import { BANCO_Y } from './logica.js';

/** Campo orizzontale della fotocamera principale di un telefono, in video. */
const CAMPO = 66;
/** Quanto la fotocamera è in ritardo sulla testa, in secondi. */
const RITARDO = 0.07;
/** Dopo quanto una mano non vista sparisce. */
const PERSA_DOPO = 0.35;

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _su = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _s = new THREE.Vector3();

class Mano {
  constructor() {
    this.visibile = false;
    this.palmo = new THREE.Vector3();
    this.pizzico = new THREE.Vector3();
    this.velocita = new THREE.Vector3();
    this.giunti = new Float32Array(63);
    this.pizzicoAttivo = false;
    this.evento = null; // 'preso' | 'lasciato', vale un fotogramma
    this.ultimaVista = -10;
    this._stato = creaPizzico();
    this._filtro = new FiltroEuro(1.6, 0.9);
    this._misura = null; // l'ultima misura non ancora consumata
    this._tMisura = 0;
    this._prima = new THREE.Vector3();
    this._haPrima = false;
  }
}

export class Mani {
  constructor(scena, testa, creaOmbra) {
    this.testa = testa; // la classe Testa: serve la rotazione di quando la fotocamera ha scattato
    this.mani = [new Mano(), new Mano()];
    this.sorgente = 'nessuna';
    this.stato = 'spenta'; // 'spenta' | 'carico' | 'pronta' | 'errore'
    this.errore = null;
    this._finte = [null, null];
    this._mouse = null;
    this._video = null;
    this._rilevatore = null;
    this._ultimoFotogramma = -1;
    this._scostamento = new THREE.Vector3(0, 0, -0.05); // la fotocamera rispetto al punto fra gli occhi

    const pelle = new THREE.MeshStandardMaterial({ color: 0xe4c4a8, roughness: 0.7 });
    this.nodi = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0096, 12, 9), pelle, 42);
    this.ossa = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0086, 0.0086, 1, 10, 1, true), pelle, OSSA.length * 2);
    this.nodi.frustumCulled = this.ossa.frustumCulled = false;
    this.nodi.count = this.ossa.count = 0;
    scena.add(this.nodi, this.ossa);
    // il palmo: tre triangoli fra polso e nocche, per non vedere attraverso la mano
    this.palmi = [0, 1].map(() => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
      g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xe4c4a8, roughness: 0.7, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      m.visible = false;
      scena.add(m);
      return m;
    });
    this.ombre = [0, 1].map(() => {
      const o = creaOmbra(0.07, 0.4);
      o.visible = false;
      scena.add(o);
      return o;
    });
  }

  // ---------------------------------------------------------------- fotocamera

  /**
   * Accende il riconoscimento sulla fotocamera. `flusso` è il MediaStream già
   * ottenuto (va chiesto dentro il tocco, in pagina.js), `base` la cartella con
   * `wasm/` e `modelli/hand_landmarker.task`.
   */
  async avviaFotocamera(flusso, base) {
    this.stato = 'carico';
    try {
      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.srcObject = flusso;
      await video.play();
      this._video = video;
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const file = await FilesetResolver.forVisionTasks(`${base}wasm`);
      const opzioni = (delegato) => ({
        baseOptions: { modelAssetPath: `${base}modelli/hand_landmarker.task`, delegate: delegato },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      try {
        this._rilevatore = await HandLandmarker.createFromOptions(file, opzioni('GPU'));
      } catch {
        this._rilevatore = await HandLandmarker.createFromOptions(file, opzioni('CPU'));
      }
      this.sorgente = 'fotocamera';
      this.stato = 'pronta';
    } catch (e) {
      this.stato = 'errore';
      this.errore = e;
      throw e;
    }
  }

  /** Da che parte sta la fotocamera rispetto al centro del telefono, girato in orizzontale. */
  _aggiornaScostamento() {
    const angolo = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
    const lato = angolo === 90 ? -1 : angolo === 270 || angolo === -90 ? 1 : 0;
    this._scostamento.set(lato * 0.06, lato ? 0.015 : 0.06, -0.05);
  }

  _leggiFotocamera(t) {
    const video = this._video;
    if (!video || !this._rilevatore || video.readyState < 2) return;
    if (video.currentTime === this._ultimoFotogramma) return;
    this._ultimoFotogramma = video.currentTime;
    let esito;
    try {
      esito = this._rilevatore.detectForVideo(video, performance.now());
    } catch (e) {
      this.errore = e;
      return;
    }
    const n = esito.landmarks ? esito.landmarks.length : 0;
    if (!n) return;
    const w = video.videoWidth, h = video.videoHeight;
    // la focale si misura sul lato lungo: in verticale il campo largo è quello alto
    const f = fuocale(Math.max(w, h), CAMPO);
    this._aggiornaScostamento();
    this.testa.rotazioneA(t - RITARDO, _q);
    const viste = [];
    for (let k = 0; k < Math.min(2, n); k++) {
      const m = manoInCamera(esito.landmarks[k], esito.worldLandmarks[k], w, h, f);
      if (!(m.distanza > 0.1 && m.distanza < 1.4)) continue; // mani di qualcun altro, o un conto andato male
      const portaNelMondo = (p, i) => {
        _v.set(p[i], p[i + 1], p[i + 2]).add(this._scostamento).applyQuaternion(_q).add(this.testa.oggetto.position);
        p[i] = _v.x; p[i + 1] = _v.y; p[i + 2] = _v.z;
      };
      for (let i = 0; i < 63; i += 3) portaNelMondo(m.giunti, i);
      portaNelMondo(m.palmo, 0);
      portaNelMondo(m.pizzico, 0);
      viste.push(m);
    }
    this._assegna(viste, t);
  }

  /** Quale mano vista è quale delle due: quella più vicina a dov'era. */
  _assegna(viste, t) {
    if (!viste.length) return;
    const d = (mano, v) => (mano.visibile ? Math.hypot(mano.palmo.x - v.palmo[0], mano.palmo.y - v.palmo[1], mano.palmo.z - v.palmo[2]) : 0.6);
    const [a, b] = this.mani;
    let ordine;
    if (viste.length === 1) ordine = d(a, viste[0]) <= d(b, viste[0]) ? [viste[0], null] : [null, viste[0]];
    else ordine = d(a, viste[0]) + d(b, viste[1]) <= d(a, viste[1]) + d(b, viste[0]) ? [viste[0], viste[1]] : [viste[1], viste[0]];
    ordine.forEach((v, i) => {
      if (!v) return;
      this.mani[i]._misura = v;
      this.mani[i]._tMisura = t;
    });
  }

  // ---------------------------------------------------------------- mouse e dito

  /** Una mano sola, guidata dal puntatore: si muove sul banco, il tasto è il pizzico. */
  avviaMouse(elemento, telecamera) {
    const m = { x: 0, y: 0.25, giu: false, quota: 0.07, dentro: false, telecamera, raggio: new THREE.Raycaster(), piano: new THREE.Plane() };
    this._mouse = m;
    const leggi = (e) => {
      const r = elemento.getBoundingClientRect();
      m.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      m.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      m.dentro = true;
    };
    elemento.addEventListener('pointermove', leggi);
    elemento.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      leggi(e);
      m.giu = true;
      elemento.setPointerCapture?.(e.pointerId);
    });
    const su = () => { m.giu = false; };
    elemento.addEventListener('pointerup', su);
    elemento.addEventListener('pointercancel', su);
    elemento.addEventListener('wheel', (e) => {
      m.quota = Math.min(0.3, Math.max(0.02, m.quota - e.deltaY * 0.0003));
      e.preventDefault();
    }, { passive: false });
    if (this.sorgente === 'nessuna') this.sorgente = 'mouse';
    this.stato = 'pronta';
  }

  _leggiMouse(t) {
    const m = this._mouse;
    if (!m || !m.dentro) return;
    const cam = typeof m.telecamera === 'function' ? m.telecamera() : m.telecamera;
    m.raggio.setFromCamera(_v.set(m.x, m.y, 0), cam);
    m.piano.set(_su, -(BANCO_Y + m.quota));
    if (!m.raggio.ray.intersectPlane(m.piano, _a)) return;
    // oltre il banco il raggio corre lontano: la mano resta a portata di braccio
    _a.z = Math.max(-0.62, Math.min(-0.12, _a.z));
    _a.x = Math.max(-0.7, Math.min(0.7, _a.x));
    this._finte[0] = { palmo: [_a.x - 0.05, _a.y + 0.036, _a.z + 0.046], chiusa: m.giu ? 1 : 0 };
    void t;
  }

  // ---------------------------------------------------------------- finta

  /** Mette una mano dove dici (prove automatiche): `{ palmo: [x, y, z], chiusa: 0|1 }` o null. */
  finta(i, dati) {
    this._finte[i] = dati;
    if (this.sorgente === 'nessuna') this.sorgente = 'finta';
  }

  _leggiFinte(t) {
    this._finte.forEach((f, i) => {
      if (!f) return;
      const giunti = manoDiRiserva(f.palmo, f.chiusa, null, i === 0 ? 1 : -1);
      const pz = [0, 0, 0];
      for (let k = 0; k < 3; k++) pz[k] = (giunti[12 + k] + giunti[24 + k]) / 2;
      this.mani[i]._misura = { giunti, palmo: f.palmo.slice(), pizzico: pz, rapporto: f.chiusa > 0.5 ? 0.12 : 0.95, esatta: true };
      this.mani[i]._tMisura = t;
    });
  }

  // ---------------------------------------------------------------- ogni fotogramma

  aggiorna(t, dt) {
    if (this.sorgente === 'fotocamera') this._leggiFotocamera(t);
    if (this._mouse && this.sorgente !== 'fotocamera') this._leggiMouse(t);
    this._leggiFinte(t);

    let nNodi = 0, nOssa = 0;
    this.mani.forEach((mano, i) => {
      mano.evento = null;
      const mis = mano._misura;
      if (mis) {
        mano._misura = null;
        const dtMis = Math.max(1 / 120, t - mano.ultimaVista);
        const tornata = !mano.visibile;
        if (tornata) mano._filtro.azzera();
        const p = mis.esatta ? mis.palmo : mano._filtro.filtra(mis.palmo, Math.min(dtMis, 0.2));
        const dx = p[0] - mis.palmo[0], dy = p[1] - mis.palmo[1], dz = p[2] - mis.palmo[2];
        const morbido = tornata || mis.esatta ? 1 : 0.65;
        for (let k = 0; k < 63; k += 3) {
          mano.giunti[k] += (mis.giunti[k] + dx - mano.giunti[k]) * morbido;
          mano.giunti[k + 1] += (mis.giunti[k + 1] + dy - mano.giunti[k + 1]) * morbido;
          mano.giunti[k + 2] += (mis.giunti[k + 2] + dz - mano.giunti[k + 2]) * morbido;
        }
        mano.palmo.set(p[0], p[1], p[2]);
        mano.pizzico.set(mis.pizzico[0] + dx, mis.pizzico[1] + dy, mis.pizzico[2] + dz);
        mano.evento = aggiornaPizzico(mano._stato, mis.rapporto, Math.min(dtMis, 0.2));
        mano.pizzicoAttivo = mano._stato.attivo;
        mano.ultimaVista = t;
        mano.visibile = true;
      } else if (mano.visibile && t - mano.ultimaVista > PERSA_DOPO) {
        mano.visibile = false;
        mano._haPrima = false;
        mano.velocita.set(0, 0, 0);
      }

      if (mano.visibile && dt > 0) {
        if (mano._haPrima) {
          _v.copy(mano.palmo).sub(mano._prima).divideScalar(dt);
          mano.velocita.lerp(_v, 0.35);
        }
        mano._prima.copy(mano.palmo);
        mano._haPrima = true;
      }

      // disegno
      this.palmi[i].visible = this.ombre[i].visible = mano.visibile;
      if (!mano.visibile) return;
      const g = mano.giunti;
      for (let k = 0; k < 21; k++) {
        _m.makeTranslation(g[k * 3], g[k * 3 + 1], g[k * 3 + 2]);
        if (k === 0) _m.scale(_s.set(1.5, 1.5, 1.5));
        this.nodi.setMatrixAt(nNodi++, _m);
      }
      for (const [da, a] of OSSA) {
        _a.set(g[da * 3], g[da * 3 + 1], g[da * 3 + 2]);
        _b.set(g[a * 3], g[a * 3 + 1], g[a * 3 + 2]);
        const lungo = _a.distanceTo(_b);
        _v.copy(_b).sub(_a).normalize();
        _q.setFromUnitVectors(_su, _v);
        _m.compose(_a.add(_b).multiplyScalar(0.5), _q, _s.set(1, lungo, 1));
        this.ossa.setMatrixAt(nOssa++, _m);
      }
      const pp = this.palmi[i].geometry.attributes.position;
      [0, 5, 9, 13, 17].forEach((k, j) => pp.setXYZ(j, g[k * 3], g[k * 3 + 1], g[k * 3 + 2]));
      pp.needsUpdate = true;
      this.palmi[i].geometry.computeVertexNormals();
      // l'ombra sul banco dice quanto è alta la mano
      const alta = Math.max(0, mano.palmo.y - BANCO_Y);
      const o = this.ombre[i];
      o.visible = alta < 0.4 && Math.abs(mano.palmo.x) < 0.78 && mano.palmo.z > -0.8 && mano.palmo.z < -0.06;
      o.position.set(mano.palmo.x, BANCO_Y + 0.003, mano.palmo.z);
      const s = 0.13 + alta * 0.5;
      o.scale.set(s, 1, s);
      o.material.opacity = 0.5 * Math.max(0, 1 - alta / 0.4);
    });
    this.nodi.count = nNodi;
    this.ossa.count = nOssa;
    this.nodi.instanceMatrix.needsUpdate = true;
    this.ossa.instanceMatrix.needsUpdate = true;
  }

  /** C'è almeno una mano in vista? */
  get inVista() {
    return this.mani[0].visibile || this.mani[1].visibile;
  }

  ferma() {
    if (this._video) {
      const flusso = this._video.srcObject;
      flusso?.getTracks().forEach((traccia) => traccia.stop());
      this._video.srcObject = null;
    }
    this._rilevatore?.close();
    this._rilevatore = null;
  }
}
