// Mani in pasta — come la scena arriva agli occhi.
//  · «schermo»: un'immagine sola, per il telefono in mano o il computer.
//  · «visore»: due immagini affiancate per il visore di cartone. Le lenti del
//    visore ingrandiscono e deformano a cuscino: qui si disegna prima ogni occhio
//    su una tela a parte e poi lo si schiaccia a barile, così attraverso la lente
//    le righe tornano dritte. È lo stesso conto di Google Cardboard (k1, k2).

import * as THREE from 'three';

/** Le misure di un Cardboard v2, in metri. */
export const CARDBOARD = { traLeLenti: 0.064, lenteSchermo: 0.039, k1: 0.34, k2: 0.55 };
/** Distanza fra gli occhi nella scena. */
const OCCHI = 0.063;
/** Mezza apertura (tangente) di quello che si disegna per ogni occhio: circa 100°. */
const TAN_CAMPO = 1.2;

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

const LENTE = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D occhio;
  uniform vec2 centro;   // dove cade l'asse della lente, in 0..1 della metà schermo
  uniform vec2 metri;    // misura della metà schermo divisa per la distanza lente-schermo
  uniform float k1, k2, tanCampo;
  void main() {
    vec2 d = (vUv - centro) * metri;          // tangente dell'angolo, prima della lente
    float r2 = dot(d, d);
    vec2 p = d * (1.0 + k1 * r2 + k2 * r2 * r2); // e dopo: è lì che l'occhio guarda
    vec2 uv = p / tanCampo * 0.5 + 0.5;
    vec2 bordo = smoothstep(vec2(0.0), vec2(0.03), uv) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - uv);
    vec4 c = texture2D(occhio, clamp(uv, 0.0, 1.0));
    gl_FragColor = vec4(c.rgb * bordo.x * bordo.y, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Visore {
  constructor(renderer, testa) {
    this.renderer = renderer;
    this.testa = testa; // il gruppo che porta le telecamere
    this.modo = 'schermo';
    this.lenti = true;
    this.regolazione = 0; // millimetri in più o in meno fra i centri delle due immagini
    this.lato = 1024; // lato della tela di ogni occhio
    this.w = 1;
    this.h = 1;

    this.mono = new THREE.PerspectiveCamera(64, 1, 0.03, 30);
    this.sx = new THREE.PerspectiveCamera(90, 1, 0.03, 30);
    this.dx = new THREE.PerspectiveCamera(90, 1, 0.03, 30);
    this.sx.position.x = -OCCHI / 2;
    this.dx.position.x = OCCHI / 2;
    testa.add(this.mono, this.sx, this.dx);

    this._tele = null;
    this._quadro = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: VERTICE,
        fragmentShader: LENTE,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          occhio: { value: null },
          centro: { value: new THREE.Vector2(0.5, 0.5) },
          metri: { value: new THREE.Vector2(1, 1) },
          k1: { value: CARDBOARD.k1 },
          k2: { value: CARDBOARD.k2 },
          tanCampo: { value: TAN_CAMPO },
        },
      }),
    );
    this._quadro.frustumCulled = false;
    this._scenaQuadro = new THREE.Scene();
    this._scenaQuadro.add(this._quadro);
    this._camQuadro = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._tempi = [];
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

  _tela() {
    const r = this.renderer;
    if (this._tele && this._tele[0].width === this.lato) return this._tele;
    if (this._tele) this._tele.forEach((t) => t.dispose());
    const mezziToni = r.capabilities.isWebGL2 && (r.extensions.has('EXT_color_buffer_half_float') || r.extensions.has('EXT_color_buffer_float'));
    const crea = () => new THREE.WebGLRenderTarget(this.lato, this.lato, {
      type: mezziToni ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 2,
      depthBuffer: true,
    });
    this._tele = [crea(), crea()];
    return this._tele;
  }

  /** Se il telefono non regge, le tele degli occhi si rimpiccioliscono da sole. */
  _misura(dt) {
    const t = this._tempi;
    t.push(dt);
    if (t.length < 90) return;
    const media = t.reduce((a, b) => a + b, 0) / t.length;
    t.length = 0;
    if (media > 0.03 && this.lato > 640) this.lato = Math.round(this.lato * 0.8);
  }

  render(scena, dt = 0) {
    const r = this.renderer;
    const { w, h } = this;
    const pr = r.getPixelRatio();
    if (this.modo !== 'visore') {
      r.setRenderTarget(null);
      r.setScissorTest(false);
      r.setViewport(0, 0, w, h);
      r.render(scena, this.mono);
      return;
    }
    const mezza = Math.floor(w / 2);
    if (!this.lenti) {
      r.setRenderTarget(null);
      r.setScissorTest(true);
      r.setViewport(0, 0, mezza, h);
      r.setScissor(0, 0, mezza, h);
      r.render(scena, this.sx);
      r.setViewport(mezza, 0, mezza, h);
      r.setScissor(mezza, 0, mezza, h);
      r.render(scena, this.dx);
      r.setScissorTest(false);
      return;
    }
    if (dt) this._misura(dt);
    const tele = this._tela();
    r.setScissorTest(false);
    r.setRenderTarget(tele[0]);
    r.render(scena, this.sx);
    r.setRenderTarget(tele[1]);
    r.render(scena, this.dx);
    r.setRenderTarget(null);
    r.setViewport(0, 0, w, h);
    r.clear();
    const u = this._quadro.material.uniforms;
    u.metri.value.set(this._metri[0], this._metri[1]);
    r.setScissorTest(true);
    u.occhio.value = tele[0].texture;
    u.centro.value.set(this._cxSx, 0.5);
    r.setViewport(0, 0, mezza, h);
    r.setScissor(0, 0, mezza, h);
    r.render(this._scenaQuadro, this._camQuadro);
    u.occhio.value = tele[1].texture;
    u.centro.value.set(1 - this._cxSx, 0.5);
    r.setViewport(mezza, 0, mezza, h);
    r.setScissor(mezza, 0, mezza, h);
    r.render(this._scenaQuadro, this._camQuadro);
    r.setScissorTest(false);
    void pr;
  }

  butta() {
    if (this._tele) this._tele.forEach((t) => t.dispose());
    this._quadro.geometry.dispose();
    this._quadro.material.dispose();
  }
}
