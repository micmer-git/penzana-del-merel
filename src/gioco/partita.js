// Mani in pasta — la partita: dalla pallina alla pizza sfornata, una comanda dopo l'altra.
// Qui si incontrano le mani (mani.js), le regole (logica.js), la fisica dei pezzi
// (fisica.js) e le cose della stanza (scena.js). Ogni passo finisce da solo quando
// il lavoro è fatto.
//
// · I condimenti sono corpi veri: stanno ammucchiati nelle ciotole, si pizzicano, si
//   lasciano cadere (o si lanciano), rotolano, si appoggiano l'uno sull'altro, e le
//   dita li spostano. Conta quello che alla fine è fermo sulla pizza.
// · Il pomodoro si prende col mestolo dalla pentola, si versa e si allarga col fondo.
// · Niente attraversa niente: il banco, l'impasto, le ciotole e gli attrezzi sono lo
//   stesso «suolo» per i pezzi, per il mestolo e per le mani.

import * as THREE from 'three';
import {
  BANCO_Y, CENTRO, FORNO, RICETTE, SERVIZIO, COTTURA, LARGO_CORNICIONE,
  stendi, stesaCompleta, progressoStesa, raggioVerso, raggioMedio, votoStesa,
  misuraSugo, votoSugo, sugoIn, SUGO_MINIMO, SUGO_PIENO, MESTOLO_ML, VERSA_ML_S,
  sullaPizza, votoCondimento,
  zPala, riferimentoPala, creaInfornata, passoInfornata, votoCotturaLati, statoCottura,
  votoFinale, fascia,
} from './logica.js';
import { Pizza, preparaPizzaCotta } from './pizza.js';
import { INGREDIENTI, creaPezzo, buttaPezzo } from './ingredienti.js';
import { Mondo, ammucchia } from './fisica.js';
import { POSTI, BOCCA, CIOTOLA, PENTOLA } from './scena.js';
import { TESTI } from './testi.js';
import { creaRumore } from './trame.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const IDENTITA = new THREE.Quaternion();
/** Versando, il cucchiaio si inclina in avanti. */
const Q_VERSA = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.42);
/** Quanti pezzi in più del necessario stanno in ogni ciotola. */
const SCORTA = 3;
/** I bordi del banco: oltre c'è il pavimento, dietro il muro del forno. */
const BANCO = { x: 0.8, dietro: FORNO.boccaZ, davanti: -0.05 };
/** Più forte di così un pezzo non parte dalla mano, qualunque cosa dica la fotocamera. */
const LANCIO_MASSIMO = 2.2;

const scalino = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const limita = (v, a, b) => Math.min(b, Math.max(a, v));
/** Rettangolo con gli angoli tondi; sui browser senza roundRect resta squadrato. */
const tondo = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fill();
};

/** Distanza di un punto dal segmento a–b. */
function dalSegmento(p, a, b) {
  _v.copy(b).sub(a);
  const t = limita(_w.copy(p).sub(a).dot(_v) / _v.lengthSq(), 0, 1);
  return _w.copy(a).addScaledVector(_v, t).distanceTo(p);
}

export class Partita {
  /**
   * @param stanza   quello che torna creaScena()
   * @param mani     la classe Mani
   * @param testa    il gruppo della testa (per l'avviso che segue lo sguardo)
   */
  constructor({ stanza, mani, testa, suoni, lingua = 'it', alFine = () => {}, alPasso = () => {}, magazzino = null }) {
    this.stanza = stanza;
    // la tela della pizza cotta: grande al computer, la metà sul telefono
    this.latoPizza = magazzino && !magazzino.piccola ? 1024 : 512;
    // al computer le ciotole sono piene; sul telefono ogni pezzo è un disegno in più per occhio
    this.pieno = magazzino && !magazzino.piccola ? 9 : 0;
    if (magazzino) preparaPizzaCotta(magazzino.base); // la pizza vera scansionata: arriva mentre si stende
    this.mani = mani;
    this.suoni = suoni;
    this.lingua = TESTI[lingua] ? lingua : 'it';
    this.T = TESTI[this.lingua];
    this.alFine = alFine;
    this.alPasso = alPasso; // lo stesso contenuto della lavagna, per chi gioca sullo schermo
    this.pizza = null;
    this.fase = 'ferma';
    this.animazioni = [];
    this.t = 0;
    this._lavagnaChiave = '';
    this._lavagnaQuando = -1;
    this._fondoLavagna = null;
    this.caso = creaRumore(1961).caso;
    /** Il servizio: quante pizze sono uscite e con che voti. */
    this.servizio = { fatte: 0, somma: 0 };

    // la fisica dei pezzi: il suolo è tutto quello che sta fermo sul banco
    this.ostacoli = [];
    this._pizzaSulBanco = false;
    this.mondo = new Mondo({ suolo: (x, z) => this._suolo(x, z), colla: (x, z) => this._colla(x, z) });
    this.conti = {};
    this.inMano = [null, null];
    mani.suolo = (x, z) => this._suolo(x, z, true); // le mani si fermano sulle stesse cose
    mani.bersagli = [];

    // sotto il pezzo che si tiene in mano, un'ombra dice dove cadrebbe
    this.segni = [0, 1].map(() => {
      const m = stanza.ombra(1, 0.5);
      m.visible = false;
      stanza.scena.add(m);
      return m;
    });

    // l'avviso che segue lo sguardo: «tieni le mani davanti al telefono»
    const tela = document.createElement('canvas');
    tela.width = 768;
    tela.height = 96;
    const ctx = tela.getContext('2d');
    ctx.font = "600 46px Oswald, 'Arial Narrow', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(18,12,8,0.72)';
    tondo(ctx, 4, 4, 760, 88, 44);
    ctx.fillStyle = '#fff3df';
    ctx.fillText(this.T.mani, 384, 50);
    const tr = new THREE.CanvasTexture(tela);
    tr.colorSpace = THREE.SRGBColorSpace;
    this.avviso = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.045),
      new THREE.MeshBasicMaterial({ map: tr, transparent: true, depthTest: false, toneMapped: false }),
    );
    this.avviso.position.set(0, -0.2, -0.7);
    this.avviso.renderOrder = 20;
    this.avviso.visible = false;
    testa.add(this.avviso);
    this._senzaMani = 0;
  }

  // ---------------------------------------------------------------- avvio

  /** Via i pezzi e la pizza della partita prima. */
  _sgombra() {
    const s = this.stanza;
    for (const c of this.mondo.corpi) {
      s.scena.remove(c.dati.mesh);
      buttaPezzo(c.dati.mesh);
    }
    this.mondo.corpi.length = 0;
    if (this.pizza) {
      s.scena.remove(this.pizza.gruppo);
      this.pizza.butta();
      this.pizza = null;
    }
    for (const segno of this.segni) segno.visible = false;
  }

  nuova(idRicetta = 'margherita') {
    const s = this.stanza;
    const voluta = RICETTE[idRicetta] || RICETTE.margherita;
    // solo i condimenti di cui c'è il modello
    this.ricetta = { ...voluta, condimenti: voluta.condimenti.filter((c) => INGREDIENTI[c.tipo]).slice(0, s.ciotole.length) };
    this._sgombra();
    this.pizza = new Pizza({ lato: this.latoPizza });
    this.pizza.gruppo.position.set(CENTRO.x, BANCO_Y + 0.001, CENTRO.z);
    // il buio di contatto sotto l'orlo: senza, l'impasto sembra appoggiato sopra una fotografia
    this.ombraPizza = s.ombra(1, 0.62);
    this.ombraPizza.position.y = 0.0006;
    this.pizza.gruppo.add(this.ombraPizza);
    s.scena.add(this.pizza.gruppo);
    this._pizzaSulBanco = true;
    s.campanello.visible = false;
    s.preparaCiotole(this.ricetta.condimenti);
    this.ostacoli = s.impronte().filter((o) => !o.soloProva);
    this.ricetta.condimenti.forEach((c, i) => this._versaInCiotola(i, c.tipo, Math.max(c.pezzi + SCORTA, this.pieno)));
    this.conti = {};
    this.posati = [];
    this.inMano = [null, null]; // cosa tiene ogni mano
    this.manoMestolo = -1;
    this.mestoloMl = 0;
    this.manoPala = -1;
    this.infornata = null;
    this.voti = null;
    this.nota = null;
    this.animazioni.length = 0;
    this._ultimoMestolo = null;
    this._ultimaCotturaVista = -1;
    this._zPala = CENTRO.z;
    this._xPala = 0;
    this._scivola = 0; // quanto la pizza è già salita sulla pala (0..1)
    this._presaPala = 0;
    this._persa = 0;
    this._copertura = 0;
    this._tMisura = -1;
    this._tRabbocco = 0;
    this._tTonfo = 0;
    this._mestoloTorna = false;
    this._yMano = this._zMano = undefined;
    this._zRif = -0.3;
    this.mani.quotaPuntatore = null;
    s.mestolo.position.copy(s.mestolo.userData.riposoP);
    s.mestolo.quaternion.copy(s.mestolo.userData.riposoQ);
    s.mestolo.userData.sugo.visible = true;
    s.mestolo.userData.sugo.scale.setScalar(1);
    s.colata.visible = false;
    s.pala.position.copy(s.pala.userData.riposoP);
    s.pala.quaternion.copy(s.pala.userData.riposoQ);
    this.suoni.sfrigolio(0);
    this.suoni.cola(0);
    this._vaiA('stendi');
  }

  /** La comanda dopo questa, nell'ordine del servizio. */
  get prossima() {
    const fattibili = SERVIZIO.filter((id) => RICETTE[id] && RICETTE[id].condimenti.every((c) => INGREDIENTI[c.tipo]));
    if (!fattibili.length) return this.ricetta.id;
    return fattibili[(fattibili.indexOf(this.ricetta.id) + 1) % fattibili.length];
  }

  _vaiA(fase) {
    this.fase = fase;
    this.nota = null;
    this._tFase = this.t;
    this._lavagnaChiave = '';
    this.mani.premi = fase === 'stendi'; // col puntatore, la mano sta giù sull'impasto solo mentre si stende
  }

  _anima(durata, passo, fine) {
    this.animazioni.push({ t: 0, durata, passo, fine });
  }

  // ---------------------------------------------------------------- il suolo

  /**
   * Quanto è alto, in (x, z), quello che sta fermo: il banco, le ciotole (col loro
   * cavo), la pentola, gli attrezzi, l'impasto. Per i pezzi il muro del forno è un
   * muro; le mani invece non ci vanno a sbattere (`mani`).
   */
  _suolo(x, z, mani = false) {
    if (z < BANCO.dietro) {
      if (Math.abs(x) < BOCCA.a - 0.01) return FORNO.pianoY; // dentro la bocca: il piano del forno
      return mani ? 0 : BANCO_Y + 2;
    }
    if (x < -BANCO.x || x > BANCO.x || z > BANCO.davanti) return 0; // il pavimento
    let y = BANCO_Y;
    for (const o of this.ostacoli) {
      let h;
      if (o.tondo) {
        const d = Math.hypot(x - o.x, z - o.z);
        if (d >= o.r) continue;
        if (o.ciotola != null) h = this.stanza.altoCiotola(d);
        else if (o.pentola) h = d < o.r - 0.014 ? PENTOLA.pelo : o.alto;
        else h = o.alto;
      } else {
        let dx = x - o.x, dz = z - o.z;
        if (o.giro) {
          const c = Math.cos(o.giro), s = Math.sin(o.giro);
          const lx = dx * c - dz * s;
          dz = dx * s + dz * c;
          dx = lx;
        }
        if (Math.abs(dx) >= o.mx || Math.abs(dz) >= o.mz) continue;
        h = o.alto;
      }
      if (BANCO_Y + h > y) y = BANCO_Y + h;
    }
    if (this._pizzaSulBanco) {
      const g = this.pizza.gruppo.position;
      const px = x - g.x, pz = z - g.z;
      if (px > -0.2 && px < 0.2 && pz > -0.2 && pz < 0.2) {
        // un pezzo affonda nel pomodoro fino quasi all'impasto; la mano ci passa sopra
        const h = g.y + this.pizza.altezzaIn(px, pz, mani ? 1 : 0.3);
        if (h > y) y = h;
      }
    }
    return y;
  }

  /** Quanto trattiene il suolo: il pomodoro è appiccicoso, l'impasto un po'. */
  _colla(x, z) {
    if (!this._pizzaSulBanco) return 0;
    const g = this.pizza.gruppo.position;
    const px = x - g.x, pz = z - g.z;
    if (Math.hypot(px, pz) >= raggioVerso(this.pizza.impasto, Math.atan2(pz, px))) return 0;
    return Math.min(1, 0.3 + (this.pizza._terreno ? sugoIn(this.pizza.sugo, px, pz) / 1.1 : 0));
  }

  // ---------------------------------------------------------------- ogni fotogramma

  aggiorna(t, dt) {
    this.t = t;
    for (let i = this.animazioni.length - 1; i >= 0; i--) {
      const a = this.animazioni[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.durata);
      a.passo(k * k * (3 - 2 * k));
      if (k >= 1) {
        this.animazioni.splice(i, 1);
        a.fine?.();
      }
    }
    if (this.fase === 'ferma') return;
    this[`_${this.fase}`]?.(t, dt);
    this._pezzi(t, dt);
    this.pizza.aggiorna(dt);
    this.ombraPizza.scale.setScalar(raggioMedio(this.pizza.impasto) * 2.32 + 0.012);
    this._faro();
    this._bersagli();
    this._lavagna(t);

    // nessuna mano in vista da un po': lo si dice davanti agli occhi
    if (this.mani.sorgente === 'fotocamera' && !this.mani.inVista && this.fase !== 'fine') this._senzaMani += dt;
    else this._senzaMani = 0;
    this.avviso.visible = this._senzaMani > 2.5;
  }

  /** Una mano ha appena pizzicato vicino a `punto`? (o ci è arrivata già chiusa) */
  _pizzicaVicino(mano, punto, largo = 0.14, stretto = 0.075) {
    if (!mano.visibile) return false;
    const d = typeof punto === 'number' ? punto : mano.pizzico.distanceTo(punto);
    return (mano.evento === 'preso' && d < largo) || (mano.pizzicoAttivo && d < stretto);
  }

  // ---------------------------------------------------------------- 1 · stendi

  _stendi(t, dt) {
    const imp = this.pizza.impasto;
    let cambiato = false;
    for (const mano of this.mani.mani) {
      if (!mano.visibile) continue;
      if (mano.palmo.y - BANCO_Y > 0.17) continue; // la mano è per aria
      // le dita che premono lasciano la fossetta
      if (mano.spinta > 0.0015 && t - (mano._tFossa || 0) > 0.09) {
        mano._tFossa = t;
        const g = mano.visti;
        for (const k of [8, 12, 16]) {
          const x = g[k * 3] - CENTRO.x, z = g[k * 3 + 2] - CENTRO.z;
          if (Math.hypot(x, z) < raggioVerso(imp, Math.atan2(z, x)) - 0.004) this.pizza.premi(x, z, Math.min(1, mano.spinta / 0.01));
        }
      }
      const vel = Math.hypot(mano.velocita.x, mano.velocita.z);
      if (vel < 0.04) continue; // ferma non stende
      if (stendi(imp, mano.palmo.x - CENTRO.x, mano.palmo.z - CENTRO.z, Math.min(vel, 1) * dt) > 0) cambiato = true;
    }
    if (cambiato) {
      this.pizza.sporca();
      if (t - (this._tImpasto || 0) > 0.35) {
        this._tImpasto = t;
        this.suoni.impasto();
      }
    }
    if (stesaCompleta(imp)) {
      this.suoni.passo();
      // una pizza bianca non ha il pomodoro: dalla stesa si passa alle ciotole
      this._vaiA(this.ricetta.bianca ? 'condisci' : 'sugo');
      if (this.ricetta.bianca) this.nota = this.T.bianca;
    }
  }

  // ---------------------------------------------------------------- 2 · pomodoro

  _presaMestolo() {
    const m = this.stanza.mestolo;
    return _w.copy(m.userData.presa).applyQuaternion(m.quaternion).add(m.position);
  }

  /** Dove può scendere la paletta del mestolo: nella pentola si tuffa, sul resto si appoggia. */
  _suoloMestolo(x, z) {
    const d = Math.hypot(x - POSTI.pentola[0], z - POSTI.pentola[1]);
    if (d < PENTOLA.raggio - 0.032) return BANCO_Y + PENTOLA.pelo - 0.02;
    if (d < PENTOLA.raggio + 0.014) return BANCO_Y + PENTOLA.alta + 0.004;
    return this._suolo(x, z, true);
  }

  _sugo(t, dt) {
    const { mestolo, colata } = this.stanza;
    const u = mestolo.userData;
    const mani = this.mani.mani;
    const imp = this.pizza.impasto;
    let cola = 0;
    if (t - this._tMisura > 0.15) {
      this._tMisura = t;
      this._copertura = misuraSugo(this.pizza.sugo, imp).copertura;
    }
    if (this.manoMestolo < 0) {
      if (!this._mestoloTorna) {
        const presa = this._presaMestolo().clone();
        const i = mani.findIndex((mano) => this._pizzicaVicino(mano, presa));
        if (i >= 0) {
          this.manoMestolo = i;
          this.mestoloMl = MESTOLO_ML; // stava nella pentola: esce pieno
          this._ultimoMestolo = null;
          this.suoni.tuffo();
        }
      }
    } else {
      const mano = mani[this.manoMestolo];
      if (mano.visibile) {
        const c = mestolo.position;
        const px = c.x - CENTRO.x, pz = c.z - CENTRO.z;
        const d = Math.hypot(px, pz);
        const r = raggioVerso(imp, Math.atan2(pz, px));
        const alta = c.y - (BANCO_Y + 0.001 + this.pizza.altezzaIn(px, pz));
        // si versa dentro il cornicione, con la paletta bassa: portato alto non cola
        const versa = this.mestoloMl > 0 && d < r - LARGO_CORNICIONE - 0.012 && alta < 0.06;
        if (versa) {
          const q = Math.min(this.mestoloMl, VERSA_ML_S * dt);
          // cola dal labbro davanti
          _w.set(0, 0.006, -0.026).applyQuaternion(mestolo.quaternion).add(c);
          const lx = _w.x - CENTRO.x, lz = _w.z - CENTRO.z;
          this.pizza.versaSugo(lx, lz, q);
          this.mestoloMl -= q;
          cola = 1;
          const giu = BANCO_Y + 0.001 + this.pizza.altezzaIn(lx, lz);
          colata.position.copy(_w);
          colata.scale.set(1, Math.max(0.004, _w.y - giu), 1);
          colata.rotation.y = t * 7;
        }
        // il fondo tocca: tira il pomodoro dove serve
        if (d < r + 0.02 && alta < 0.008) {
          const ul = this._ultimoMestolo;
          if (!ul) this._ultimoMestolo = [px, pz];
          else if (Math.hypot(px - ul[0], pz - ul[1]) > 0.0015) {
            this.pizza.spalmaSugo(px, pz, px - ul[0], pz - ul[1]);
            ul[0] = px;
            ul[1] = pz;
          }
        } else this._ultimoMestolo = null;
        // rituffato nella pentola, si riempie
        const dp = Math.hypot(c.x - POSTI.pentola[0], c.z - POSTI.pentola[1]);
        if (dp < PENTOLA.raggio - 0.035 && c.y < BANCO_Y + PENTOLA.pelo + 0.004 && this.mestoloMl < MESTOLO_ML - 1) {
          if (this.mestoloMl < MESTOLO_ML * 0.5) this.suoni.tuffo();
          this.mestoloMl = MESTOLO_ML;
        }
        // in mano il cucchiaio sta dritto, e versando si inclina; il manico resta fra le dita
        mestolo.quaternion.slerp(versa ? Q_VERSA : IDENTITA, Math.min(1, dt * 10));
        _v.copy(u.presa).applyQuaternion(mestolo.quaternion);
        // col puntatore la paletta striscia sempre su quello che ha sotto: le dita stanno alla quota che serve
        this.mani.quotaPuntatore = this.mani.sorgente === 'mouse' ? this._suoloMestolo(c.x, c.z) + _v.y : null;
        _v.subVectors(mano.pizzico, _v);
        _v.y = Math.max(_v.y, this._suoloMestolo(_v.x, _v.z) + 0.003);
        mestolo.position.lerp(_v, Math.min(1, dt * 25));
      }
      const pieno = this._copertura >= SUGO_PIENO && this.mestoloMl < MESTOLO_ML * 0.6;
      if (pieno || mano.evento === 'lasciato' || (!mano.visibile && t - mano.ultimaVista > 1.2)) {
        this.manoMestolo = -1;
        this._mestoloTorna = true;
        this._ultimoMestolo = null;
        this.mani.quotaPuntatore = null;
        cola = 0;
        const daP = mestolo.position.clone(), daQ = mestolo.quaternion.clone();
        this._anima(0.45, (k) => {
          mestolo.position.lerpVectors(daP, u.riposoP, k);
          mestolo.position.y += Math.sin(k * Math.PI) * 0.1;
          mestolo.quaternion.slerpQuaternions(daQ, u.riposoQ, k);
        }, () => {
          this._mestoloTorna = false;
          this.mestoloMl = MESTOLO_ML;
          this._copertura = misuraSugo(this.pizza.sugo, imp).copertura;
          if (this._copertura >= SUGO_MINIMO) {
            this.suoni.passo();
            this._vaiA('condisci');
          } else this.nota = this.T.sugoPoco;
        });
      }
    }
    colata.visible = cola > 0;
    this.suoni.cola(cola);
    const pieno = this.manoMestolo < 0 ? 1 : this.mestoloMl / MESTOLO_ML;
    u.sugo.visible = pieno > 0.02;
    u.sugo.scale.setScalar(0.5 + 0.5 * pieno);
  }

  // ---------------------------------------------------------------- i pezzi

  /** Riempie una ciotola: i pezzi ci cadono dentro uno alla volta e restano come si sono ammucchiati. */
  _versaInCiotola(i, tipo, quanti) {
    const s = this.stanza;
    const g = s.ciotole[i];
    if (!g) return;
    const pezzi = [];
    for (let k = 0; k < quanti; k++) {
      const mesh = creaPezzo(tipo, this.caso);
      pezzi.push({ ...mesh.userData.fisica, dati: { tipo, mesh, sulla: false } });
    }
    const corpi = ammucchia({
      pezzi, suolo: (x, z) => s.altoCiotola(Math.hypot(x, z)), raggio: CIOTOLA.raggio * 0.4, quota: CIOTOLA.alta * 0.55, caso: this.caso,
    });
    for (const c of corpi) {
      c.p[0] += g.position.x;
      c.p[1] += BANCO_Y;
      c.p[2] += g.position.z;
      c.fermo = true;
      this.mondo.aggiungi(c);
      s.scena.add(c.dati.mesh);
      this._posa(c);
    }
  }

  /** Il modello va dove dice la fisica. */
  _posa(c) {
    const m = c.dati.mesh;
    m.position.set(c.p[0], c.p[1], c.p[2]);
    m.quaternion.set(c.q[0], c.q[1], c.q[2], c.q[3]);
  }

  /** Il pezzo libero più vicino alle dita, se ce n'è uno a portata. */
  _pezzoVicino(p, portata = 0.03) {
    let scelto = null, meglio = portata;
    for (const c of this.mondo.corpi) {
      if (c.tenuto || c.perso || c.p[1] < BANCO_Y - 0.05) continue;
      const d = Math.hypot(c.p[0] - p.x, (c.p[1] - p.y) * 0.6, c.p[2] - p.z) - c.r;
      if (d < meglio) {
        meglio = d;
        scelto = c;
      }
    }
    return scelto;
  }

  /** Le dita sono in una ciotola: il pezzo più in cima del mucchio (fra quelli vicini). */
  _dallaCiotola(p, margine = 0.02) {
    const s = this.stanza;
    for (const g of s.ciotole) {
      if (!g.visible) continue;
      if (Math.hypot(p.x - g.position.x, p.z - g.position.z) > CIOTOLA.raggio + margine) continue;
      if (p.y > BANCO_Y + CIOTOLA.alta + 0.09) continue;
      let scelto = null, meglio = -Infinity;
      for (const c of this.mondo.corpi) {
        if (c.tenuto || Math.hypot(c.p[0] - g.position.x, c.p[2] - g.position.z) > CIOTOLA.raggio) continue;
        if (c.p[1] > BANCO_Y + CIOTOLA.alta + 0.03 || c.p[1] < BANCO_Y) continue;
        // in cima, e non dall'altra parte della ciotola
        const voto = c.p[1] - 0.35 * Math.hypot(c.p[0] - p.x, c.p[2] - p.z);
        if (voto > meglio) {
          meglio = voto;
          scelto = c;
        }
      }
      return scelto;
    }
    return null;
  }

  /** Quanti pezzi (non in mano) ci sono in una ciotola. */
  _nellaCiotola(g) {
    let n = 0;
    for (const c of this.mondo.corpi) {
      if (!c.tenuto && c.p[1] > BANCO_Y && c.p[1] < BANCO_Y + CIOTOLA.alta + 0.03 && Math.hypot(c.p[0] - g.position.x, c.p[2] - g.position.z) < CIOTOLA.raggio) n++;
    }
    return n;
  }

  _lascia(i) {
    const tiene = this.inMano[i];
    if (!tiene || tiene.cosa !== 'pezzo') return;
    const c = tiene.corpo;
    c.tenuto = null;
    const v = Math.hypot(c.v[0], c.v[1], c.v[2]);
    if (v > LANCIO_MASSIMO) for (let k = 0; k < 3; k++) c.v[k] *= LANCIO_MASSIMO / v;
    // lasciato non resta in bilico: un filo di giro, come dalle dita
    c.w[0] += (this.caso() - 0.5) * 3;
    c.w[2] += (this.caso() - 0.5) * 3;
    this.inMano[i] = null;
    this.segni[i].visible = false;
  }

  _pezzi(t, dt) {
    const s = this.stanza;
    const mani = this.mani.mani;
    const sipuo = this.fase === 'condisci' || (this.fase === 'inforna' && this.manoPala < 0);
    mani.forEach((mano, i) => {
      const tiene = this.inMano[i];
      const segno = this.segni[i];
      if (!tiene) {
        if (!sipuo || !mano.visibile) return;
        let c = null;
        if (mano.evento === 'preso') c = this._pezzoVicino(mano.pizzico) || this._dallaCiotola(mano.pizzico);
        else if (mano.pizzicoAttivo) c = this._dallaCiotola(mano.pizzico, -0.02); // arrivata già chiusa: solo ben dentro
        if (!c) return;
        c.tenuto = [c.p[0], c.p[1], c.p[2]];
        c.dati.sulla = false;
        this.inMano[i] = { cosa: 'pezzo', corpo: c };
        this.mondo.sveglia(c.p[0], c.p[2], c.r * 2.5 + 0.02);
        this.suoni.tonfo(0.25);
        return;
      }
      if (tiene.cosa !== 'pezzo') return;
      const c = tiene.corpo;
      if (!mano.visibile || mano.evento === 'lasciato' || !sipuo) {
        this._lascia(i);
        return;
      }
      // il pezzo pende appena sotto le dita
      c.tenuto[0] = mano.pizzico.x;
      c.tenuto[1] = mano.pizzico.y - c.ext * 0.7 - 0.004;
      c.tenuto[2] = mano.pizzico.z;
      const giu = this._suolo(c.p[0], c.p[2]);
      const alto = Math.max(0, c.p[1] - c.ext - giu);
      segno.visible = giu > 0.5 && alto < 0.45;
      if (segno.visible) {
        segno.position.set(c.p[0], giu + 0.0016, c.p[2]);
        const largo = (c.r + 0.007) * 2.6 * (1 + alto * 2.5);
        segno.scale.set(largo, 1, largo);
        segno.material.opacity = 0.55 * Math.max(0.15, 1 - alto / 0.3);
      }
    });

    this.mondo.avanza(dt, this.mani.dita());
    const conti = {};
    const imp = this.pizza.impasto;
    for (const c of this.mondo.corpi) {
      this._posa(c);
      c.dati.sulla = this._pizzaSulBanco && !c.tenuto && c.fermo && c.p[1] > BANCO_Y && sullaPizza(imp, c.p[0] - CENTRO.x, c.p[2] - CENTRO.z);
      if (c.dati.sulla) conti[c.dati.tipo] = (conti[c.dati.tipo] || 0) + 1;
    }
    this.conti = conti;
    for (const urto of this.mondo.urti) {
      if (urto.forza < 0.45 || t - this._tTonfo < 0.045) continue;
      this._tTonfo = t;
      this.suoni.tonfo(urto.forza / 2.4, this._colla(urto.corpo.p[0], urto.corpo.p[2]) > 0.5);
    }

    // una ciotola non resta vuota finché quel condimento serve ancora
    if (sipuo && t - this._tRabbocco > 0.6) {
      this._tRabbocco = t;
      this.ricetta.condimenti.forEach((k, i) => {
        const g = s.ciotole[i];
        if (!g || (conti[k.tipo] || 0) >= k.pezzi || this._nellaCiotola(g) > 0) return;
        if (this.inMano.some((m) => m && m.cosa === 'pezzo' && m.corpo.dati.tipo === k.tipo)) return;
        this._versaInCiotola(i, k.tipo, 2);
      });
    }
  }

  // ---------------------------------------------------------------- 3 · condisci

  _condisci() {
    const completa = this.ricetta.condimenti.every((k) => (this.conti[k.tipo] || 0) >= k.pezzi);
    if (completa && !this.inMano.some((m) => m)) {
      this.suoni.passo();
      this._vaiA('inforna');
    }
  }

  /** I pezzi fermi sulla pizza diventano suoi: da qui la seguono sulla pala e nel forno. */
  _raccogli() {
    for (let i = 0; i < 2; i++) this._lascia(i);
    const g = this.pizza.gruppo.position;
    const imp = this.pizza.impasto;
    const corpi = this.mondo.corpi;
    for (let i = corpi.length - 1; i >= 0; i--) {
      const c = corpi[i];
      const x = c.p[0] - g.x, z = c.p[2] - g.z;
      if (c.p[1] < BANCO_Y || !sullaPizza(imp, x, z)) continue;
      if (c.p[1] - c.ext > g.y + this.pizza.altezzaIn(x, z) + 0.04) continue; // ancora per aria: cadrà sul banco
      corpi.splice(i, 1);
      this.pizza.prendi(c.dati.mesh, c.dati.tipo, x, z, c.p[1] - g.y);
      this.posati.push({ tipo: c.dati.tipo, x, z });
    }
    this._pizzaSulBanco = false;
    this.mondo.svegliaTutti();
  }

  // ---------------------------------------------------------------- 4 · inforna, 5 · cuoce e sforna

  /** La pala segue la mano che la tiene: scorre nel pugno e arriva in fondo al forno. */
  _muoviPala(dt) {
    const { pala } = this.stanza;
    let mano = this.mani.mani[this.manoPala];
    if (!mano.visibile) {
      // la mano è uscita di vista: se l'altra c'è, la pala passa a lei
      const altra = this.mani.mani[1 - this.manoPala];
      this._persa = (this._persa || 0) + dt;
      if (altra.visibile && this._persa > 0.8) {
        this.manoPala = 1 - this.manoPala;
        mano = altra;
      }
    } else this._persa = 0;
    if (mano.visibile) {
      const k = Math.min(1, dt * 9);
      this._zPala += (zPala(mano.pizzico.z, this._zRif) - this._zPala) * k;
      const dentro = scalino(-0.6, -0.8, this._zPala);
      const largo = 0.16 - 0.1 * dentro; // dentro la bocca non c'è spazio ai lati
      this._xPala += (limita(mano.pizzico.x * 0.6, -largo, largo) - this._xPala) * k;
      this._yMano = mano.pizzico.y;
      this._zMano = mano.pizzico.z;
    }
    const sale = scalino(-0.45, -0.66, this._zPala);
    const y = BANCO_Y + 0.03 + sale * (FORNO.pianoY + 0.012 - BANCO_Y - 0.03);
    _v.set(this._xPala, y, this._zPala);
    // il manico passa per la mano: la pala si inclina di conseguenza
    const dietro = Math.max(0.2, (this._zMano ?? 0) - this._zPala);
    const inclina = limita(Math.atan2((this._yMano ?? y) - y, dietro), -0.1, 0.24);
    _q.setFromAxisAngle(_w.set(1, 0, 0), -inclina);
    const presa = this._presaPala = Math.min(1, (this._presaPala || 0) + dt / 0.4);
    const kk = presa * presa * (3 - 2 * presa);
    pala.position.lerpVectors(pala.userData.riposoP, _v, kk);
    pala.quaternion.slerpQuaternions(pala.userData.riposoQ, _q, kk);
  }

  _pizzaSullaPala() {
    const { pala } = this.stanza;
    _v.set(0, 0.0065, 0).applyQuaternion(pala.quaternion).add(pala.position);
    this.pizza.gruppo.position.copy(_v);
  }

  _inforna(t, dt) {
    const { pala } = this.stanza;
    if (this.manoPala < 0) {
      if (this.inMano.some((m) => m)) return; // con un pezzo in mano la pala non si prende
      const u = pala.userData;
      // si può prendere lungo mezzo metro di manico, non in un punto solo
      const piede = u.presa.clone().lerp(u.riposoP, -0.2);
      const cima = u.presa.clone().lerp(u.riposoP, 0.45);
      const i = this.mani.mani.findIndex((mano) => mano.visibile
        && this._pizzicaVicino(mano, dalSegmento(mano.pizzico, piede, cima), 0.16, 0.085)
        && !(mano.evento === 'preso' && (this._pezzoVicino(mano.pizzico) || this._dallaCiotola(mano.pizzico))));
      if (i < 0) return;
      this.manoPala = i;
      this._zRif = riferimentoPala(this.mani.mani[i].pizzico.z);
      this.infornata = creaInfornata();
      this._presaPala = 0;
      this._zPala = CENTRO.z;
      this._xPala = 0;
      this.suoni.tocco();
      this._raccogli();
      // la pizza scivola sulla pala
      const da = this.pizza.gruppo.position.clone();
      this._scivola = 0;
      this._anima(0.5, (k) => {
        this._scivola = k;
        this._pizzaSullaPala();
        this.pizza.gruppo.position.lerpVectors(da, this.pizza.gruppo.position.clone(), k);
      });
      return;
    }
    this._muoviPala(dt);
    if (this._scivola >= 1) this._pizzaSullaPala();
    if (passoInfornata(this.infornata, this._zPala, dt) === 'deposta') {
      this.pizza.gruppo.position.set(this._xPala, FORNO.pianoY + 0.003, this.infornata.pizzaZ);
      this.suoni.tocco();
      this.suoni.sfrigolio(1);
      this._vaiA('cuoci');
    }
  }

  _cuociVisto() {
    const tf = this.infornata.tForno;
    if (Math.abs(tf - this._ultimaCotturaVista) < 0.2) return;
    this._ultimaCotturaVista = tf;
    this.pizza.cuoci(this.infornata.lati);
  }

  _cuoci(t, dt) {
    this._muoviPala(dt);
    const evento = passoInfornata(this.infornata, this._zPala, dt);
    this._cuociVisto();
    if (evento === 'ripresa') {
      this.suoni.tocco();
      this._vaiA('sforna');
    }
  }

  _sforna(t, dt) {
    this._muoviPala(dt);
    this._pizzaSullaPala();
    const evento = passoInfornata(this.infornata, this._zPala, dt);
    this._cuociVisto();
    this.suoni.sfrigolio(this._zPala < FORNO.boccaZ ? 1 : 0.4);
    if (evento === 'girata') {
      // rimessa giù: mezzo giro, e ora guarda il fuoco con l'altro lato
      const g = this.pizza.gruppo;
      g.position.set(this._xPala, FORNO.pianoY + 0.003, this.infornata.pizzaZ);
      const da = g.rotation.y;
      this._anima(0.45, (k) => { g.rotation.y = da + Math.PI * k; });
      this.suoni.tocco();
      this.suoni.sfrigolio(1);
      this._vaiA('cuoci');
    } else if (evento === 'servita') this._servi();
  }

  _servi() {
    const s = this.stanza;
    const lati = this.infornata.lati;
    this.pizza.cuoci(lati);
    this.suoni.sfrigolio(0);
    const m = misuraSugo(this.pizza.sugo, this.pizza.impasto);
    const voti = {
      stesa: votoStesa(this.pizza.impasto),
      sugo: this.ricetta.bianca ? null : votoSugo(m),
      condimento: votoCondimento(this.posati, this.pizza.impasto, this.ricetta.condimenti),
      cottura: votoCotturaLati(lati),
    };
    const prossima = RICETTE[this.prossima];
    this.voti = {
      ...voti,
      totale: votoFinale(voti),
      cottura_stato: statoCottura((lati[0] + lati[1]) / 2),
      ricetta: this.ricetta.id,
      giri: this.infornata.giri,
      prossima: prossima.nome[this.lingua],
    };
    this.voti.fascia = fascia(this.voti.totale);
    this.servizio.fatte++;
    this.servizio.somma += this.voti.totale;
    // la pizza torna al centro del banco, la pala al muro
    const daPizza = this.pizza.gruppo.position.clone();
    const aPizza = new THREE.Vector3(CENTRO.x, BANCO_Y + 0.001, CENTRO.z);
    const daP = s.pala.position.clone(), daQ = s.pala.quaternion.clone();
    this.manoPala = -1;
    this._anima(0.5, (k) => {
      this.pizza.gruppo.position.lerpVectors(daPizza, aPizza, k);
      s.pala.position.lerpVectors(daP, s.pala.userData.riposoP, k);
      s.pala.quaternion.slerpQuaternions(daQ, s.pala.userData.riposoQ, k);
    }, () => {
      // di nuovo sul banco: è tornata un ostacolo, come il campanello appena comparso
      this._pizzaSulBanco = true;
      this.ostacoli = s.impronte().filter((o) => !o.soloProva);
      this.mondo.svegliaTutti();
    });
    s.campanello.visible = true;
    this.suoni.campanello();
    this._vaiA('fine');
    this.alFine(this.voti);
  }

  _fine() {
    const s = this.stanza;
    if (this.t - this._tFase < 1.2) return; // un attimo per guardarla
    _v.copy(s.campanello.position).setY(BANCO_Y + 0.06);
    if (this.mani.mani.some((mano) => this._pizzicaVicino(mano, _v, 0.14, 0.08))) {
      this.suoni.campanello();
      this.nuova(this.prossima);
    }
  }

  // ---------------------------------------------------------------- «pizzica qui»

  /** L'anello d'oro attorno a quello che si deve prendere adesso. */
  _faro() {
    const s = this.stanza;
    const f = s.faro;
    let raggio = 0.03;
    f.visible = true;
    if (this.fase === 'sugo' && this.manoMestolo < 0 && !this._mestoloTorna) f.position.copy(this._presaMestolo());
    else if (this.fase === 'sugo' && this.manoMestolo >= 0 && this.mestoloMl <= 0.5 && this._copertura < SUGO_PIENO) {
      // mestolo vuoto: l'anello va sull'orlo della pentola
      f.position.set(POSTI.pentola[0], BANCO_Y + PENTOLA.alta + 0.006, POSTI.pentola[1]);
      raggio = PENTOLA.raggio + 0.004;
    } else if (this.fase === 'condisci') {
      const i = this.ricetta.condimenti.findIndex((k) => (this.conti[k.tipo] || 0) < k.pezzi);
      if (i >= 0 && !this.inMano.some((m) => m)) {
        f.position.copy(s.ciotole[i].position).setY(BANCO_Y + CIOTOLA.alta + 0.005);
        raggio = CIOTOLA.raggio + 0.004;
      } else f.visible = false;
    } else if (this.fase === 'inforna' && this.manoPala < 0) {
      f.position.copy(s.pala.userData.presa);
      raggio = 0.04;
    } else if (this.fase === 'fine' && this.t - this._tFase > 1.2) {
      f.position.copy(s.campanello.position).setY(BANCO_Y + 0.034);
      raggio = 0.056;
    } else f.visible = false;
    f.userData.raggio = raggio;
  }

  /** Col puntatore: i punti a cui la mano si porta in quota quando ci passa sopra. */
  _bersagli() {
    const b = this.mani.bersagli;
    b.length = 0;
    if (this.mani.sorgente !== 'mouse') return;
    const s = this.stanza;
    if (this.fase === 'sugo' && this.manoMestolo < 0) b.push(this._presaMestolo().clone());
    else if (this.fase === 'condisci' || (this.fase === 'inforna' && this.manoPala < 0)) {
      for (const c of this.mondo.corpi) if (!c.tenuto && c.p[1] > BANCO_Y) b.push(_v.set(c.p[0], c.p[1] + c.ext, c.p[2]).clone());
      if (this.fase === 'inforna') {
        const u = s.pala.userData;
        for (const k of [-0.15, 0, 0.2, 0.4]) b.push(u.presa.clone().lerp(u.riposoP, k));
      }
    } else if (this.fase === 'fine') b.push(s.campanello.position.clone().setY(BANCO_Y + 0.06));
  }

  // ---------------------------------------------------------------- la lavagna

  _fondo() {
    if (this._fondoLavagna) return this._fondoLavagna;
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 448;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1e2225';
    ctx.fillRect(0, 0, 1024, 448);
    const caso = creaRumore(3).caso;
    // la polvere di gesso rimasta dalle cancellature
    for (let i = 0; i < 140; i++) {
      ctx.strokeStyle = `rgba(235,232,220,${0.012 + caso() * 0.03})`;
      ctx.lineWidth = 8 + caso() * 30;
      ctx.beginPath();
      const x = caso() * 1024, y = caso() * 448;
      ctx.moveTo(x, y);
      ctx.lineTo(x + 60 + caso() * 220, y + (caso() - 0.5) * 30);
      ctx.stroke();
    }
    return (this._fondoLavagna = c);
  }

  /** Quello che la lavagna deve dire adesso. */
  _contenuto() {
    const T = this.T;
    if (this.fase === 'fine' && this.voti) return { voti: this.voti, servizio: this.servizio };
    let chiave = this.fase;
    if (this.fase === 'inforna' && this.manoPala >= 0 && this._zPala < FORNO.boccaZ + 0.1) chiave = 'lascia';
    const [titolo, riga] = T.passi[chiave] || ['', ''];
    const c = { titolo, riga: this.nota || riga, barra: null, zona: null, segni: null, coda: null, lista: null, comanda: this.ricetta.nome[this.lingua] };
    if (this.fase === 'stendi') c.barra = progressoStesa(this.pizza.impasto);
    else if (this.fase === 'sugo') {
      c.barra = limita((this._copertura || 0) / SUGO_PIENO, 0, 1);
      if (this.manoMestolo >= 0 && this.mestoloMl <= 0.5 && this._copertura < SUGO_PIENO) c.riga = T.mestoloVuoto;
    } else if (this.fase === 'condisci' || (this.fase === 'inforna' && this.manoPala < 0)) {
      c.lista = this.ricetta.condimenti.map((k) => ({
        nome: T.condimenti[k.tipo] || k.tipo, fatti: Math.min(k.pezzi, this.conti[k.tipo] || 0), su: k.pezzi,
      }));
      c.coda = c.lista.map((k) => `${k.nome} ${k.fatti}/${k.su}`).join('   ');
    } else if (this.fase === 'cuoci' || this.fase === 'sforna') {
      const lati = this.infornata.lati;
      c.barra = limita((lati[0] + lati[1]) / 2 / COTTURA.bruciata, 0, 1);
      c.segni = [limita(lati[0] / COTTURA.bruciata, 0, 1), limita(lati[1] / COTTURA.bruciata, 0, 1)];
      c.zona = [COTTURA.cotta / COTTURA.bruciata, COTTURA.giustaFino / COTTURA.bruciata];
      const avanti = Math.max(lati[0], lati[1]), indietro = Math.min(lati[0], lati[1]);
      c.coda = T.cottura[statoCottura((lati[0] + lati[1]) / 2)];
      // un lato corre: è ora di girarla
      if (avanti - indietro > 2.2 && avanti > COTTURA.cotta * 0.55) c.coda += ` · ${T.gira}`;
    }
    return c;
  }

  _lavagna(t) {
    const c = this._contenuto();
    const chiave = JSON.stringify(c, (k, v) => (typeof v === 'number' ? Math.round(v * 60) / 60 : v));
    if (chiave === this._lavagnaChiave || t - this._lavagnaQuando < 0.12) return;
    this._lavagnaChiave = chiave;
    this._lavagnaQuando = t;
    this.alPasso(c);
    const { tela, trama } = this.stanza.lavagna;
    const ctx = tela.getContext('2d');
    const GESSO = '#f2eee3', TENUE = 'rgba(242,238,227,0.62)', ORO = '#f1c15d';
    const titolo = "600 92px Oswald, 'Arial Narrow', 'Helvetica Neue', sans-serif";
    const testo = "400 50px Inter, 'Helvetica Neue', Arial, sans-serif";
    const piccolo = "400 38px Inter, 'Helvetica Neue', Arial, sans-serif";
    ctx.drawImage(this._fondo(), 0, 0);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    if (c.voti) {
      const v = c.voti;
      ctx.fillStyle = GESSO;
      ctx.font = titolo;
      ctx.fillText(this.T.fasce[v.fascia].toUpperCase(), 48, 112);
      ctx.textAlign = 'right';
      ctx.fillStyle = ORO;
      ctx.fillText(String(v.totale), 976, 112);
      const righe = ['stesa', 'sugo', 'condimento', 'cottura'].filter((r) => v[r] != null);
      ctx.font = "400 40px Inter, 'Helvetica Neue', Arial, sans-serif";
      righe.forEach((r, i) => {
        const y = 182 + i * 52;
        ctx.textAlign = 'left';
        ctx.fillStyle = TENUE;
        ctx.fillText(this.T.voti[r], 48, y);
        ctx.fillStyle = 'rgba(242,238,227,0.16)';
        tondo(ctx, 330, y - 24, 520, 18, 9);
        ctx.fillStyle = GESSO;
        tondo(ctx, 330, y - 24, Math.max(18, 520 * v[r] / 100), 18, 9);
        ctx.textAlign = 'right';
        ctx.fillText(String(v[r]), 976, y);
      });
      ctx.textAlign = 'left';
      ctx.fillStyle = ORO;
      ctx.font = "400 36px Inter, 'Helvetica Neue', Arial, sans-serif";
      ctx.fillText(this.T.ancora.replace('{pizza}', v.prossima), 48, 420);
      if (c.servizio.fatte > 1) {
        ctx.textAlign = 'right';
        ctx.fillStyle = TENUE;
        ctx.fillText(this.T.servizio.replace('{n}', c.servizio.fatte).replace('{m}', Math.round(c.servizio.somma / c.servizio.fatte)), 976, 420);
      }
    } else {
      ctx.fillStyle = GESSO;
      ctx.font = titolo;
      ctx.fillText(c.titolo.toUpperCase(), 48, 118);
      // la comanda: quale pizza si sta facendo
      ctx.textAlign = 'right';
      ctx.font = piccolo;
      ctx.fillStyle = ORO;
      ctx.fillText(c.comanda.toUpperCase(), 976, 76);
      ctx.textAlign = 'left';
      ctx.font = testo;
      ctx.fillStyle = this.nota ? ORO : TENUE;
      // va a capo da sola: al massimo due righe
      const parole = c.riga.split(' ');
      let riga = '', y = 200;
      for (const p of parole) {
        if (ctx.measureText(`${riga} ${p}`).width > 930 && riga) {
          ctx.fillText(riga, 48, y);
          riga = p;
          y += 62;
        } else riga = riga ? `${riga} ${p}` : p;
      }
      ctx.fillText(riga, 48, y);
      if (c.barra != null) {
        const x0 = 48, larga = 928, yb = 352;
        ctx.fillStyle = 'rgba(242,238,227,0.16)';
        tondo(ctx, x0, yb, larga, 26, 13);
        if (c.zona) {
          ctx.fillStyle = 'rgba(241,193,93,0.5)';
          ctx.fillRect(x0 + larga * c.zona[0], yb, larga * (c.zona[1] - c.zona[0]), 26);
        }
        ctx.fillStyle = GESSO;
        if (c.segni) {
          // la cottura: un segno per lato, quello verso il fuoco corre di più
          for (const sg of c.segni) tondo(ctx, x0 + larga * sg - 5, yb - 12, 10, 50, 5);
        } else tondo(ctx, x0, yb, Math.max(26, larga * c.barra), 26, 13);
      }
      if (c.lista) {
        // i condimenti: quanti ne mancano, su una o due righe
        ctx.font = piccolo;
        let x = 48, yl = y + 78;
        for (const k of c.lista) {
          const scritta = `${k.nome} ${k.fatti}/${k.su}`;
          const larga = ctx.measureText(scritta).width;
          if (x + larga > 976 && x > 48) {
            x = 48;
            yl += 54;
          }
          ctx.fillStyle = k.fatti >= k.su ? ORO : GESSO;
          ctx.fillText(scritta, x, yl);
          x += larga + 44;
        }
      } else if (c.coda) {
        ctx.font = "400 40px Inter, 'Helvetica Neue', Arial, sans-serif";
        ctx.fillStyle = c.zona ? ORO : GESSO;
        ctx.fillText(c.coda, 48, c.barra != null ? 330 : 372);
      }
    }
    trama.needsUpdate = true;
  }

  butta() {
    this._sgombra();
    for (const segno of this.segni) segno.removeFromParent();
    this.mani.suolo = null;
    this.avviso.removeFromParent();
  }
}
