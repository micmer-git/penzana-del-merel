// Mani in pasta — la pizza che si vede: un disco che si deforma con l'impasto,
// una tela sopra dove finisce il pomodoro, i pezzi appoggiati, e il colore della cottura.
// Le regole stanno in logica.js; qui si disegna soltanto.

import * as THREE from 'three';
import {
  creaImpasto, creaSugo, raggioVerso, raggioMedio, progressoStesa, versa, livelloCottura,
  R_INIZIO, R_GRIGLIA, SETTORI,
} from './logica.js';
import { telaImpasto, creaRumore } from './trame.js';
import { creaPezzo, cuociPezzo, buttaPezzo } from './pezzi.js';

const ANELLI = 12;
const SPICCHI = 48;
const TELA = 512;
const TAU = Math.PI * 2;

const scalino = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let _telaBase = null;

export class Pizza {
  constructor() {
    this.gruppo = new THREE.Group();
    this.caso = creaRumore(5).caso;
    this.impasto = creaImpasto();
    this.sugo = creaSugo();
    this.pezzi = []; // { tipo, x, z, mesh }
    this.cottura = 0; // secondi di forno
    this._sporca = true;

    // la tela: sotto l'impasto, sopra il sugo, sopra ancora la cottura
    _telaBase ||= telaImpasto(TELA);
    this.telaSugo = document.createElement('canvas');
    this.telaSugo.width = this.telaSugo.height = TELA;
    this.ctxSugo = this.telaSugo.getContext('2d');
    this.tela = document.createElement('canvas');
    this.tela.width = this.tela.height = TELA;
    this.ctx = this.tela.getContext('2d');
    this.trama = new THREE.CanvasTexture(this.tela);
    this.trama.colorSpace = THREE.SRGBColorSpace;
    this.trama.flipY = false; // così il pixel (x, y) della tela è il punto (x, z) della pizza
    this.trama.anisotropy = 4;
    this.macchie = null;

    const nv = 1 + ANELLI * SPICCHI + SPICCHI;
    this.pos = new Float32Array(nv * 3);
    this.uv = new Float32Array(nv * 2);
    const indici = [];
    const v = (i, j) => 1 + (i - 1) * SPICCHI + (j % SPICCHI);
    for (let j = 0; j < SPICCHI; j++) indici.push(0, v(1, j + 1), v(1, j));
    for (let i = 1; i <= ANELLI; i++)
      for (let j = 0; j < SPICCHI; j++) {
        const a = v(i, j), b = v(i, j + 1);
        const c = i < ANELLI ? v(i + 1, j) : 1 + ANELLI * SPICCHI + j;
        const d = i < ANELLI ? v(i + 1, j + 1) : 1 + ANELLI * SPICCHI + ((j + 1) % SPICCHI);
        indici.push(a, b, c, b, d, c);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    geo.setIndex(indici);
    this.materiale = new THREE.MeshStandardMaterial({ map: this.trama, roughness: 0.84 });
    this.disco = new THREE.Mesh(geo, this.materiale);
    this.disco.frustumCulled = false;
    this.gruppo.add(this.disco);

    this.aggiornaForma();
    this.ridisegna();
  }

  /** Altezza del cornicione adesso: cresce stendendo e gonfia cuocendo. */
  get _bordo() {
    return 0.009 * progressoStesa(this.impasto) + 0.015 * Math.min(1, livelloCottura(this.cottura));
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

  aggiornaForma() {
    const { pos, uv } = this;
    pos[0] = 0; pos[1] = this._profilo(0); pos[2] = 0;
    uv[0] = 0.5; uv[1] = 0.5;
    for (let j = 0; j < SPICCHI; j++) {
      const ang = (j / SPICCHI) * TAU;
      const r = raggioVerso(this.impasto, ang);
      const c = Math.cos(ang), s = Math.sin(ang);
      for (let i = 1; i <= ANELLI; i++) {
        const f = i / ANELLI;
        const k = (1 + (i - 1) * SPICCHI + j);
        pos[k * 3] = c * r * f;
        pos[k * 3 + 1] = this._profilo(f);
        pos[k * 3 + 2] = s * r * f;
        uv[k * 2] = 0.5 + (c * r * f) / (2 * R_GRIGLIA);
        uv[k * 2 + 1] = 0.5 + (s * r * f) / (2 * R_GRIGLIA);
      }
      const k = 1 + ANELLI * SPICCHI + j; // l'orlo che chiude sul banco
      pos[k * 3] = c * r * 0.985;
      pos[k * 3 + 1] = 0;
      pos[k * 3 + 2] = s * r * 0.985;
      uv[k * 2] = 0.5 + (c * r) / (2 * R_GRIGLIA);
      uv[k * 2 + 1] = 0.5 + (s * r) / (2 * R_GRIGLIA);
    }
    const g = this.disco.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
    g.computeVertexNormals();
  }

  _px(m) {
    return (0.5 + m / (2 * R_GRIGLIA)) * TELA;
  }

  /** Una mestolata in (x, z): segna la griglia delle regole e sporca la tela. */
  versaSugo(x, z, raggio = 0.03) {
    const nuove = versa(this.sugo, x, z, raggio);
    const ctx = this.ctxSugo;
    const cx = this._px(x), cy = this._px(z);
    const rp = (raggio / (2 * R_GRIGLIA)) * TELA * 1.12;
    const g = ctx.createRadialGradient(cx, cy, rp * 0.15, cx, cy, rp);
    g.addColorStop(0, 'rgba(186,38,22,0.55)');
    g.addColorStop(0.7, 'rgba(176,32,18,0.42)');
    g.addColorStop(1, 'rgba(170,30,16,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rp, 0, TAU);
    ctx.fill();
    // polpa e semi: il pelato non è una vernice
    for (let i = 0; i < 3; i++) {
      const a = this.caso() * TAU, d = this.caso() * rp * 0.7;
      ctx.fillStyle = this.caso() > 0.5 ? 'rgba(122,18,10,0.35)' : 'rgba(226,84,48,0.35)';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.5 + this.caso() * 3.5, 0, TAU);
      ctx.fill();
    }
    this._sporca = true;
    return nuove;
  }

  /** Appoggia un pezzo in (x, z). */
  aggiungi(tipo, x, z, mesh = null) {
    const m = mesh || creaPezzo(tipo);
    m.position.set(x, this.altezzaIn(x, z) - 0.002, z);
    this.gruppo.add(m);
    this.pezzi.push({ tipo, x, z, mesh: m });
    return m;
  }

  /** Porta la cottura a `secondi` di forno e aggiorna quello che si vede. */
  cuoci(secondi) {
    if (!this.macchie) this._preparaMacchie();
    const prima = livelloCottura(this.cottura);
    this.cottura = secondi;
    const ora = livelloCottura(secondi);
    if (Math.abs(ora - prima) < 1e-4 && ora !== 0) return;
    this.aggiornaForma();
    for (const p of this.pezzi) {
      cuociPezzo(p.mesh, ora);
      p.mesh.position.y = this.altezzaIn(p.x, p.z) - 0.002;
    }
    this.materiale.roughness = 0.84 - 0.12 * Math.min(1, ora);
    this._sporca = true;
  }

  /** Le bruciature del cornicione: decise una volta, quando entra nel forno. */
  _preparaMacchie() {
    this.macchie = [];
    for (let i = 0; i < 90; i++) {
      const ang = this.caso() * TAU;
      const sulBordo = i < 70;
      const f = sulBordo ? 0.84 + this.caso() * 0.15 : this.caso() * 0.75;
      const r = raggioVerso(this.impasto, ang) * f;
      this.macchie.push({
        x: this._px(Math.cos(ang) * r),
        y: this._px(Math.sin(ang) * r),
        r: sulBordo ? 2.5 + this.caso() * 6.5 : 1.5 + this.caso() * 3,
        sx: 0.6 + this.caso() * 0.9,
        rot: this.caso() * Math.PI,
        forza: 0.35 + this.caso() * 0.65,
      });
    }
  }

  /** Ricompone la tela. Costa: si chiama solo quando qualcosa è cambiato. */
  ridisegna(forza = false) {
    if (!this._sporca && !forza) return;
    this._sporca = false;
    const ctx = this.ctx;
    const l = livelloCottura(this.cottura);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(_telaBase, 0, 0);
    if (l > 0) {
      // l'impasto che cuoce: crema, oro, bruno
      const oro = Math.min(1, l);
      const R = Math.round(255 - 22 * oro), G = Math.round(255 - 62 * oro), B = Math.round(255 - 122 * oro);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${R},${G},${B})`;
      ctx.fillRect(0, 0, TELA, TELA);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(this.telaSugo, 0, 0);
    if (l > 0 && this.macchie) {
      const quanto = scalino(0.5, 1.05, l) + Math.max(0, l - 1) * 1.2;
      for (const m of this.macchie) {
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.rot);
        ctx.scale(m.sx, 1);
        const rr = m.r * (0.7 + 0.5 * Math.min(1.6, quanto));
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rr);
        const a = Math.min(0.92, m.forza * quanto);
        g.addColorStop(0, `rgba(24,14,8,${a})`);
        g.addColorStop(0.6, `rgba(70,36,14,${a * 0.7})`);
        g.addColorStop(1, 'rgba(110,60,20,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
    if (l > 1) {
      ctx.globalCompositeOperation = 'multiply';
      const b = Math.round(255 - 215 * (l - 1));
      ctx.fillStyle = `rgb(${b},${Math.round(b * 0.94)},${Math.round(b * 0.88)})`;
      ctx.fillRect(0, 0, TELA, TELA);
      ctx.globalCompositeOperation = 'source-over';
    }
    this.trama.needsUpdate = true;
  }

  butta() {
    for (const p of this.pezzi) buttaPezzo(p.mesh);
    this.disco.geometry.dispose();
    this.materiale.dispose();
    this.trama.dispose();
  }
}

export { SETTORI };
