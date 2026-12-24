// Mani in pasta — il fuoco del forno: ciocchi, brace, fiamme, scintille e la luce
// che ne esce. Le fiamme scrivono valori oltre il bianco: è il bagliore (visore.js)
// a farle splendere, e la luce che esce dalla bocca fa ombre vere sul banco.

import * as THREE from 'three';
import { telaAlone, telaBrace, trama } from './trame.js';

const RUMORE = /* glsl */ `
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
  }
  float strati(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s;
  }`;

/** Una lingua di fuoco: un piano, disegnato dal rumore che sale. */
function creaFiamma(seme, larga, alta, forza) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, seme: { value: seme }, forza: { value: forza } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float t, seme, forza;
      ${RUMORE}
      void main() {
        float y = vUv.y;
        float x0 = (vUv.x - 0.5) * 2.0;
        // il rumore scorre verso l'alto, e si piega su se stesso
        vec2 q = vec2(x0 * 1.5 + seme * 13.1, y * 2.0 - t * (1.5 + 0.35 * fract(seme * 0.37)));
        float w1 = strati(q * 1.3 + vec2(0.0, -t * 0.5));
        float w2 = strati(q * 2.6 - vec2(w1 * 1.4, t * 1.2));
        // la fiamma ondeggia di più in cima
        float x = x0 + (w1 - 0.5) * 1.25 * y + sin(t * 3.1 + seme * 5.0 + y * 4.0) * 0.07 * y;
        // a goccia: larga in basso, a punta in alto
        float larga = mix(0.66, 0.0, pow(y, 0.8)) + 0.05;
        float corpo = 1.0 - smoothstep(larga * 0.3, larga, abs(x));
        // le lingue: il rumore mangia la cima
        float lingue = smoothstep(0.2 + y * 0.72, 0.56 + y * 0.6, w2 + (1.0 - y) * 0.58);
        float a = corpo * lingue * smoothstep(0.0, 0.07, y) * (1.0 - smoothstep(0.8, 1.0, y));
        // più calda al centro e in basso
        float caldo = a * (1.2 - y * 0.8) * (0.7 + 0.6 * w2);
        vec3 col = mix(vec3(0.85, 0.09, 0.01), vec3(1.0, 0.42, 0.05), smoothstep(0.08, 0.42, caldo));
        col = mix(col, vec3(1.0, 0.8, 0.34), smoothstep(0.42, 0.78, caldo));
        col = mix(col, vec3(1.0, 0.95, 0.78), smoothstep(0.85, 1.12, caldo));
        gl_FragColor = vec4(col * forza, a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larga, alta).translate(0, alta / 2, 0), mat);
  m.renderOrder = 6;
  return m;
}

/** Le scintille: punti che salgono, girano e si spengono. Tutto nel vertice, senza conti in JS. */
function creaScintille(quante = 36) {
  const semi = new Float32Array(quante * 3);
  for (let i = 0; i < quante * 3; i++) semi[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quante * 3), 3));
  geo.setAttribute('seme', new THREE.BufferAttribute(semi, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, punto: { value: 900 } },
    vertexShader: /* glsl */ `
      attribute vec3 seme;
      uniform float t, punto;
      varying float vVita;
      void main() {
        float vita = fract(t * (0.22 + seme.x * 0.3) + seme.y * 7.0);
        float giro = seme.z * 6.283 + t * (1.0 + seme.x * 2.0);
        vec3 p = vec3(
          (seme.x - 0.5) * 0.26 + sin(giro) * 0.05 * vita,
          0.06 + vita * (0.25 + seme.y * 0.28),
          (seme.z - 0.5) * 0.2 + cos(giro * 0.7) * 0.05 * vita);
        vVita = vita;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = punto * (0.0035 + seme.y * 0.004) * (1.0 - vita * 0.6) / -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      precision mediump float;
      varying float vVita;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.1, length(d)) * (1.0 - vVita) * smoothstep(0.0, 0.08, vVita);
        gl_FragColor = vec4(mix(vec3(1.0, 0.75, 0.3), vec3(1.0, 0.25, 0.03), vVita) * 3.0, a);
      }`,
  });
  const punti = new THREE.Points(geo, mat);
  punti.frustumCulled = false;
  punti.renderOrder = 7;
  return punti;
}

/**
 * Un ciocco: storto, con la corteccia fuori e il taglio chiaro in testa. `spacco` > 0 è
 * legna spaccata con l'accetta: resta mezzo tronco (o meno), con la faccia viva del legno.
 */
function creaCiocco(matCorteccia, matTaglio, raggio, lungo, bruciato, spacco = 0) {
  const arco = spacco > 0 ? Math.PI * (1.25 - 0.45 * spacco) : Math.PI * 2;
  const g = new THREE.CylinderGeometry(raggio, raggio * 0.92, lungo, spacco > 0 ? 18 : 26, 8, false, 0, arco);
  const p = g.attributes.position;
  const colori = new Float32Array(p.count * 3);
  const seme = raggio * 733 + lungo * 91;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / lungo + 0.5;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    // nodi e costole della corteccia, e il tronco che non è mai dritto
    const gobba = 1 + 0.09 * Math.sin(a * 3 + y * 5 + seme) + 0.05 * Math.sin(a * 7 - y * 9 + seme * 2) + 0.03 * Math.sin(a * 13 + y * 23);
    p.setX(i, p.getX(i) * gobba + 0.008 * Math.sin(y * 5 + seme));
    p.setZ(i, p.getZ(i) * gobba + 0.005 * Math.sin(y * 7 + seme * 1.7));
    // la sega non taglia in piano: le teste sono un po' sbieche
    if (Math.abs(Math.abs(p.getY(i)) - lungo / 2) < 1e-6) p.setY(i, p.getY(i) + 0.05 * p.getX(i) * Math.sign(p.getY(i)) + 0.004 * Math.sin(a * 5));
    // dalla parte del fuoco il ciocco è carbone
    const nero = 1 - bruciato * Math.min(1, Math.max(0, 1.25 - y * 1.1));
    colori[i * 3] = colori[i * 3 + 1] = colori[i * 3 + 2] = Math.max(0.06, nero);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colori, 3));
  g.computeVertexNormals();
  // le UV del cilindro girano una volta: tre giri di corteccia stanno meglio
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.35, uv.getY(i) * lungo);
  const m = new THREE.Mesh(g, [matCorteccia, matTaglio, matTaglio]);
  m.castShadow = true;
  m.receiveShadow = true;
  if (spacco > 0) {
    // le due facce dello spacco: legno vivo, dal midollo alla corteccia
    for (const lato of [0, arco]) {
      const faccia = new THREE.PlaneGeometry(raggio * 0.99, lungo * 0.985, 1, 4);
      const pf = faccia.attributes.position, cf = new Float32Array(pf.count * 3).fill(1);
      for (let i = 0; i < pf.count; i++) pf.setZ(i, 0.003 * Math.sin(pf.getY(i) * 31 + seme)); // la fibra strappata non è un piano
      faccia.setAttribute('color', new THREE.BufferAttribute(cf, 3));
      faccia.translate(raggio * 0.495, 0, 0);
      faccia.computeVertexNormals();
      const f = new THREE.Mesh(faccia, matTaglio);
      // CylinderGeometry parte da +z e gira verso +x: la faccia va stesa lungo quel raggio
      f.rotation.y = lato - Math.PI / 2;
      f.castShadow = f.receiveShadow = true;
      m.add(f);
    }
  }
  return m;
}

/**
 * Il fuoco, da mettere sul piano del forno. `magazzino` dà la corteccia e la
 * brace fotografate. Torna il gruppo, le luci e `aggiorna(t)`.
 */
export function creaFuoco(magazzino, { ombre = 1024 } = {}) {
  const gruppo = new THREE.Group();

  const corteccia = magazzino.superficie('corteccia', { scala: 0.45, vertexColors: true, roughness: 1 });
  const taglio = magazzino.superficie('legno', { scala: 0.12, vertexColors: true, color: 0xd8b58a, side: THREE.DoubleSide });
  const matBraceCiocchi = corteccia.clone();
  matBraceCiocchi.emissive = new THREE.Color(0xff3a06);
  matBraceCiocchi.emissiveMap = trama(telaBrace(128, 7), [3, 2]);
  matBraceCiocchi.emissiveIntensity = 1.2;
  const ciocchi = [];
  // quelli che bruciano
  for (const [x, z, ry, rz, r, l] of [[0, 0, 0.5, 0.1, 0.045, 0.36], [0.07, -0.1, -0.45, -0.06, 0.04, 0.33], [-0.05, 0.06, 1.4, 0.34, 0.036, 0.3], [0.02, -0.02, 2.3, 0.5, 0.032, 0.28]]) {
    const c = creaCiocco(matBraceCiocchi, matBraceCiocchi, r, l, 0.92);
    c.rotation.set(Math.PI / 2, ry, rz);
    c.position.set(x, r + Math.abs(rz) * 0.16, z);
    gruppo.add(c);
    ciocchi.push(c);
  }
  // la legna di scorta, accanto al fuoco contro la volta di sinistra
  for (const [x, z, ry, r, l, y, spacco, rotola] of [[-0.4, 0.05, 0.5, 0.055, 0.3, 0, 0.5, 2.2], [-0.47, 0.13, 0.62, 0.05, 0.28, 0, 0, 0], [-0.43, 0.09, 0.55, 0.05, 0.27, 0.07, 0.9, 2.6]]) {
    const c = creaCiocco(corteccia, taglio, r, l, 0, spacco);
    c.rotation.set(Math.PI / 2, ry, rotola);
    c.position.set(x, r * (spacco ? 0.55 : 1) + y, z);
    gruppo.add(c);
  }

  // il letto di brace
  const matBrace = magazzino.superficie('brace', {
    scala: 0.5, emissive: 0xff4a0c, emissiveMap: trama(telaBrace(256, 3), [1, 1]), emissiveIntensity: 2.4, roughness: 1,
  });
  const letto = new THREE.Mesh(new THREE.CircleGeometry(0.3, 40).rotateX(-Math.PI / 2), matBrace);
  {
    // un mucchio basso, non un disco piatto
    const p = letto.geometry.attributes.position, uv = letto.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i), p.getZ(i)) / 0.3;
      p.setY(i, 0.028 * (1 - d * d) + (i === 0 ? 0 : 0.004 * Math.sin(i * 2.3)));
      uv.setXY(i, p.getX(i) + 0.5, p.getZ(i) + 0.5);
    }
    letto.geometry.computeVertexNormals();
  }
  letto.position.y = 0.002;
  letto.receiveShadow = true;
  gruppo.add(letto);

  const fiamme = [];
  for (const [x, z, larga, alta, ry, forza] of [
    [0, 0.0, 0.4, 0.46, 0.1, 1.9], [0.09, -0.08, 0.3, 0.36, -0.45, 1.7], [-0.08, 0.06, 0.28, 0.34, 0.8, 1.6],
    [0.03, 0.03, 0.34, 0.52, 1.6, 1.5], [-0.03, -0.05, 0.26, 0.3, -1.1, 1.8], [0.12, 0.05, 0.2, 0.24, 0.4, 1.5],
  ]) {
    const f = creaFiamma(fiamme.length + 1.37, larga, alta, forza);
    f.position.set(x, 0.035, z);
    f.rotation.y = ry;
    gruppo.add(f);
    fiamme.push(f);
  }

  const scintille = creaScintille();
  gruppo.add(scintille);

  // l'alone: quello che l'occhio vede attorno a una fiamma
  const alone = new THREE.Sprite(new THREE.SpriteMaterial({
    map: trama(telaAlone(128)), color: 0xff6a1e, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  alone.scale.set(0.95, 0.8, 1);
  alone.position.set(0, 0.17, 0.04);
  alone.renderOrder = 5;
  gruppo.add(alone);

  // la luce dentro la volta: non arriva oltre la bocca
  const luce = new THREE.PointLight(0xff7a2c, 1.5, 1.25, 1.6);
  luce.position.set(0.02, 0.2, 0.02);
  gruppo.add(luce);
  // e quella che esce dalla bocca: un fascio, con le ombre
  const faro = new THREE.SpotLight(0xff9448, 9, 3.4, 0.62, 0.75, 1.7);
  faro.position.set(0.1, 0.17, 0.0);
  faro.castShadow = ombre > 0;
  if (ombre > 0) {
    faro.shadow.mapSize.set(ombre, ombre);
    faro.shadow.camera.near = 0.35; // oltre i ciocchi, o il fascio sarebbe solo la loro ombra
    faro.shadow.camera.far = 3.2;
    faro.shadow.bias = -0.0012;
    faro.shadow.normalBias = 0.012;
    faro.shadow.radius = 3;
  }
  gruppo.add(faro, faro.target);

  const base = { luce: luce.intensity, faro: faro.intensity, brace: matBrace.emissiveIntensity, x: faro.position.x, y: faro.position.y };
  function aggiorna(t) {
    for (const f of fiamme) f.material.uniforms.t.value = t;
    scintille.material.uniforms.t.value = t;
    const guizzo = 0.8 + 0.12 * Math.sin(t * 9.1) + 0.09 * Math.sin(t * 23.7 + 1.3) + 0.06 * Math.sin(t * 41.3) + 0.05 * Math.sin(t * 3.3);
    luce.intensity = base.luce * guizzo;
    faro.intensity = base.faro * (0.86 + 0.5 * (guizzo - 0.8));
    // il fuoco si sposta: le ombre sul banco ballano appena
    faro.position.x = base.x + 0.018 * Math.sin(t * 7.3) + 0.01 * Math.sin(t * 17.1);
    faro.position.y = base.y + 0.012 * Math.sin(t * 11.7 + 0.6);
    matBrace.emissiveIntensity = base.brace * (0.75 + 0.4 * guizzo);
    matBraceCiocchi.emissiveIntensity = 0.8 + 0.7 * guizzo;
    alone.material.opacity = 0.4 + 0.2 * guizzo;
  }

  return { gruppo, luce, faro, scintille, aggiorna, ciocchi };
}
