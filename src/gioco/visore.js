// Mani in pasta — come la scena arriva agli occhi.
//  · «schermo»: un'immagine sola, per il telefono in mano o il computer.
//  · «visore»: due immagini affiancate per il visore di cartone. Le lenti del
//    visore ingrandiscono e deformano a cuscino: qui si disegna ogni occhio su una
//    tela a parte e poi lo si schiaccia a barile, così attraverso la lente le
//    righe tornano dritte. È lo stesso conto di Google Cardboard (k1, k2).
//
// In tutti e due i modi la scena si disegna prima su una tela a mezzi toni (i
// valori oltre il bianco restano), con l'antialias. Da lì esce il bagliore del
// fuoco, e un passaggio solo fa lente, tono filmico, vignetta e retino: è quello
// che separa una resa «da gioco» da una fotografia.

import * as THREE from 'three';

/** Le misure di un Cardboard v2, in metri. */
export const CARDBOARD = { traLeLenti: 0.064, lenteSchermo: 0.039, k1: 0.34, k2: 0.55 };
/** Distanza fra gli occhi nella scena. */
const OCCHI = 0.063;
/** Mezza apertura (tangente) di quello che si disegna per ogni occhio: circa 100°. */
const TAN_CAMPO = 1.2;
/** Quanti gradini ha il bagliore: ognuno è la metà del precedente. */
const GRADINI = 5;

/**
 * Quanti millimetri è un pixel CSS su un telefono. Il browser non lo dice:
 * i telefoni stanno fra 0,16 e 0,18, gli iPhone a 0,175. Sbagliare del 6% sposta
 * il centro delle lenti di un paio di millimetri — per questo c'è la regolazione.
 */
export function millimetriPerPixel() {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return iphone ? 0.175 : 0.168;
}

const VERTICE = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Tiene solo quello che splende, e intanto dimezza. */
const SOGLIA = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tela;
  uniform vec2 passo;
  uniform float soglia;
  vec3 prendi(vec2 uv) {
    vec3 c = min(texture2D(tela, uv).rgb, vec3(24.0)); // un pixel impazzito non deve accecare
    float l = max(c.r, max(c.g, c.b));
    return c * smoothstep(soglia, soglia + 0.9, l);
  }
  void main() {
    vec3 c = prendi(vUv + passo * vec2(-1.0, -1.0)) + prendi(vUv + passo * vec2(1.0, -1.0))
           + prendi(vUv + passo * vec2(-1.0, 1.0)) + prendi(vUv + passo * vec2(1.0, 1.0));
    gl_FragColor = vec4(c * 0.25, 1.0);
  }`;

/** Dimezza: quattro prese a cavallo dei pixel, che ne mediano sedici. */
const SCENDI = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tela;
  uniform vec2 passo;
  void main() {
    vec3 c = texture2D(tela, vUv + passo * vec2(-1.0, -1.0)).rgb + texture2D(tela, vUv + passo * vec2(1.0, -1.0)).rgb
           + texture2D(tela, vUv + passo * vec2(-1.0, 1.0)).rgb + texture2D(tela, vUv + passo * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(c * 0.25, 1.0);
  }`;

/** Risale: una tenda 3×3 sul gradino più piccolo, sommata a quello più grande. */
const SALI = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tela;
  uniform vec2 passo;
  uniform float peso;
  void main() {
    vec3 c = texture2D(tela, vUv).rgb * 4.0;
    c += (texture2D(tela, vUv + passo * vec2(-1.0, 0.0)).rgb + texture2D(tela, vUv + passo * vec2(1.0, 0.0)).rgb
        + texture2D(tela, vUv + passo * vec2(0.0, -1.0)).rgb + texture2D(tela, vUv + passo * vec2(0.0, 1.0)).rgb) * 2.0;
    c += texture2D(tela, vUv + passo * vec2(-1.0, -1.0)).rgb + texture2D(tela, vUv + passo * vec2(1.0, -1.0)).rgb
       + texture2D(tela, vUv + passo * vec2(-1.0, 1.0)).rgb + texture2D(tela, vUv + passo * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(c * (peso / 16.0), 1.0);
  }`;

/** L'ultimo passaggio: lente, bagliore, esposizione, tono filmico, vignetta, retino. */
const USCITA = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tela, alone;
  uniform vec4 zona;      // dove sta questo occhio nella tela: x0, y0, larghezza, altezza (0..1)
  uniform vec2 centro;    // l'asse della lente, in 0..1 della metà schermo
  uniform vec2 metri;     // misura della metà schermo divisa per la distanza lente-schermo
  uniform float k1, k2, tanCampo, lente, esposizione, quantoAlone, vignetta, tempo;

  // ACES «Hill»: la stessa curva del tono filmico di three
  vec3 RRTAndODTFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }
  vec3 filmico(vec3 c) {
    const mat3 ingresso = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 uscita = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    c *= esposizione / 0.6;
    c = ingresso * c;
    c = RRTAndODTFit(c);
    c = uscita * c;
    return clamp(c, 0.0, 1.0);
  }
  float caso(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    vec2 uv = vUv;
    float bordo = 1.0;
    float r2 = 0.0;
    if (lente > 0.5) {
      vec2 d = (vUv - centro) * metri;             // tangente dell'angolo, prima della lente
      r2 = dot(d, d);
      vec2 p = d * (1.0 + k1 * r2 + k2 * r2 * r2); // e dopo: è lì che l'occhio guarda
      uv = p / tanCampo * 0.5 + 0.5;
      vec2 b = smoothstep(vec2(0.0), vec2(0.035), uv) * smoothstep(vec2(0.0), vec2(0.035), 1.0 - uv);
      bordo = b.x * b.y;
    } else {
      vec2 d = vUv - 0.5;
      r2 = dot(d, d) * 2.2;
    }
    uv = clamp(uv, 0.001, 0.999);
    vec2 q = zona.xy + uv * zona.zw;
    vec3 c = texture2D(tela, q).rgb + texture2D(alone, q).rgb * quantoAlone;
    c *= mix(1.0, 1.0 - vignetta, smoothstep(0.12, 1.1, r2));
    c = filmico(c) * bordo;
    // da lineare a sRGB
    c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    // il retino: mezzo gradino di rumore toglie le fasce nei bui
    c += (caso(gl_FragCoord.xy + tempo) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
  }`;

export class Visore {
  constructor(renderer, testa, { tetto = 1408 } = {}) {
    this.renderer = renderer;
    /** Il lato più grande che può avere la tela di un occhio: sul telefono meno, che la memoria è poca. */
    this.tetto = tetto;
    this.testa = testa; // il gruppo che porta le telecamere
    this.modo = 'schermo';
    this.lenti = true;
    this.regolazione = 0; // millimetri in più o in meno fra i centri delle due immagini
    this.w = 1;
    this.h = 1;
    /** Quanto è fitta la tela rispetto a quella «giusta» (1 = un pixel di scena per pixel di schermo al centro). */
    this.qualita = 1;
    this.campioni = 4;
    this.conAlone = true;
    this.esposizione = 1.0;
    this.quantoAlone = 0.06;
    /** Chiamata quando il telefono non regge: (gradino) => void. Il resto del gioco alleggerisce il suo. */
    this.alCalo = null;
    this.gradino = 0;

    this.mono = new THREE.PerspectiveCamera(64, 1, 0.03, 30);
    this.sx = new THREE.PerspectiveCamera(90, 1, 0.03, 30);
    this.dx = new THREE.PerspectiveCamera(90, 1, 0.03, 30);
    this.sx.position.x = -OCCHI / 2;
    this.dx.position.x = OCCHI / 2;
    testa.add(this.mono, this.sx, this.dx);

    const caps = renderer.capabilities;
    this._mezziToni = caps.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'));
    this._tela = null;
    this._gradini = [];
    const mat = (frammento, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERTICE, fragmentShader: frammento, depthTest: false, depthWrite: false, uniforms });
    this._mat = {
      soglia: mat(SOGLIA, { tela: { value: null }, passo: { value: new THREE.Vector2() }, soglia: { value: 1.15 } }),
      scendi: mat(SCENDI, { tela: { value: null }, passo: { value: new THREE.Vector2() } }),
      sali: mat(SALI, { tela: { value: null }, passo: { value: new THREE.Vector2() }, peso: { value: 1 } }),
      uscita: mat(USCITA, {
        tela: { value: null }, alone: { value: null },
        zona: { value: new THREE.Vector4(0, 0, 1, 1) },
        centro: { value: new THREE.Vector2(0.5, 0.5) },
        metri: { value: new THREE.Vector2(1, 1) },
        k1: { value: CARDBOARD.k1 }, k2: { value: CARDBOARD.k2 }, tanCampo: { value: TAN_CAMPO },
        lente: { value: 0 }, esposizione: { value: 1 }, quantoAlone: { value: 0 }, vignetta: { value: 0.35 }, tempo: { value: 0 },
      }),
    };
    this._mat.sali.blending = THREE.AdditiveBlending;
    this._mat.sali.transparent = true;
    this._quadro = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._mat.uscita);
    this._quadro.frustumCulled = false;
    this._scenaQuadro = new THREE.Scene();
    this._scenaQuadro.add(this._quadro);
    this._camQuadro = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._nero = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this._nero.needsUpdate = true;
    this._tempi = [];
    this._lenti = 0;
    this._dopoCalo = 0;
    this._inutile = false;
    this._t = 0;
  }

  /** La telecamera da usare per i conti (raggi del mouse, distanze). */
  get telecamera() {
    return this.modo === 'visore' ? this.sx : this.mono;
  }

  ridimensiona(w, h) {
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this._calcola();
  }

  imposta({ modo = this.modo, lenti = this.lenti, regolazione = this.regolazione } = {}) {
    this.modo = modo;
    this.lenti = lenti;
    this.regolazione = regolazione;
    this._calcola();
  }

  _calcola() {
    const { w, h } = this;
    this.mono.aspect = w / h;
    // in verticale serve più campo, o il banco esce dai lati
    this.mono.fov = w >= h ? 62 : 84;
    this.mono.updateProjectionMatrix();

    const mm = millimetriPerPixel();
    const mezzaLarga = ((w / 2) * mm) / 1000; // metri
    const alta = (h * mm) / 1000;
    const tra = CARDBOARD.traLeLenti + this.regolazione / 1000;
    // l'asse della lente dentro la metà schermo di ogni occhio (0..1)
    this._cxSx = 1 - tra / 2 / mezzaLarga;
    this._metri = [mezzaLarga / CARDBOARD.lenteSchermo, alta / CARDBOARD.lenteSchermo];

    if (this.lenti) {
      const fov = (2 * Math.atan(TAN_CAMPO) * 180) / Math.PI;
      for (const c of [this.sx, this.dx]) {
        c.fov = fov;
        c.aspect = 1;
        c.clearViewOffset();
        c.updateProjectionMatrix();
      }
    } else {
      // senza correzione: un tronco di piramide storto, col centro sull'asse della lente
      const su = alta / 2 / CARDBOARD.lenteSchermo;
      for (const [c, cx] of [[this.sx, this._cxSx], [this.dx, 1 - this._cxSx]]) {
        const vicino = c.near;
        const sin = -cx * this._metri[0], des = (1 - cx) * this._metri[0];
        c.projectionMatrix.makePerspective(sin * vicino, des * vicino, su * vicino, -su * vicino, vicino, c.far);
        c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      }
    }
  }

  /** Quanto deve essere grande la tela della scena, in pixel: [larga, alta, lato di un occhio]. */
  _misure() {
    const pr = this.renderer.getPixelRatio();
    const W = Math.round(this.w * pr), H = Math.round(this.h * pr);
    const max = Math.min(4096, this.renderer.capabilities.maxTextureSize);
    if (this.modo !== 'visore' || !this.lenti) {
      const k = Math.min(1, this.qualita, max / Math.max(W, H));
      return [Math.max(2, Math.round(W * k)), Math.max(2, Math.round(H * k)), 0];
    }
    // la metà schermo mostra metri/(2·tanCampo) della tela di un occhio: perché al centro
    // della lente, dove si guarda, ci sia un pixel di tela per pixel di schermo, la tela
    // deve essere larga mezzo schermo diviso quella frazione. Ai bordi la lente stringe,
    // e lì la tela è più fitta del necessario: per questo si parte un filo sotto.
    const giusto = (W / 2) * (2 * TAN_CAMPO) / this._metri[0] * 0.94;
    const lato = Math.round(Math.min(max / 2, this.tetto, Math.max(560, giusto * this.qualita)) / 2) * 2;
    return [lato * 2, lato, lato];
  }

  _tele() {
    const [larga, alta, lato] = this._misure();
    const t = this._tela;
    if (t && t.width === larga && t.height === alta && t.samples === this.campioni) return lato;
    this._buttaTele();
    const tipo = this._mezziToni ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this._tela = new THREE.WebGLRenderTarget(larga, alta, { type: tipo, samples: this.campioni, depthBuffer: true });
    // senza mezzi toni (telefoni vecchi) la tela ha 256 livelli: tenuti in sRGB, che nel
    // buio della cucina ne spende di più, non si vedono le fasce
    if (!this._mezziToni) this._tela.texture.colorSpace = THREE.SRGBColorSpace;
    this._tela.texture.minFilter = this._tela.texture.magFilter = THREE.LinearFilter;
    let w = larga, h = alta;
    for (let i = 0; i < GRADINI; i++) {
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
      const g = new THREE.WebGLRenderTarget(w, h, { type: tipo, depthBuffer: false });
      g.texture.minFilter = g.texture.magFilter = THREE.LinearFilter;
      this._gradini.push(g);
    }
    return lato;
  }

  /**
   * Il telefono si è ripreso la scheda grafica e l'ha ridata (poca memoria, o la scheda
   * del browser in secondo piano): le tele sono da rifare, e si riparte più leggeri,
   * che se è stata la memoria non deve succedere di nuovo.
   */
  ripresa() {
    this._buttaTele();
    if (this.gradino < 3) this.cala(3 - this.gradino);
  }

  _buttaTele() {
    if (this._tela) this._tela.dispose();
    this._gradini.forEach((g) => g.dispose());
    this._gradini.length = 0;
    this._tela = null;
  }

  /**
   * Se il telefono non regge, si scende un gradino alla volta: prima la tela un po'
   * meno fitta, poi meno antialias, poi niente bagliore. A ogni gradino si avvisa
   * il gioco (`alCalo`), che toglie le ombre del fuoco e poi rimpicciolisce quelle
   * della lampada.
   */
  _misura(dt) {
    if (this._t < 3) return; // all'inizio le fotografie stanno ancora salendo sulla scheda grafica
    const t = this._tempi;
    t.push(dt);
    if (t.length < 45) return;
    t.sort((a, b) => a - b);
    const mediana = t[t.length >> 1];
    t.length = 0;
    if (mediana < 0.027 || this._inutile) { this._lenti = 0; return; } // sopra i 37 fotogrammi al secondo va bene così
    // due finestre lente di fila, non una: un singhiozzo non deve costare la qualità
    if (++this._lenti < 2 && mediana < 0.045) return;
    this._lenti = 0;
    // se l'ultimo gradino non ha reso niente, il freno è altrove (il riconoscimento delle
    // mani, il telefono caldo): scendere ancora toglierebbe qualità senza dare fluidità
    if (this._dopoCalo && mediana > this._dopoCalo * 0.93) { this._inutile = true; return; }
    this._dopoCalo = mediana;
    this.cala(mediana > 0.045 ? 2 : 1);
  }

  /**
   * La taratura, prima che chi gioca veda qualcosa: si disegna qualche fotogramma e
   * si aspetta davvero la scheda grafica (leggere un pixel la obbliga a finire). Se
   * il telefono non sta nei 14 ms, si scende subito al gradino che regge.
   */
  tara(scena) {
    const gl = this.renderer.getContext();
    const px = new Uint8Array(4);
    const giro = () => {
      const t = performance.now();
      this.render(scena, 0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return performance.now() - t;
    };
    giro();
    giro(); // i primi due portano le fotografie sulla scheda
    for (let k = 0; k < 5 && this.gradino < 5; k++) {
      const ms = Math.min(giro(), giro());
      if (ms < 14) break;
      this.cala(ms > 40 ? 2 : 1);
    }
    return this.gradino;
  }

  /** Scende di `n` gradini. */
  cala(n = 1) {
    for (let i = 0; i < n && this.gradino < 5; i++) {
      this.gradino++;
      if (this.gradino === 1) this.qualita = 0.82;
      else if (this.gradino === 2) this.campioni = 2;
      else if (this.gradino === 3) this.qualita = 0.68;
      else if (this.gradino === 4) this.conAlone = false;
      else this.qualita = 0.56;
      if (this.alCalo) this.alCalo(this.gradino);
    }
  }

  _passa(materiale, destinazione) {
    const r = this.renderer;
    this._quadro.material = materiale;
    r.setRenderTarget(destinazione);
    r.render(this._scenaQuadro, this._camQuadro);
  }

  _alone() {
    const m = this._mat, g = this._gradini;
    const r = this.renderer;
    const auto = r.autoClear;
    m.soglia.uniforms.tela.value = this._tela.texture;
    m.soglia.uniforms.passo.value.set(0.5 / g[0].width, 0.5 / g[0].height);
    this._passa(m.soglia, g[0]);
    for (let i = 1; i < g.length; i++) {
      m.scendi.uniforms.tela.value = g[i - 1].texture;
      m.scendi.uniforms.passo.value.set(0.5 / g[i].width, 0.5 / g[i].height);
      this._passa(m.scendi, g[i]);
    }
    // si risale sommando: ogni gradino porta con sé quelli più larghi
    r.autoClear = false;
    for (let i = g.length - 1; i > 0; i--) {
      m.sali.uniforms.tela.value = g[i].texture;
      m.sali.uniforms.passo.value.set(1 / g[i].width, 1 / g[i].height);
      m.sali.uniforms.peso.value = 1.0;
      this._passa(m.sali, g[i - 1]);
    }
    r.autoClear = auto;
    return g[0].texture;
  }

  render(scena, dt = 0) {
    const r = this.renderer;
    const { w, h } = this;
    if (dt) {
      this._misura(dt);
      this._t += dt;
    }
    this._tele();
    const tela = this._tela;
    const visore = this.modo === 'visore';
    r.setScissorTest(false);
    // su una tela a parte l'inquadratura è della tela, non del renderer
    if (!visore) {
      tela.viewport.set(0, 0, tela.width, tela.height);
      tela.scissorTest = false;
      r.setRenderTarget(tela);
      r.render(scena, this.mono);
    } else {
      // i due occhi fianco a fianco nella stessa tela: un bagliore solo, un'uscita sola
      const mezza = tela.width / 2;
      tela.scissorTest = true;
      tela.viewport.set(0, 0, mezza, tela.height);
      tela.scissor.set(0, 0, mezza, tela.height);
      r.setRenderTarget(tela);
      r.render(scena, this.sx);
      // le mappe d'ombra sono già fatte per questo fotogramma: il secondo occhio le riusa
      const ombre = r.shadowMap.autoUpdate;
      r.shadowMap.autoUpdate = false;
      tela.viewport.set(mezza, 0, mezza, tela.height);
      tela.scissor.set(mezza, 0, mezza, tela.height);
      r.setRenderTarget(tela);
      r.render(scena, this.dx);
      r.shadowMap.autoUpdate = ombre;
    }

    const alone = this.conAlone ? this._alone() : this._nero;
    const u = this._mat.uscita.uniforms;
    u.tela.value = tela.texture;
    u.alone.value = alone;
    u.esposizione.value = this.esposizione;
    u.quantoAlone.value = this.conAlone ? this.quantoAlone : 0;
    u.tempo.value = (this._t * 60) % 97;
    this._quadro.material = this._mat.uscita;
    r.setRenderTarget(null);
    if (!visore) {
      u.lente.value = 0;
      u.zona.value.set(0, 0, 1, 1);
      r.setViewport(0, 0, w, h);
      r.render(this._scenaQuadro, this._camQuadro);
      return;
    }
    r.setViewport(0, 0, w, h);
    r.clear();
    const mezza = Math.floor(w / 2);
    u.lente.value = this.lenti ? 1 : 0;
    u.metri.value.set(this._metri[0], this._metri[1]);
    r.setScissorTest(true);
    u.zona.value.set(0, 0, 0.5, 1);
    u.centro.value.set(this._cxSx, 0.5);
    r.setViewport(0, 0, mezza, h);
    r.setScissor(0, 0, mezza, h);
    r.render(this._scenaQuadro, this._camQuadro);
    u.zona.value.set(0.5, 0, 0.5, 1);
    u.centro.value.set(1 - this._cxSx, 0.5);
    r.setViewport(mezza, 0, mezza, h);
    r.setScissor(mezza, 0, mezza, h);
    r.render(this._scenaQuadro, this._camQuadro);
    r.setScissorTest(false);
  }

  butta() {
    this._buttaTele();
    this._quadro.geometry.dispose();
    Object.values(this._mat).forEach((m) => m.dispose());
    this._nero.dispose();
  }
}
