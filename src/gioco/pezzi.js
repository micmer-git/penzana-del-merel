// Mani in pasta — i condimenti: un pezzo per tipo, lo stesso nella ciotola, fra le
// dita e sulla pizza. L'origine è sotto il pezzo, così si appoggia dove lo metti.

import * as THREE from 'three';
import { telaSalame, trama, creaRumore } from './trame.js';

const caso = creaRumore(7).caso;
let _geo = null;
let _mat = null;

function sgualcita(geometria, quanto) {
  const p = geometria.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (caso() - 0.5) * quanto;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * (1 + (caso() - 0.5) * quanto), p.getZ(i) * k);
  }
  geometria.computeVertexNormals();
  return geometria;
}

/** Un pezzo strappato a mano: gobbe larghe e morbide, non spigoli (il rumore dipende da dove sta il punto, non da quale punto è). */
function grumo(geometria, quanto) {
  const p = geometria.attributes.position;
  const a = caso() * 9, b = caso() * 9, c = caso() * 9;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + quanto * 0.5 * (Math.sin(x * 190 + a) * Math.sin(z * 170 + b) + 0.6 * Math.sin(y * 260 + c) * Math.sin((x + z) * 120 + a));
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geometria.computeVertexNormals();
  return geometria;
}

function risorse() {
  if (_geo) return;
  _geo = {
    mozzarella: [0, 1, 2].map(() => grumo(new THREE.SphereGeometry(0.021, 24, 16), 0.3).translate(0, 0.021, 0)),
    salame: new THREE.CylinderGeometry(0.023, 0.023, 0.003, 22).translate(0, 0.0015, 0),
    tonno: [0, 1, 2].map(() => sgualcita(new THREE.IcosahedronGeometry(0.0095, 1), 0.5).translate(0, 0.008, 0)),
    carciofo: sgualcita(new THREE.ConeGeometry(0.015, 0.042, 7, 2), 0.18).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(0, 0.008, 0),
  };
  const fetta = trama(telaSalame(128));
  _mat = {
    // il fior di latte è umido e un po' traslucido: lucido, con un filo di luce sua nelle ombre
    mozzarella: new THREE.MeshStandardMaterial({ color: 0xf6f1e4, roughness: 0.34, emissive: 0x2a251c, envMapIntensity: 1.2 }),
    salame: [
      new THREE.MeshStandardMaterial({ color: 0x8f2a22, roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ map: fetta, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ map: fetta, roughness: 0.55 }),
    ],
    tonno: new THREE.MeshStandardMaterial({ color: 0xcfa98e, roughness: 0.75 }),
    carciofo: new THREE.MeshStandardMaterial({ color: 0x97a058, roughness: 0.6 }),
  };
}

/** I tipi che il gioco conosce, con il colore di quando è crudo e di quando è cotto. */
export const TIPI = {
  mozzarella: { crudo: 0xfbf7ee, cotto: 0xf7e9bf, bruciato: 0x6e4420, raggio: 0.021 },
  salame: { crudo: 0xffffff, cotto: 0xd9b0a0, bruciato: 0x4a2a22, raggio: 0.023 },
  tonno: { crudo: 0xcfa98e, cotto: 0xb98f6e, bruciato: 0x4a3324, raggio: 0.018 },
  carciofi: { crudo: 0x97a058, cotto: 0x848a3c, bruciato: 0x3a3a1c, raggio: 0.02 },
};

/** Un pezzo nuovo. Ogni pezzo ha il suo materiale, perché cuocendo cambia colore da solo. */
export function creaPezzo(tipo) {
  risorse();
  const scegli = (a) => a[Math.floor(caso() * a.length)];
  let o;
  if (tipo === 'mozzarella') {
    o = new THREE.Mesh(scegli(_geo.mozzarella), _mat.mozzarella.clone());
    o.scale.set(1, 0.5, 1);
  } else if (tipo === 'salame') {
    o = new THREE.Mesh(_geo.salame, _mat.salame.map((m) => m.clone()));
  } else if (tipo === 'tonno') {
    o = new THREE.Group();
    const mat = _mat.tonno.clone();
    for (let i = 0; i < 3; i++) {
      const fiocco = new THREE.Mesh(scegli(_geo.tonno), mat);
      const a = (i / 3) * Math.PI * 2 + caso();
      fiocco.position.set(Math.cos(a) * 0.009, 0, Math.sin(a) * 0.009);
      fiocco.rotation.y = caso() * 6;
      fiocco.scale.set(1.2, 0.7, 1);
      o.add(fiocco);
    }
  } else {
    o = new THREE.Mesh(_geo.carciofo, _mat.carciofo.clone());
  }
  o.rotation.y = caso() * Math.PI * 2;
  o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  o.userData.tipo = tipo;
  o.userData.scalaCruda = o.scale.clone();
  return o;
}

const _c = new THREE.Color();
const _a = new THREE.Color();
const _b = new THREE.Color();

/**
 * Come cambia un pezzo cuocendo: `livello` 0 crudo, 1 giusto, 2 carbone.
 * `fusa` = la pizza disegna da sé la mozzarella sciolta (pizza.js): il pezzo si
 * abbassa e sparisce dentro quella.
 */
export function cuociPezzo(o, livello, fusa = false) {
  const t = TIPI[o.userData.tipo];
  const fino = Math.min(1, livello);
  const oltre = Math.max(0, livello - 1);
  _a.setHex(t.crudo);
  _b.setHex(t.cotto);
  _c.copy(_a).lerp(_b, fino);
  _b.setHex(t.bruciato);
  _c.lerp(_b, oltre);
  const s = o.userData.scalaCruda;
  if (o.userData.tipo === 'mozzarella') {
    // la mozzarella si scioglie: si allarga e si abbassa
    o.scale.set(s.x * (1 + 0.75 * fino), s.y * (1 - (fusa ? 0.9 : 0.62) * fino), s.z * (1 + 0.75 * fino));
    if (fusa) {
      const resta = 1 - Math.min(1, Math.max(0, (livello - 0.25) / 0.45));
      o.visible = resta > 0.02;
      o.material.transparent = true;
      o.material.opacity = resta;
      o.castShadow = resta > 0.5;
    }
  } else {
    o.scale.set(s.x * (1 - 0.06 * fino), s.y, s.z * (1 - 0.06 * fino));
  }
  o.traverse((m) => {
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.color.copy(_c);
  });
}

/** Libera i materiali di un pezzo tolto dalla scena (le geometrie sono condivise). */
export function buttaPezzo(o) {
  o.traverse((m) => {
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
  });
}
