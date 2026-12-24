// Mani in pasta — le mani nella scena. Tre sorgenti, la stessa uscita:
//  · la fotocamera del telefono (MediaPipe Hand Landmarker), col telefono nel visore;
//  · il mouse o il dito, per provare senza visore;
//  · una mano «finta» guidata dalle prove automatiche.
// Il gioco vede solo `mani[i]`: palmo, punto del pizzico, velocità, e gli eventi
// 'preso' / 'lasciato'.

import * as THREE from 'three';
import { clone as clonaConOssa } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  manoInCamera, fuocale, creaPizzico, aggiornaPizzico, FiltroEuro, manoDiRiserva, OSSA,
} from './mani-geometria.js';
import { Scheletro, latoDaGiunti } from './mani-ossa.js';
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
const _occhi = new THREE.Vector3();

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
    this.lato = 'sinistra'; // quale mano è: decide quale modello si disegna
    this._voto = 0;
    this.modelli = { sinistra: null, destra: null }; // { radice, scheletro } quando arrivano
    this.manica = null;
  }
}

/**
 * Il colore della pelle, vertice per vertice: le punte delle dita e le nocche più
 * rosa, il palmo più chiaro del dorso. Si legge da quali ossa muovono il vertice.
 */
function tingiPelle(mesh) {
  const g = mesh.geometry, ossa = mesh.skeleton.bones;
  const p = g.attributes.position, indici = g.attributes.skinIndex, pesi = g.attributes.skinWeight;
  if (!indici || !pesi) return;
  g.computeBoundingBox();
  const polso = ossa.find((o) => o.name === 'wrist'), pollice = ossa.find((o) => o.name === 'thumb-tip');
  // a riposo il pollice sta dalla parte del palmo: da lì si sa da che parte guarda
  const versoPalmo = polso && pollice ? Math.sign(pollice.position.x - polso.position.x) || 1 : 1;
  const n = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let punta = 0, nocca = 0;
    for (let k = 0; k < 4; k++) {
      const nome = ossa[indici.getComponent(i, k)]?.name || '';
      const w = pesi.getComponent(i, k);
      if (/tip|distal/.test(nome)) punta += w;
      else if (/intermediate|proximal/.test(nome)) nocca += w;
    }
    const palmo = Math.max(0, (n ? n.getX(i) : 0) * versoPalmo);
    const rosa = Math.min(1, punta * 0.9 + nocca * 0.3 + palmo * 0.35);
    const chiaro = 0.94 + 0.1 * palmo;
    col[i * 3] = chiaro * (1 + 0.03 * rosa);
    col[i * 3 + 1] = chiaro * (1 - 0.13 * rosa);
    col[i * 3 + 2] = chiaro * (1 - 0.12 * rosa);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/** La pelle: opaca ma non gessosa, con un bordo caldo dove la luce l'attraversa. */
function creaPelle(tinta = true) {
  const pelle = new THREE.MeshStandardMaterial({ color: 0xd9a88a, roughness: 0.56, metalness: 0, envMapIntensity: 0.9, vertexColors: tinta });
  pelle.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float bordoPelle = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.6);
      totalEmissiveRadiance += vec3(0.40, 0.09, 0.04) * bordoPelle * 0.16;`,
    );
  };
  return pelle;
}

export class Mani {
  constructor(scena, testa, creaOmbra, magazzino = null) {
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

    const pelle = creaPelle();
    // di riserva, finché la mano vera non arriva (o se non arriva): giunture e ossa a bastoncino
    const pelleLiscia = creaPelle(false);
    this.nodi = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0096, 12, 9), pelleLiscia, 42);
    this.ossa = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0086, 0.0086, 1, 10, 1, true), pelleLiscia, OSSA.length * 2);
    this.nodi.frustumCulled = this.ossa.frustumCulled = false;
    this.nodi.castShadow = this.ossa.castShadow = true;
    this.nodi.count = this.ossa.count = 0;
    scena.add(this.nodi, this.ossa);

    // la manica bianca del pizzaiolo: chiude il polso e dice da dove arriva il braccio
    // chiusa in fondo: guardando in giù non si deve vedere dentro un tubo vuoto
    const geoManica = new THREE.CylinderGeometry(0.043, 0.029, 0.34, 24, 8, false).translate(0, 0.17, 0);
    {
      // due pieghe, perché non sembri un tubo
      const pp = geoManica.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const y = pp.getY(i), a = Math.atan2(pp.getZ(i), pp.getX(i));
        if (Math.hypot(pp.getX(i), pp.getZ(i)) < 1e-6) continue; // il centro dei due tappi
        const k = 1 + 0.035 * Math.sin(y * 70 + a * 2) + (y < 0.012 ? 0.07 : 0);
        pp.setX(i, pp.getX(i) * k);
        pp.setZ(i, pp.getZ(i) * k);
      }
      geoManica.computeVertexNormals();
    }
    // cotone bianco: la trama (rilievo e ruvido) è quella dello strofinaccio, senza i quadri
    const stoffa = magazzino ? magazzino.superficie('tovaglia', { scala: 0.35 }) : new THREE.MeshStandardMaterial({ roughness: 0.92 });
    stoffa.map = null;
    stoffa.color.setHex(0xcfc9bd);

    this.mani.forEach((mano) => {
      mano.manica = new THREE.Mesh(geoManica, stoffa);
      mano.manica.castShadow = mano.manica.receiveShadow = true;
      mano.manica.frustumCulled = false;
      mano.manica.visible = false;
      scena.add(mano.manica);
    });

    if (magazzino) {
      for (const lato of ['sinistra', 'destra']) {
        magazzino.mano(lato).then((modello) => {
          if (!modello) return;
          this.mani.forEach((mano, i) => {
            const radice = i ? clonaConOssa(modello) : modello;
            const ossa = {};
            radice.traverse((o) => {
              if (o.isSkinnedMesh) {
                if (!o.geometry.attributes.color) tingiPelle(o); // la geometria è condivisa fra le due copie
                o.material = pelle;
                o.frustumCulled = false; // le ossa si muovono nel mondo: la scatola di riposo non dice dov'è
                o.castShadow = o.receiveShadow = true;
              } else if (o.name && !o.isScene) ossa[o.name] = o;
            });
            const scheletro = new Scheletro(ossa);
            if (!scheletro.completo) return;
            radice.visible = false;
            scena.add(radice);
            mano.modelli[lato] = { radice, scheletro };
          });
        });
      }
    }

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
    this.testa.posizionePer(_q, _occhi); // gli occhi erano lì quando la fotocamera ha scattato
    const viste = [];
    for (let k = 0; k < Math.min(2, n); k++) {
      const m = manoInCamera(esito.landmarks[k], esito.worldLandmarks[k], w, h, f);
      if (!(m.distanza > 0.1 && m.distanza < 1.4)) continue; // mani di qualcun altro, o un conto andato male
      // MediaPipe dà la mano come in uno specchio (pensa alla fotocamera davanti): con
      // quella dietro, la sua «Right» è la sinistra di chi gioca
      const nome = (esito.handedness || esito.handednesses)?.[k]?.[0];
      m.lato = nome ? (nome.categoryName === 'Right' ? 1 : -1) * Math.max(0.2, nome.score ?? 1) : 0;
      const portaNelMondo = (p, i) => {
        _v.set(p[i], p[i + 1], p[i + 2]).add(this._scostamento).applyQuaternion(_q).add(_occhi);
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
      this.mani[i]._misura = { giunti, palmo: f.palmo.slice(), pizzico: pz, rapporto: f.chiusa > 0.5 ? 0.12 : 0.95, esatta: true, lato: i === 0 ? 9 : -9 };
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
        if (tornata) {
          mano._filtro.azzera();
          mano._voto = 0;
        }
        // quale mano è: lo dice la fotocamera, e lo conferma come si chiudono le dita
        mano._voto = Math.max(-6, Math.min(6, mano._voto * 0.92 + (mis.lato || 0) + 0.5 * latoDaGiunti(mis.giunti)));
        if (Math.abs(mano._voto) > 0.6 || tornata) mano.lato = mano._voto >= 0 ? 'sinistra' : 'destra';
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
      const g = mano.giunti;
      const vera = mano.visibile ? mano.modelli[mano.lato] : null;
      for (const [lato, m] of Object.entries(mano.modelli)) if (m) m.radice.visible = !!vera && lato === mano.lato;
      mano.manica.visible = this.ombre[i].visible = mano.visibile;
      if (!mano.visibile) return;
      if (vera) vera.scheletro.posa(g);
      else {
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
      }
      // la manica: parte dal polso e va verso il gomito, che sta sotto la spalla
      {
        const polso = _a.set(g[0], g[1], g[2]);
        const versoDita = _b.set(g[27] - g[0], g[28] - g[1], g[29] - g[2]);
        const lungoPalmo = versoDita.length() || 0.09;
        versoDita.divideScalar(lungoPalmo);
        const testaP = this.testa.oggetto.position;
        const segno = mano.lato === 'sinistra' ? -1 : 1;
        _v.set(testaP.x + segno * 0.2, testaP.y - 0.4, testaP.z + 0.08).sub(polso).normalize();
        _v.multiplyScalar(0.55).addScaledVector(versoDita, -0.45).normalize(); // l'asse della manica
        // larga come il polso: l'asse largo è quello fra indice e mignolo
        _s.set(g[15] - g[51], g[16] - g[52], g[17] - g[53]);
        _s.addScaledVector(_v, -_s.dot(_v)).normalize();
        const terzo = _b.crossVectors(_s, _v);
        _m.makeBasis(_s, _v, terzo);
        const k = lungoPalmo / 0.095;
        mano.manica.position.copy(polso).addScaledVector(_v, -0.004);
        mano.manica.quaternion.setFromRotationMatrix(_m);
        mano.manica.scale.set(k * 1.08, 1, k * 0.82);
      }
      // l'ombra sul banco dice quanto è alta la mano
      const alta = Math.max(0, mano.palmo.y - BANCO_Y);
      const o = this.ombre[i];
      o.visible = alta < 0.4 && Math.abs(mano.palmo.x) < 0.78 && mano.palmo.z > -0.8 && mano.palmo.z < -0.06;
      o.position.set(mano.palmo.x, BANCO_Y + 0.003, mano.palmo.z);
      // l'ombra vera la fa la lampada: questa è solo il buio di contatto, quando la mano è quasi posata
      const s = 0.12 + alta * 0.4;
      o.scale.set(s, 1, s);
      o.material.opacity = 0.34 * Math.max(0, 1 - alta / 0.22);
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
