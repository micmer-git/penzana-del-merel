// Mani in pasta — il magazzino: superfici, oggetti, luce e mani fotografati dal vero.
// I file li prepara scripts/materiali-mani.mjs e stanno in public/mani-in-pasta/.
// Sul telefono si prendono le mappe piccole: ogni occhio ha pochi pixel e la
// memoria della scheda grafica è poca.
//
// Le superfici hanno le UV in metri: una parete larga quattro metri usa quattro
// metri di fotografia, e la ripetizione la decide `metri` dell'elenco.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

/** Colori di riserva, se una fotografia non arriva. */
const RISERVA = {
  mattoni: 0x8a4a34, intonaco: 0xd9cdb8, cotto: 0xb9774d, volta: 0x5a3324, pavimento: 0x8a5a3c,
  legno: 0xc79a62, legnoScuro: 0x5a3a24, corteccia: 0x4a3626, brace: 0x1a1512, tovaglia: 0xb8322a,
  banco: 0x3a3d40, cartone: 0xc9a56a,
};

export class Magazzino {
  constructor(base, renderer, { piccola = false } = {}) {
    this.base = base;
    this.renderer = renderer;
    this.piccola = piccola;
    this.elenco = { superfici: {}, oggetti: {} };
    this.fatti = 0;
    this.totale = 0;
    this._attese = [];
    this._caricaTrame = new THREE.TextureLoader();
    this._caricaGltf = new GLTFLoader();
    this._aniso = Math.min(piccola ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    this._mappe = {};
    this._buttare = [];
  }

  async apri() {
    try {
      const r = await fetch(`${this.base}materiali/elenco.json`);
      if (r.ok) this.elenco = await r.json();
    } catch { /* senza elenco restano i colori di riserva */ }
    return this;
  }

  /** Tiene il conto di quello che deve ancora arrivare. */
  _segna(promessa, cosa) {
    this.totale++;
    const p = promessa.then(
      (v) => { this.fatti++; return v; },
      (e) => { this.fatti++; console.warn(`Mani in pasta: ${cosa} non arriva`, e?.message || e); return null; },
    );
    this._attese.push(p);
    return p;
  }

  /** Si risolve quando tutto quello che è stato chiesto finora è arrivato (o ha rinunciato). */
  async tutto() {
    let n = -1;
    while (n !== this._attese.length) {
      n = this._attese.length;
      await Promise.all(this._attese);
    }
  }

  _trama(via, { colore = false, ripeti = true } = {}) {
    let fine;
    const attesa = new Promise((ok, no) => { fine = { ok, no }; });
    // le copie (stessa immagine, altra ripetizione) vanno avvisate quando l'immagine arriva,
    // o three non le manda mai alla scheda grafica
    const t = this._caricaTrame.load(via, () => {
      for (const c of t.copieMani) c.needsUpdate = true;
      fine.ok(t);
    }, undefined, () => fine.no(new Error(via)));
    t.copieMani = []; // non in userData: clone() lo copierebbe passando da JSON
    if (colore) t.colorSpace = THREE.SRGBColorSpace;
    if (ripeti) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this._aniso;
    this._buttare.push(t);
    return { trama: t, attesa };
  }

  /** Le tre mappe di una superficie, caricate una volta sola. */
  _superficie(nome) {
    if (this._mappe[nome]) return this._mappe[nome];
    const voce = this.elenco.superfici[nome];
    if (!voce) return (this._mappe[nome] = null);
    const coda = (k) => (this.piccola && voce.piccole?.[k] ? '-p' : '');
    const cartella = `${this.base}materiali/${nome}/`;
    const colore = this._trama(`${cartella}colore${coda('colore')}.webp`, { colore: true });
    const normale = this._trama(`${cartella}normale${coda('normale')}.jpg`);
    const arm = this._trama(`${cartella}arm${coda('arm')}.webp`);
    const m = { metri: voce.metri, colore: colore.trama, normale: normale.trama, arm: arm.trama, usi: [] };
    this._segna(colore.attesa, `il colore di ${nome}`).then((t) => {
      if (t) return;
      for (const mat of m.usi) { mat.map = null; mat.color.setHex(RISERVA[nome] ?? 0x888888); mat.needsUpdate = true; }
    });
    this._segna(normale.attesa, `il rilievo di ${nome}`).then((t) => {
      if (t) return;
      for (const mat of m.usi) { mat.normalMap = null; mat.needsUpdate = true; }
    });
    this._segna(arm.attesa, `il lucido di ${nome}`).then((t) => {
      if (t) return;
      for (const mat of m.usi) { mat.aoMap = mat.roughnessMap = null; mat.roughness = 0.8; mat.needsUpdate = true; }
    });
    return (this._mappe[nome] = m);
  }

  /**
   * Un materiale fatto con una superficie fotografata. `scala` ingrandisce la
   * fotografia (2 = il doppio più grande); il resto va dritto al materiale.
   */
  superficie(nome, { scala = 1, giro = 0, rilievo = 1, ...resto } = {}) {
    const m = this._superficie(nome);
    if (!m) return new THREE.MeshStandardMaterial({ color: RISERVA[nome] ?? 0x888888, roughness: 0.85, ...resto });
    const una = (t) => {
      const c = t.clone(); // stessa immagine, altra ripetizione: la memoria non raddoppia
      c.repeat.setScalar(1 / (m.metri * scala));
      c.rotation = giro;
      t.copieMani.push(c);
      if (t.image) c.needsUpdate = true;
      return c;
    };
    const mat = new THREE.MeshStandardMaterial({
      map: una(m.colore),
      normalMap: una(m.normale),
      aoMap: una(m.arm),
      roughnessMap: una(m.arm),
      roughness: 1,
      metalness: 0,
      ...resto,
    });
    mat.normalScale.setScalar(rilievo);
    m.usi.push(mat);
    return mat;
  }

  /** Un oggetto fotografato: torna il gruppo, già pronto a fare e prendere ombra. */
  oggetto(nome) {
    const voce = this.elenco.oggetti[nome];
    if (!voce) return Promise.resolve(null);
    const via = `${this.base}oggetti/${nome}/${nome}${this.piccola ? '-p' : ''}.gltf`;
    return this._segna(this._caricaGltf.loadAsync(via), `l’oggetto ${nome}`).then((gltf) => {
      if (!gltf) return null;
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        const mat = o.material;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          if (mat[k]) mat[k].anisotropy = this._aniso;
        }
        // il vetro «vero» di three ridisegna la scena una volta in più per occhio: qui basta un vetro semplice
        if (mat.transmission > 0 || mat.transparent) {
          o.material = new THREE.MeshStandardMaterial({
            color: mat.color, map: mat.map, roughness: 0.08, metalness: 0, transparent: true,
            opacity: mat.transmission > 0 ? 0.42 : Math.min(0.6, mat.opacity), depthWrite: false, side: THREE.FrontSide,
            emissive: mat.emissive, emissiveMap: mat.emissiveMap, emissiveIntensity: mat.emissiveIntensity,
          });
          o.castShadow = false;
          mat.dispose();
        } else if (mat.side === THREE.DoubleSide && !/bowl|pot|lamp|jug/.test(mat.name)) {
          mat.side = THREE.FrontSide;
        }
      });
      return gltf.scene;
    });
  }

  /** La luce d'ambiente: una fotografia a 360° di una stanza col camino. */
  ambiente() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    return this._segna(new RGBELoader().loadAsync(`${this.base}luce/ambiente.hdr`), 'la luce d’ambiente').then((hdr) => {
      if (!hdr) { pmrem.dispose(); return null; }
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const t = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      pmrem.dispose();
      this._buttare.push(t);
      return t;
    });
  }

  /** La mano con le ossa: 'sinistra' | 'destra'. */
  mano(lato) {
    return this._segna(this._caricaGltf.loadAsync(`${this.base}mani/${lato}.glb`), `la mano ${lato}`).then((g) => (g ? g.scene : null));
  }

  /** Una fotografia qualsiasi (la pizza cotta, le mozzarelle). */
  foto(via, opzioni) {
    const { trama, attesa } = this._trama(`${this.base}${via}`, { ripeti: false, ...opzioni });
    return this._segna(attesa, via).then((t) => (t ? trama : null));
  }

  butta() {
    this._buttare.forEach((t) => t.dispose());
    this._buttare.length = 0;
  }
}

/**
 * UV in metri per una geometria fatta di facce piane (scatole, piani, estrusioni):
 * ogni vertice prende le due coordinate del piano su cui guarda la sua faccia.
 */
export function inMetri(geo, dx = 0, dy = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u + dx;
    uv[i * 2 + 1] = v + dy;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
