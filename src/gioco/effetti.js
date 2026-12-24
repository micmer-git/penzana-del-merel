// Mani in pasta — quello che sta per aria: la farina che si alza quando la mano batte
// sull'impasto, il vapore di una pizza appena sfornata, il fumo di una che brucia,
// le faville del cotto.
//
// Un solo oggetto disegnato per tutto: quadratini istanziati, girati verso l'occhio
// nel vertice (così nel visore, due inquadrature sulla stessa tela, la misura è in
// metri e non in pixel). Il moto non si calcola in JS: ogni particella nasce con
// posizione, velocità, attrito dell'aria e velocità di regime, e il vertice ne
// ricava dov'è adesso. Qui si scrive solo quando ne nasce una.
//
// I colori sono luce (la tela è a mezzi toni, il tono filmico arriva dopo): la
// farina sotto la lampada vale più di 1, le faville molto di più e fanno bagliore.
// La mescola è «premoltiplicata»: fumo e farina coprono, le faville si sommano,
// nella stessa chiamata di disegno.

import * as THREE from 'three';

/** Numeri per particella nel fascio dei dati. */
const PASSO = 20;
const FARINA = 0, VAPORE = 1, FUMO = 2, FAVILLA = 3;

const VERTICE = /* glsl */ `
  attribute vec4 nascita;  // dove (x, y, z) e quando
  attribute vec4 moto;     // velocità alla nascita, e quanto vive
  attribute vec4 aria;     // attrito, velocità di regime in su (o in giù), misura da piccola, misura da grande
  attribute vec4 tinta;    // colore (luce), opacità al massimo
  attribute vec4 resto;    // seme, tipo, quota sotto cui non scende, quanto sbanda
  uniform float t;
  varying vec2 vUv;
  varying vec4 vTinta;
  varying vec2 vCome;      // seme, tipo

  void main() {
    float eta = t - nascita.w;
    float k = eta / max(moto.w, 1e-3);
    float viva = step(0.0, eta) * step(k, 1.0);
    k = clamp(k, 0.0, 1.0);
    float tipo = resto.y;

    // moto con l'attrito dell'aria: la spinta iniziale si spegne, resta la velocità di regime
    float spento = exp(-aria.x * eta);
    float e = (1.0 - spento) / max(aria.x, 1e-4);
    vec3 p = nascita.xyz + moto.xyz * e;
    p.y += aria.y * (eta - e);
    float s = resto.x * 6.2832;
    p.xz += resto.w * eta * vec2(sin(s * 3.0 + eta * 1.7), cos(s * 5.0 + eta * 1.3));
    p.y = max(p.y, resto.z);

    float favilla = step(2.5, tipo);
    float misura = mix(aria.z, aria.w, sqrt(k)) * viva;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // la nuvola gira piano su se stessa; la favilla si allunga nel verso in cui corre
    float vapore = step(0.5, tipo) * step(tipo, 1.5);
    float farina = 1.0 - step(0.5, tipo);
    float giro = s + eta * (resto.x - 0.5) * 1.4;
    giro = mix(giro, (resto.x - 0.5) * 1.1 + sin(eta * 0.9 + s) * 0.3, vapore);
    giro = mix(giro, (resto.x - 0.5) * 0.6, farina);
    vec2 c = position.xy;
    // il vapore è un filo che sale: più alto che largo, e quasi dritto; la farina è una
    // foschia bassa, più larga che alta, che resta sdraiata sul banco
    vec2 lungo = c * vec2(1.0 - 0.2 * vapore, 1.0 + 0.7 * vapore - 0.45 * farina);
    vec2 girato = vec2(lungo.x * cos(giro) - lungo.y * sin(giro), lungo.x * sin(giro) + lungo.y * cos(giro));
    vec3 corre = moto.xyz * spento + vec3(0.0, aria.y * (1.0 - spento), 0.0);
    vec2 verso = (modelViewMatrix * vec4(corre, 0.0)).xy;
    float passo = length(verso);
    verso = passo > 1e-4 ? verso / passo : vec2(0.0, 1.0);
    vec2 scia = verso * c.x * (1.0 + passo * 3.0) + vec2(-verso.y, verso.x) * c.y;
    mv.xy += mix(girato, scia, favilla) * misura;
    // un passo verso l'occhio: il quadratino non si taglia sul banco da cui nasce
    mv.z += misura * (0.5 - 0.2 * farina) * (1.0 - favilla);
    gl_Position = mix(vec4(2.0, 2.0, 2.0, 1.0), projectionMatrix * mv, viva);

    // entra in fretta ed esce piano; la favilla nasce accesa e si spegne arrossendo
    float entra = tipo < 0.5 ? 0.05 : (tipo < 1.5 ? 0.14 : 0.08);
    float alfa = smoothstep(0.0, entra, k) * (1.0 - smoothstep(tipo < 0.5 ? 0.2 : 0.35, 1.0, k));
    alfa = mix(alfa, 1.0 - k * k, favilla);
    vec3 col = tinta.rgb * mix(vec3(1.0), mix(vec3(1.0), vec3(1.0, 0.34, 0.08), k), favilla);
    vTinta = vec4(col, tinta.a * alfa * viva);
    vUv = c * 2.0;
    vCome = vec2(resto.x, tipo);
  }`;

const FRAMMENTO = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  varying vec4 vTinta;
  varying vec2 vCome;

  float caso(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float rumore(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(caso(i), caso(i + vec2(1.0, 0.0)), f.x), mix(caso(i + vec2(0.0, 1.0)), caso(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    float r = length(vUv);
    if (r >= 1.0 || vTinta.a <= 0.002) discard;
    if (vCome.y > 2.5) {
      // la favilla: un nucleo che abbaglia, senza coprire quello che ha dietro
      float nucleo = pow(1.0 - r, 1.5);
      gl_FragColor = vec4(vTinta.rgb * nucleo * vTinta.a, 0.0);
      return;
    }
    // la nuvola: un batuffolo dal bordo mangiato, mai lo stesso
    vec2 q = vUv + vCome.x * 37.0;
    float n = rumore(q * 1.5) * 0.62 + rumore(q * 3.4 + 11.0) * 0.38;
    // la farina è una polvere: sfuma senza contorno; il vapore e il fumo hanno i loro riccioli
    float mangia = vCome.y < 0.5 ? 0.3 : (vCome.y < 1.5 ? 0.6 : 0.7);
    float corpo = smoothstep(1.0, 0.0, r + (n - 0.5) * mangia);
    corpo *= mix(corpo, 1.0, step(1.5, vCome.y) * 0.6);
    // dentro, la farina è uniforme (una foschia); vapore e fumo hanno pieni e vuoti
    float grana = vCome.y < 0.5 ? 0.9 + 0.3 * n : 0.6 + 0.8 * n;
    float a = clamp(corpo * grana * vTinta.a, 0.0, 1.0);
    gl_FragColor = vec4(vTinta.rgb * a, a);
  }`;

export class Effetti {
  /**
   * @param scena    la scena a cui aggiungersi
   * @param opzioni  `piccola`: è un telefono, la metà delle particelle
   */
  constructor(scena, { piccola = false } = {}) {
    this.scena = scena;
    this.piccola = piccola;
    /** Il tetto: oltre, una nuova prende il posto della più vecchia. */
    this.massimo = piccola ? 130 : 260;
    /** Quanto sono larghe le sorgenti di vapore e fumo: una pizza. */
    this.raggio = 0.1;
    /** I colori, in luce: la farina sotto la lampada calda del banco, il vapore nella penombra. */
    this.colori = {
      farina: [1.5, 1.2, 0.86],
      vapore: [1.0, 0.88, 0.72],
      fumo: [0.085, 0.068, 0.058],
      favilla: [1.0, 0.6, 0.2],
    };
    this.t = 0;
    this._i = 0;
    this._fino = 0; // quando muore l'ultima particella viva
    this._accVapore = 0;
    this._accFumo = 0;
    // quali particelle sono nate e non ancora mandate alla scheda grafica (dalla prima all'ultima)
    this._sporcoDa = -1;
    this._sporcoA = -1;
    this._fetta = { start: 0, count: 0 };

    const dati = new Float32Array(this.massimo * PASSO);
    for (let i = 0; i < this.massimo; i++) dati[i * PASSO + 3] = -1e6; // nate in un passato remoto: già morte
    this._dati = dati;
    const fascio = new THREE.InstancedInterleavedBuffer(dati, PASSO, 1);
    fascio.setUsage(THREE.DynamicDrawUsage);
    this._fascio = fascio;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    ['nascita', 'moto', 'aria', 'tinta', 'resto'].forEach((nome, k) => geo.setAttribute(nome, new THREE.InterleavedBufferAttribute(fascio, 4, k * 4)));
    geo.instanceCount = this.massimo;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTICE,
      fragmentShader: FRAMMENTO,
      uniforms: { t: { value: 0 } },
      transparent: true,
      depthWrite: false,
      // premoltiplicata: colore·alfa + sfondo·(1 − alfa); con alfa 0 e colore acceso è una somma
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.oggetto = new THREE.Mesh(geo, mat);
    this.oggetto.name = 'effetti';
    this.oggetto.frustumCulled = false; // le particelle stanno dove dice il vertice, non la scatola
    this.oggetto.renderOrder = 8; // dopo le fiamme e le scintille del forno
    this.oggetto.visible = false;
    scena.add(this.oggetto);
  }

  /** Scrive una particella al posto della più vecchia. */
  _nasce(x, y, z, vx, vy, vz, vita, attrito, regime, m0, m1, colore, luce, alfa, tipo, suolo, sbanda) {
    const i = this._i, d = this._dati, o = i * PASSO;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.t;
    d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = vita;
    d[o + 8] = attrito; d[o + 9] = regime; d[o + 10] = m0; d[o + 11] = m1;
    d[o + 12] = colore[0] * luce; d[o + 13] = colore[1] * luce; d[o + 14] = colore[2] * luce; d[o + 15] = alfa;
    d[o + 16] = Math.random(); d[o + 17] = tipo; d[o + 18] = suolo; d[o + 19] = sbanda;
    if (this._sporcoDa < 0) this._sporcoDa = this._sporcoA = i;
    else if (i < this._sporcoDa) this._sporcoDa = i; // il giro è ricominciato: si manda dal principio
    else if (i > this._sporcoA) this._sporcoA = i;
    this._i = (i + 1) % this.massimo;
    if (this.t + vita > this._fino) this._fino = this.t + vita;
  }

  /** Una nuvoletta di farina: la mano che batte sull'impasto, la pallina che arriva sul banco. */
  sbuffo(x, y, z, forza = 1) {
    const f = Math.min(2, Math.max(0.15, forza));
    const quante = Math.round((this.piccola ? 7 : 12) + f * (this.piccola ? 5 : 10));
    for (let k = 0; k < quante; k++) {
      // la polvere scappa rasente al banco tutt'intorno, e sale appena
      const a = Math.random() * Math.PI * 2;
      const corsa = (0.1 + 0.38 * Math.random()) * (0.5 + 0.5 * f);
      const cx = Math.cos(a), cz = Math.sin(a);
      const parte = 0.01 + 0.03 * Math.random();
      this._nasce(
        x + cx * parte, y + 0.003 + 0.006 * Math.random(), z + cz * parte,
        cx * corsa, (0.015 + 0.16 * Math.random() * Math.random()) * f, cz * corsa,
        0.8 + 0.7 * Math.random(), 6, -0.04,
        0.035 + 0.03 * Math.random(), (0.1 + 0.07 * Math.random()) * (0.8 + 0.25 * f),
        this.colori.farina, 0.8 + 0.35 * Math.random(), (0.1 + 0.09 * Math.random()) * Math.min(1, 0.55 + 0.45 * f),
        FARINA, y, 0.008,
      );
    }
  }

  /** Vapore che sale da una pizza calda. Va chiamata a ogni fotogramma finché serve; `quanto` 0..1 è la portata. */
  vapore(x, y, z, quanto, dt) {
    if (!(quanto > 0) || !(dt > 0)) return;
    const q = Math.min(1, quanto);
    this._accVapore = Math.min(4, this._accVapore + q * (this.piccola ? 7 : 12) * dt);
    while (this._accVapore >= 1) {
      this._accVapore -= 1;
      const a = Math.random() * Math.PI * 2, r = this.raggio * Math.sqrt(Math.random());
      this._nasce(
        x + Math.cos(a) * r, y + 0.012, z + Math.sin(a) * r,
        (Math.random() - 0.5) * 0.025, 0.03 + 0.05 * Math.random(), (Math.random() - 0.5) * 0.025,
        1.7 + 0.9 * Math.random(), 0.7, 0.06 + 0.04 * Math.random(),
        0.028 + 0.016 * Math.random(), 0.085 + 0.06 * Math.random(),
        this.colori.vapore, 0.8 + 0.4 * Math.random(), (0.14 + 0.11 * Math.random()) * (0.55 + 0.45 * q),
        VAPORE, -1e3, 0.009 + 0.008 * Math.random(),
      );
    }
  }

  /** Fumo scuro di una pizza che brucia nel forno: sale e va verso la bocca. Stesso patto di `vapore`. */
  fumo(x, y, z, quanto, dt) {
    if (!(quanto > 0) || !(dt > 0)) return;
    const q = Math.min(1, quanto);
    this._accFumo = Math.min(4, this._accFumo + q * (this.piccola ? 7 : 12) * dt);
    while (this._accFumo >= 1) {
      this._accFumo -= 1;
      const a = Math.random() * Math.PI * 2, r = this.raggio * Math.sqrt(Math.random());
      // sale piano: sotto la volta resta in vista, e intanto il tiraggio lo porta alla bocca
      this._nasce(
        x + Math.cos(a) * r, y + 0.012, z + Math.sin(a) * r,
        (Math.random() - 0.5) * 0.04, 0.05 + 0.06 * Math.random(), 0.08 + 0.07 * Math.random(),
        2.2 + 1.0 * Math.random(), 0.5, 0.085 + 0.045 * Math.random(),
        0.05 + 0.03 * Math.random(), 0.17 + 0.1 * Math.random(),
        this.colori.fumo, 0.75 + 0.5 * Math.random(), (0.5 + 0.3 * Math.random()) * (0.45 + 0.55 * q),
        FUMO, -1e3, 0.016 + 0.01 * Math.random(),
      );
    }
  }

  /** Uno scoppio di faville: un ciocco che scoppia, la pizza posata sul cotto rovente. */
  faville(x, y, z, n = 6) {
    const quante = Math.max(1, Math.round(this.piccola ? n * 0.6 : n));
    for (let k = 0; k < quante; k++) {
      // a caso nella mezza sfera di sopra
      const a = Math.random() * Math.PI * 2, su = 0.25 + 0.75 * Math.random(), largo = Math.sqrt(1 - su * su);
      const corsa = 0.45 + 1.0 * Math.random();
      this._nasce(
        x, y + 0.004, z,
        Math.cos(a) * largo * corsa, su * corsa, Math.sin(a) * largo * corsa,
        0.4 + 0.55 * Math.random(), 1.7, -2.2,
        0.012 + 0.009 * Math.random(), 0.005,
        this.colori.favilla, 4 + 3 * Math.random(), 1,
        FAVILLA, y - 0.002, 0,
      );
    }
  }

  /** Una volta a fotogramma: fa avanzare il tempo e manda alla scheda grafica le nate. */
  aggiorna(dt) {
    if (dt > 0) this.t += dt;
    this.oggetto.material.uniforms.t.value = this.t;
    this.oggetto.visible = this.t < this._fino;
    if (this._sporcoDa >= 0) {
      // si manda solo la fetta delle nate. Se la fetta di prima non è ancora partita (un
      // fotogramma senza disegno) le due si uniscono: la stessa scatola, niente da buttare.
      const f = this._fascio, fetta = this._fetta;
      let da = this._sporcoDa, a = this._sporcoA;
      const inCoda = f.updateRanges.length > 0;
      if (inCoda) {
        da = Math.min(da, fetta.start / PASSO);
        a = Math.max(a, (fetta.start + fetta.count) / PASSO - 1);
      }
      fetta.start = da * PASSO;
      fetta.count = (a - da + 1) * PASSO;
      if (!inCoda) f.updateRanges.push(fetta);
      f.needsUpdate = true;
      this._sporcoDa = this._sporcoA = -1;
    }
  }

  /** Quante particelle sono vive adesso (per le prove). */
  get vive() {
    let n = 0;
    const d = this._dati;
    for (let i = 0; i < this.massimo; i++) {
      const eta = this.t - d[i * PASSO + 3];
      if (eta >= 0 && eta < d[i * PASSO + 7]) n++;
    }
    return n;
  }

  butta() {
    this.scena.remove(this.oggetto);
    this.oggetto.geometry.dispose();
    this.oggetto.material.dispose();
  }
}
