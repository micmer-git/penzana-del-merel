// Mani in pasta — il passe: dove finisce la pizza sfornata.
//
// È un cartone d'asporto aperto, appoggiato in cima alla pila che sta sul banco. La
// pizza ci arriva dalla pala; dopo qualche secondo il cartone viene tirato un palmo
// a destra, il coperchio si chiude, e se ne va oltre il bordo del banco. Al suo posto
// ne arriva uno aperto e vuoto. Il centro del banco resta così libero per la pizza
// che si sta preparando.
//
// Le misure: 40 cm di lato dentro (ci sta la pizza più larga, 38 cm), 4 cm di sponda,
// cartone ondulato da 3,5 mm. Il coperchio è incernierato sulla sponda di dietro e da
// aperto sta dritto davanti al muro: per questo il cartone sta 5,5 cm più avanti della
// pila, o il coperchio entrerebbe nel muro e nella cornice della lavagna.

import * as THREE from 'three';
import { BANCO_Y } from './logica.js';

/** Lato interno, spessore del cartone, altezza delle sponde (metri). */
const LATO = 0.4;
const SP = 0.0035;
const ALTO = 0.04;
const MEZZO = LATO / 2 + SP;
/** Di quanto il cartone sta più avanti del centro della pila (vedi sopra). */
const AVANTI = 0.055;
/** Il coperchio aperto: appena oltre la verticale, appoggiato indietro. */
const APERTO = Math.PI / 2 + 0.0105;
/** Le alette del coperchio: quanto scendono dentro le sponde, e il gioco che hanno. */
const ALETTA = 0.033;
const GIOCO = 0.0025;
/** Passo dell'onda del cartone, visibile sui tagli. */
const ONDA = 0.0065;
/**
 * Prima di chiudersi il cartone viene tirato a destra di tanto: il coperchio, girando,
 * passerebbe altrimenti nel manico della pala appoggiata al muro (che gli passa sopra
 * in x ≈ 0,52).
 */
const TIRA = 0.15;
/** I tempi (secondi). */
const T_ENTRA = 0.45, T_TIRA = 0.32, T_CHIUDE = 0.5, T_PARTE = 0.75, T_ARRIVA = 0.7;

// le tinte, vertice per vertice: fuori com'è la pila, dentro più chiaro, i tagli con l'onda
const FUORI = [0.8, 0.79, 0.77];
const DENTRO = [1, 1, 1];
const ONDA_BUIA = [0.66, 0.62, 0.56];
const ONDA_CHIARA = [0.96, 0.93, 0.88];
/** Il materiale è quello della pila, schiarito di tanto: così il fuori (0,8) resta come la pila e il dentro è più chiaro. */
const TINTA = 1.22;

const morbido = (k) => k * k * (3 - 2 * k);
const limita = (v, a, b) => Math.min(b, Math.max(a, v));

/** Un mucchio di quadrilateri con normali, tinta e UV in metri (come `inMetri` di materiali.js). */
class Forma {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.uv = [];
    this.i = [];
  }

  _vertice(v, n, tinta) {
    this.p.push(v[0], v[1], v[2]);
    this.n.push(n[0], n[1], n[2]);
    this.c.push(tinta[0], tinta[1], tinta[2]);
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ax >= ay && ax >= az) this.uv.push(v[2], v[1]);
    else if (ay >= az) this.uv.push(v[0], v[2]);
    else this.uv.push(v[0], v[1]);
    return this.p.length / 3 - 1;
  }

  /** a, b, c, d in senso antiorario visti da fuori. `tinte`: una per tutti, o una per vertice. */
  quad(a, b, c, d, tinte) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= l; n[1] /= l; n[2] /= l;
    const una = typeof tinte[0] === 'number';
    const k = [a, b, c, d].map((v, j) => this._vertice(v, n, una ? tinte : tinte[j]));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }

  /**
   * Una scatola fra due angoli. `tinte` dà la tinta di ogni faccia (px, nx, py, ny, pz, nz);
   * una faccia senza tinta non si disegna (sta contro un'altra). Una tinta 'onda' fa il taglio
   * del cartone: la striscia viene divisa per il lungo e le onde si alternano.
   */
  scatola(x0, x1, y0, y1, z0, z1, tinte) {
    const facce = {
      px: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
      nx: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
      py: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
      ny: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      pz: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
      nz: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
    };
    for (const [nome, q] of Object.entries(facce)) {
      const tinta = tinte[nome];
      if (!tinta) continue;
      if (tinta === 'onda') this.taglio(q[0], q[1], q[2], q[3]);
      else this.quad(q[0], q[1], q[2], q[3], tinta);
    }
  }

  /** Il taglio del cartone: una striscia stretta, con le onde per il lato lungo. */
  taglio(a, b, c, d) {
    const lungo = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    // il lato lungo è a→b oppure b→c: si gira il quadrilatero finché a→b è quello lungo
    if (lungo(b, c) > lungo(a, b)) [a, b, c, d] = [b, c, d, a];
    const n = Math.max(2, Math.round(lungo(a, b) / (ONDA / 2)));
    const fra = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n;
      const ta = k % 2 ? ONDA_CHIARA : ONDA_BUIA, tb = k % 2 ? ONDA_BUIA : ONDA_CHIARA;
      this.quad(fra(a, b, t0), fra(a, b, t1), fra(d, c, t1), fra(d, c, t0), [ta, tb, tb, ta]);
    }
  }

  geometria() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Il fondo e le quattro sponde. L'origine è al centro, sul piano d'appoggio. */
function geoFondo() {
  const f = new Forma();
  const m = LATO / 2;
  // il fondo: sopra si vede (dentro), sotto appoggia sulla pila ma sporge: si disegna
  f.scatola(-m, m, 0, SP, -m, m, { py: DENTRO, ny: FUORI });
  // le sponde davanti e dietro, larghe quanto tutto il cartone
  for (const s of [-1, 1]) {
    const z0 = s < 0 ? -MEZZO : m, z1 = s < 0 ? -m : MEZZO;
    f.scatola(-MEZZO, MEZZO, 0, ALTO, z0, z1, {
      px: FUORI, nx: FUORI, ny: FUORI, py: 'onda', pz: s > 0 ? FUORI : DENTRO, nz: s > 0 ? DENTRO : FUORI,
    });
  }
  // le sponde di fianco, fra le altre due
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -MEZZO : m, x1 = s < 0 ? -m : MEZZO;
    f.scatola(x0, x1, 0, ALTO, -m, m, { ny: FUORI, py: 'onda', px: s > 0 ? FUORI : DENTRO, nx: s > 0 ? DENTRO : FUORI });
  }
  return f.geometria();
}

/**
 * Il coperchio, da chiuso: l'origine è sulla cerniera (lo spigolo alto della sponda di
 * dietro), il piano va verso +z e sta fra y = 0 e y = SP; le alette scendono dentro le
 * sponde. Da aperto tutto gira attorno all'asse x.
 */
function geoCoperchio() {
  const f = new Forma();
  const lungo = 2 * MEZZO;
  // il piano: sopra è il fuori (col marchio), sotto è il dentro
  f.scatola(-MEZZO, MEZZO, 0, SP, 0, lungo, { py: FUORI, ny: DENTRO, px: 'onda', nx: 'onda', pz: 'onda', nz: FUORI });
  // l'aletta davanti: entra dietro la sponda davanti, senza arrivare agli angoli
  const zf1 = lungo - SP - GIOCO, zf0 = zf1 - SP;
  f.scatola(-(LATO / 2 - 0.012), LATO / 2 - 0.012, -ALETTA, 0, zf0, zf1, { px: 'onda', nx: 'onda', ny: 'onda', pz: FUORI, nz: DENTRO });
  // le alette di fianco: tagliate di sbieco verso la cerniera, come le orecchie vere
  for (const s of [-1, 1]) {
    const xe = s * (LATO / 2 - GIOCO), xi = s * (LATO / 2 - GIOCO - SP); // fuori e dentro
    const A = [0.03, 0], B = [zf0 - 0.004, 0], C = [zf0 - 0.004, -ALETTA], D = [0.085, -ALETTA]; // (z, y)
    const p = (x, q) => [x, q[1], q[0]];
    // la faccia verso la sponda e quella verso la pizza
    if (s > 0) {
      f.quad(p(xe, A), p(xe, B), p(xe, C), p(xe, D), FUORI);
      f.quad(p(xi, B), p(xi, A), p(xi, D), p(xi, C), DENTRO);
    } else {
      f.quad(p(xe, B), p(xe, A), p(xe, D), p(xe, C), FUORI);
      f.quad(p(xi, A), p(xi, B), p(xi, C), p(xi, D), DENTRO);
    }
    // i tre tagli: sotto, davanti, e quello di sbieco
    const x0 = Math.min(xe, xi), x1 = Math.max(xe, xi);
    f.taglio(p(x0, D), p(x1, D), p(x1, C), p(x0, C)); // sotto (guarda in giù)
    f.taglio(p(x0, C), p(x1, C), p(x1, B), p(x0, B)); // davanti (guarda +z)
    f.taglio(p(x1, D), p(x0, D), p(x0, A), p(x1, A)); // di sbieco (guarda indietro e in giù)
  }
  return f.geometria();
}

export class Passe {
  /**
   * @param scena      la scena di three
   * @param opzioni.x, .z   il centro della pila dei cartoni (il cartone del passe sta 5,5 cm più avanti)
   * @param opzioni.y       il piano su cui appoggia: la cima della pila
   * @param opzioni.materiali  { cartone: MeshStandardMaterial, logo: Texture | null } oppure null
   */
  constructor(scena, { x = 0.614, z = -0.613, y = 1.252, materiali = null } = {}) {
    this.scena = scena;
    /** Dove sta fermo il cartone (il centro del fondo, sul piano d'appoggio). */
    this.posto = new THREE.Vector3(x, y, z + AVANTI);
    this._dentro = new THREE.Vector3();

    // il cartone: lo stesso della pila, ma con la tinta per vertice (dentro più chiaro)
    this._origine = materiali?.cartone || null;
    if (this._origine) {
      this.materiale = this._origine.clone();
      this.materiale.vertexColors = true;
      this.materiale.color.multiplyScalar(TINTA);
    } else {
      this.materiale = new THREE.MeshStandardMaterial({ color: 0xd9b57a, roughness: 0.86, metalness: 0, vertexColors: true });
    }
    this.materiale.side = THREE.FrontSide;

    this.gruppo = new THREE.Group();
    this.gruppo.name = 'passe';
    this.fondo = new THREE.Mesh(geoFondo(), this.materiale);
    this.perno = new THREE.Group(); // la cerniera del coperchio
    this.perno.position.set(0, ALTO, -MEZZO);
    this.coperchio = new THREE.Mesh(geoCoperchio(), this.materiale);
    this.perno.add(this.coperchio);
    for (const m of [this.fondo, this.coperchio]) m.castShadow = m.receiveShadow = true;
    this.gruppo.add(this.fondo, this.perno);
    this.gruppo.position.copy(this.posto);
    scena.add(this.gruppo);

    this.marchio = null;
    this._logoMisurato = false;
    if (materiali?.logo) this.mettiLogo(materiali.logo);

    /** 'aperto' | 'pieno' | 'tira' | 'chiude' | 'parte' | 'arriva' */
    this.stato = 'aperto';
    this.t = 0;
    this.pizza = null; // { gruppo, attesa, alFine, da (da dove entra), entra (0..1) }
    this.coda = [];
    this._apri(APERTO);
  }

  /** Il marchio sul coperchio (di fuori: si vede quando si chiude). Si può dare anche dopo. */
  mettiLogo(trama) {
    if (!trama) return;
    if (this.marchio) {
      this.marchio.material.map = trama;
      this.marchio.material.needsUpdate = true;
    } else {
      this.marchio = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: trama, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      );
      this.marchio.position.set(0, SP + 0.0004, MEZZO);
      this.marchio.receiveShadow = true;
      this.perno.add(this.marchio);
    }
    this._logoMisurato = false;
    this._misuraLogo();
  }

  _misuraLogo() {
    if (this._logoMisurato || !this.marchio) return;
    const img = this.marchio.material.map?.image;
    const prop = img && img.width ? img.width / img.height : 0;
    const p = prop || 1;
    this.marchio.scale.set(0.24 * Math.min(1.4, p), 1, 0.24 / Math.max(1, 1 / p));
    if (prop) this._logoMisurato = true;
  }

  _apri(angolo) {
    this.angolo = angolo;
    this.perno.rotation.x = -angolo;
  }

  /** Si può servire adesso: il cartone è aperto, vuoto e fermo, e nessuno aspetta. */
  get libero() {
    return this.stato === 'aperto' && !this.pizza && !this.coda.length;
  }

  /** Dove va l'origine del gruppo della pizza (il suo fondo, al centro) quando è nel cartone. */
  get dentro() {
    return this._dentro.set(this.posto.x, this.posto.y + SP + 0.0008, this.posto.z);
  }

  /** L'impronta sul banco, come quelle di scena.js (`impronte()`): il cartone sporge dalla pila. */
  get impronta() {
    return { nome: 'passe', x: this.posto.x, z: this.posto.z, mx: MEZZO, mz: MEZZO, giro: 0, alto: this.posto.y - BANCO_Y + ALTO };
  }

  /**
   * La pizza è arrivata nel cartone. Dopo `attesa` secondi il cartone si chiude e parte;
   * `alFine()` arriva quando non si vede più. Se il cartone non è libero la pizza aspetta in
   * coda (chi la tiene continua a tenerla): `alPosto()` avvisa quando il passe la prende.
   */
  servi(gruppo, { attesa = 5, alFine = () => {}, alPosto = () => {} } = {}) {
    const voce = { gruppo, attesa, alFine, alPosto, da: new THREE.Vector3(), entra: 0 };
    if (this.stato === 'aperto' && !this.pizza) {
      this._accogli(voce);
      return;
    }
    this.coda.push(voce);
    // chi c'è già lascia il posto: parte subito
    if (this.stato === 'pieno') this.pizza.attesa = Math.min(this.pizza.attesa, this.t + 0.3);
  }

  _accogli(voce) {
    this.pizza = voce;
    voce.da.copy(voce.gruppo.position);
    // è già al suo posto (di solito): niente viaggio
    voce.entra = voce.da.distanceTo(this.dentro) < 0.004 ? 1 : 0;
    if (this.coda.length) voce.attesa = Math.min(voce.attesa, 0.3 + T_ENTRA);
    this.stato = 'pieno';
    this.t = 0;
    voce.alPosto();
  }

  /**
   * La pizza arriva da più in là (aspettava sulla pala): sale sopra le sponde, viene sopra
   * il cartone e scende dritta. Una pizza da 38 cm in un cartone da 40 non entra di sbieco.
   */
  _entra(p, dt) {
    const d = this.dentro, da = p.da, g = p.gruppo.position;
    const vicina = Math.hypot(da.x - d.x, da.z - d.z) < 0.03 && da.y >= d.y - 0.001;
    p.entra = Math.min(1, p.entra + dt / (vicina ? T_ENTRA / 3 : T_ENTRA));
    const k = p.entra;
    if (vicina) {
      g.lerpVectors(da, d, morbido(k));
      return;
    }
    const alto = Math.max(da.y, d.y + ALTO + 0.02);
    const va = morbido(limita((k - 0.25) / 0.45, 0, 1));
    g.x = da.x + (d.x - da.x) * va;
    g.z = da.z + (d.z - da.z) * va;
    g.y = k < 0.7 ? da.y + (alto - da.y) * morbido(limita(k / 0.25, 0, 1)) : alto + (d.y - alto) * morbido((k - 0.7) / 0.3);
  }

  /** La pizza sta nel cartone, dovunque sia il cartone. */
  _porta() {
    const p = this.pizza;
    if (!p) return;
    const g = this.gruppo.position;
    p.gruppo.position.set(g.x, g.y + SP + 0.0008, g.z);
  }

  aggiorna(dt) {
    this._misuraLogo();
    this._allinea();
    this.t += dt;
    const g = this.gruppo.position, posto = this.posto;
    if (this.stato === 'pieno') {
      const p = this.pizza;
      if (p.entra < 1) this._entra(p, dt);
      else this._porta();
      if (this.t >= p.attesa && p.entra >= 1) this._vai('tira');
    } else if (this.stato === 'tira') {
      const k = Math.min(1, this.t / T_TIRA);
      g.x = posto.x + TIRA * morbido(k);
      this._porta();
      if (k >= 1) this._vai('chiude');
    } else if (this.stato === 'chiude') {
      const k = Math.min(1, this.t / T_CHIUDE);
      // parte piano e arriva di schianto, come un coperchio che cade
      this._apri(APERTO * (1 - k ** 2.2));
      this._porta();
      if (k >= 1) this._vai('parte');
    } else if (this.stato === 'parte') {
      const k = Math.min(1, this.t / T_PARTE);
      // scivola via dalla pila, e passato il bordo del banco scende dietro: non lo si vede più
      g.x = posto.x + TIRA + 0.78 * k * k;
      const sceso = limita((k - 0.62) / 0.38, 0, 1);
      g.y = posto.y + 0.012 * Math.sin(Math.min(1, k / 0.5) * Math.PI) - 0.85 * sceso * sceso;
      this._porta();
      if (k >= 1) {
        const p = this.pizza;
        this.pizza = null;
        this.gruppo.visible = false;
        p.alFine();
        this._vai('arriva');
        this._apri(APERTO);
      }
    } else if (this.stato === 'arriva') {
      const k = Math.min(1, this.t / T_ARRIVA);
      this.gruppo.visible = true;
      // sale da dietro il banco, poi scivola sulla pila e si posa
      const su = morbido(limita(k / 0.42, 0, 1));
      const qua = limita((k - 0.3) / 0.7, 0, 1);
      g.x = posto.x + 0.56 * (1 - qua) ** 3 + 0.0001;
      g.y = posto.y - 0.6 * (1 - su) + 0.014 * (1 - morbido(limita((k - 0.8) / 0.2, 0, 1)));
      g.z = posto.z;
      if (k >= 1) {
        g.copy(posto);
        this._vai('aperto');
        if (this.coda.length) this._accogli(this.coda.shift());
      }
    }
  }

  _vai(stato) {
    this.stato = stato;
    this.t = 0;
  }

  /** Se la fotografia del cartone non è arrivata, il magazzino ripiega su un colore: lo si segue. */
  _allinea() {
    const o = this._origine;
    if (!o) return;
    const m = this.materiale;
    if (m.map === o.map && m.normalMap === o.normalMap && m.roughnessMap === o.roughnessMap) return;
    m.map = o.map;
    m.normalMap = o.normalMap;
    m.roughnessMap = o.roughnessMap;
    m.aoMap = o.aoMap;
    m.roughness = o.roughness;
    m.color.copy(o.color).multiplyScalar(TINTA);
    m.needsUpdate = true;
  }

  butta() {
    this.gruppo.removeFromParent();
    this.fondo.geometry.dispose();
    this.coperchio.geometry.dispose();
    this.materiale.dispose(); // le fotografie restano al magazzino
    if (this.marchio) {
      this.marchio.geometry.dispose();
      this.marchio.material.dispose();
    }
    this.pizza = null;
    this.coda.length = 0;
  }
}
