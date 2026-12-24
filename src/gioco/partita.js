// Mani in pasta — la partita: cinque passi, dalla pallina alla pizza sfornata.
// Qui si incontrano le mani (mani.js), le regole (logica.js) e le cose della
// stanza (scena.js). Ogni passo finisce da solo quando il lavoro è fatto.

import * as THREE from 'three';
import {
  BANCO_Y, CENTRO, FORNO, RICETTE, COTTURA,
  stendi, stesaCompleta, progressoStesa, raggioVerso, votoStesa,
  misuraSugo, votoSugo, SUGO_MINIMO, SUGO_PIENO,
  sullaPizza, votoCondimento,
  zPala, riferimentoPala, creaInfornata, passoInfornata, votoCottura, statoCottura,
  votoFinale, fascia,
} from './logica.js';
import { Pizza, preparaPizzaCotta } from './pizza.js';
import { creaPezzo, buttaPezzo } from './pezzi.js';
import { TESTI } from './testi.js';
import { creaRumore } from './trame.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const IDENTITA = new THREE.Quaternion();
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
    // la tela della pizza: grande al computer, la metà sul telefono (si ricarica sulla scheda grafica a ogni mestolata)
    this.latoPizza = magazzino && !magazzino.piccola ? 1024 : 512;
    if (magazzino) preparaPizzaCotta(magazzino.base); // la pizza vera scansionata: arriva mentre si stende
    this.mani = mani;
    this.suoni = suoni;
    this.T = TESTI[lingua] || TESTI.it;
    this.alFine = alFine;
    this.alPasso = alPasso; // lo stesso contenuto della lavagna, per chi gioca sullo schermo
    this.pizza = null;
    this.fase = 'ferma';
    this.animazioni = [];
    this.t = 0;
    this._lavagnaChiave = '';
    this._lavagnaQuando = -1;
    this._fondoLavagna = null;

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

  nuova(idRicetta = 'margherita') {
    const s = this.stanza;
    this.ricetta = RICETTE[idRicetta] || RICETTE.margherita;
    if (this.pizza) {
      s.scena.remove(this.pizza.gruppo);
      this.pizza.butta();
    }
    for (const m of this.inMano || []) if (m && m.cosa === 'pezzo') { s.scena.remove(m.mesh); buttaPezzo(m.mesh); }
    this.pizza = new Pizza({ lato: this.latoPizza });
    this.pizza.gruppo.position.set(CENTRO.x, BANCO_Y + 0.001, CENTRO.z);
    s.scena.add(this.pizza.gruppo);
    s.preparaCiotole(this.ricetta.condimenti);
    this.rimasti = Object.fromEntries(this.ricetta.condimenti.map((c) => [c.tipo, c.pezzi]));
    this.posati = [];
    this.inMano = [null, null]; // cosa tiene ogni mano
    this.manoMestolo = -1;
    this.manoPala = -1;
    this.infornata = null;
    this.voti = null;
    this.nota = null;
    this.animazioni.length = 0;
    this._ultimoVersato = null;
    this._ultimaCotturaVista = -1;
    this._zPala = CENTRO.z;
    this._xPala = 0;
    this._scivola = 0; // quanto la pizza è già salita sulla pala (0..1)
    this._presaPala = 0;
    this._persa = 0;
    this._copertura = 0;
    this._mestoloTorna = false;
    this._yMano = this._zMano = undefined;
    this._zRif = -0.3;
    s.mestolo.position.copy(s.mestolo.userData.riposoP);
    s.mestolo.quaternion.copy(s.mestolo.userData.riposoQ);
    s.pala.position.copy(s.pala.userData.riposoP);
    s.pala.quaternion.copy(s.pala.userData.riposoQ);
    s.campanello.visible = false;
    this.suoni.sfrigolio(0);
    this._vaiA('stendi');
  }

  _vaiA(fase) {
    this.fase = fase;
    this.nota = null;
    this._tFase = this.t;
    this._lavagnaChiave = '';
  }

  _anima(durata, passo, fine) {
    this.animazioni.push({ t: 0, durata, passo, fine });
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
    this._faro();
    this._lavagna(t);
    this.pizza.ridisegna();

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
      const vel = Math.hypot(mano.velocita.x, mano.velocita.z);
      if (vel < 0.04) continue; // ferma non stende
      if (stendi(imp, mano.palmo.x - CENTRO.x, mano.palmo.z - CENTRO.z, Math.min(vel, 1) * dt) > 0) cambiato = true;
    }
    if (cambiato) {
      this.pizza.aggiornaForma();
      if (t - (this._tImpasto || 0) > 0.35) {
        this._tImpasto = t;
        this.suoni.impasto();
      }
    }
    if (stesaCompleta(imp)) {
      this.suoni.passo();
      this._vaiA('sugo');
    }
  }

  // ---------------------------------------------------------------- 2 · pomodoro

  _presaMestolo() {
    const m = this.stanza.mestolo;
    return _w.copy(m.userData.presa).applyQuaternion(m.quaternion).add(m.position);
  }

  _sugo(t, dt) {
    const { mestolo } = this.stanza;
    const mani = this.mani.mani;
    if (this.manoMestolo < 0) {
      if (this._mestoloTorna) return;
      const presa = this._presaMestolo().clone();
      const i = mani.findIndex((mano) => this._pizzicaVicino(mano, presa));
      if (i >= 0) {
        this.manoMestolo = i;
        this._ultimoVersato = null;
        this.suoni.tocco();
      }
      return;
    }
    const mano = mani[this.manoMestolo];
    if (mano.visibile) {
      // in mano il mestolo sta dritto: la coppa è sotto e davanti alle dita
      mestolo.quaternion.slerp(IDENTITA, Math.min(1, dt * 12));
      _v.copy(mano.pizzico).sub(mestolo.userData.presa);
      _v.y = Math.max(_v.y, BANCO_Y + 0.012);
      mestolo.position.lerp(_v, Math.min(1, dt * 25));
      const x = mestolo.position.x - CENTRO.x, z = mestolo.position.z - CENTRO.z;
      const sopra = Math.hypot(x, z) < raggioVerso(this.pizza.impasto, Math.atan2(z, x)) + 0.035;
      if (sopra && mestolo.position.y - BANCO_Y < 0.17) {
        const u = this._ultimoVersato;
        if (!u || Math.hypot(u[0] - x, u[1] - z) > 0.006) {
          this.pizza.versaSugo(x, z);
          this._ultimoVersato = [x, z];
        }
      }
    }
    const m = misuraSugo(this.pizza.sugo, this.pizza.impasto);
    this._copertura = m.copertura;
    const pieno = m.copertura >= SUGO_PIENO;
    if (pieno || mano.evento === 'lasciato') {
      this.manoMestolo = -1;
      this._mestoloTorna = true;
      const daP = mestolo.position.clone(), daQ = mestolo.quaternion.clone();
      this._anima(0.4, (k) => {
        mestolo.position.lerpVectors(daP, mestolo.userData.riposoP, k);
        mestolo.position.y += Math.sin(k * Math.PI) * 0.08;
        mestolo.quaternion.slerpQuaternions(daQ, mestolo.userData.riposoQ, k);
      }, () => {
        this._mestoloTorna = false;
        if (m.copertura >= SUGO_MINIMO) {
          this.suoni.passo();
          this._vaiA('condisci');
        } else this.nota = this.T.sugoPoco;
      });
    }
  }

  // ---------------------------------------------------------------- 3 · condisci

  _condisci(t, dt) {
    const s = this.stanza;
    this.mani.mani.forEach((mano, i) => {
      const tiene = this.inMano[i];
      if (!tiene) {
        if (!mano.visibile) return;
        for (const ciotola of s.ciotole) {
          const tipo = ciotola.userData.tipo;
          if (!tipo || !ciotola.visible) continue;
          const inVolo = this.inMano.filter((m) => m && m.tipo === tipo).length;
          if (this.rimasti[tipo] - inVolo <= 0) continue;
          _v.copy(ciotola.position).setY(BANCO_Y + 0.045);
          if (!this._pizzicaVicino(mano, _v, 0.13, 0.07)) continue;
          const mesh = creaPezzo(tipo);
          s.scena.add(mesh);
          this.inMano[i] = { cosa: 'pezzo', tipo, mesh };
          break;
        }
        return;
      }
      if (tiene.cosa !== 'pezzo') return;
      if (mano.visibile) tiene.mesh.position.copy(mano.pizzico).y -= 0.02;
      if (mano.evento !== 'lasciato') return;
      this.inMano[i] = null;
      const x = mano.pizzico.x - CENTRO.x, z = mano.pizzico.z - CENTRO.z;
      s.scena.remove(tiene.mesh);
      if (sullaPizza(this.pizza.impasto, x, z) && mano.pizzico.y - BANCO_Y < 0.3) {
        this.pizza.aggiungi(tiene.tipo, x, z, tiene.mesh);
        this.posati.push({ tipo: tiene.tipo, x, z });
        this.rimasti[tiene.tipo]--;
        this.suoni.tocco();
      } else buttaPezzo(tiene.mesh); // fuori dalla pizza: torna nella ciotola
    });
    if (Object.values(this.rimasti).every((n) => n <= 0)) {
      this.suoni.passo();
      this._vaiA('inforna');
    }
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
    _v.set(0, 0.006, 0).applyQuaternion(pala.quaternion).add(pala.position);
    this.pizza.gruppo.position.copy(_v);
  }

  _inforna(t, dt) {
    const { pala } = this.stanza;
    if (this.manoPala < 0) {
      const u = pala.userData;
      // si può prendere lungo mezzo metro di manico, non in un punto solo
      const piede = u.presa.clone().lerp(u.riposoP, -0.2);
      const cima = u.presa.clone().lerp(u.riposoP, 0.45);
      const i = this.mani.mani.findIndex((mano) => mano.visibile && this._pizzicaVicino(mano, dalSegmento(mano.pizzico, piede, cima), 0.16, 0.085));
      if (i < 0) return;
      this.manoPala = i;
      this._zRif = riferimentoPala(this.mani.mani[i].pizzico.z);
      this.infornata = creaInfornata();
      this._presaPala = 0;
      this._zPala = CENTRO.z;
      this._xPala = 0;
      this.suoni.tocco();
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
    this.pizza.cuoci(tf);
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
    if (evento === 'servita') this._servi();
  }

  _servi() {
    const s = this.stanza;
    this.pizza.cuoci(this.infornata.tForno);
    this.suoni.sfrigolio(0);
    const m = misuraSugo(this.pizza.sugo, this.pizza.impasto);
    const voti = {
      stesa: votoStesa(this.pizza.impasto),
      sugo: votoSugo(m),
      condimento: votoCondimento(this.posati, this.pizza.impasto),
      cottura: votoCottura(this.infornata.tForno),
    };
    this.voti = {
      ...voti,
      totale: votoFinale(voti),
      cottura_stato: statoCottura(this.infornata.tForno),
      ricetta: this.ricetta.id,
    };
    this.voti.fascia = fascia(this.voti.totale);
    // la pizza torna al centro del banco, la pala al muro
    const daPizza = this.pizza.gruppo.position.clone();
    const aPizza = new THREE.Vector3(CENTRO.x, BANCO_Y + 0.001, CENTRO.z);
    const daP = s.pala.position.clone(), daQ = s.pala.quaternion.clone();
    this.manoPala = -1;
    this._anima(0.5, (k) => {
      this.pizza.gruppo.position.lerpVectors(daPizza, aPizza, k);
      s.pala.position.lerpVectors(daP, s.pala.userData.riposoP, k);
      s.pala.quaternion.slerpQuaternions(daQ, s.pala.userData.riposoQ, k);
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
      this.nuova(this.ricetta.id);
    }
  }

  // ---------------------------------------------------------------- «pizzica qui»

  _faro() {
    const s = this.stanza;
    const f = s.faro;
    f.visible = true;
    if (this.fase === 'sugo' && this.manoMestolo < 0 && !this._mestoloTorna) f.position.copy(this._presaMestolo());
    else if (this.fase === 'condisci') {
      const libera = s.ciotole.find((c) => c.visible && this.rimasti[c.userData.tipo] > this.inMano.filter((m) => m && m.tipo === c.userData.tipo).length);
      if (libera && this.inMano.some((m) => !m)) f.position.copy(libera.position).setY(BANCO_Y + 0.075);
      else f.visible = false;
    } else if (this.fase === 'inforna' && this.manoPala < 0) f.position.copy(s.pala.userData.presa);
    else if (this.fase === 'fine' && this.t - this._tFase > 1.2) f.position.copy(s.campanello.position).setY(BANCO_Y + 0.085);
    else f.visible = false;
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
    if (this.fase === 'fine' && this.voti) return { voti: this.voti };
    let chiave = this.fase;
    if (this.fase === 'inforna' && this.manoPala >= 0 && this._zPala < FORNO.boccaZ + 0.1) chiave = 'lascia';
    const [titolo, riga] = T.passi[chiave] || ['', ''];
    const c = { titolo, riga: this.nota || riga, barra: null, zona: null, coda: null };
    if (this.fase === 'stendi') c.barra = progressoStesa(this.pizza.impasto);
    else if (this.fase === 'sugo') c.barra = limita((this._copertura || 0) / SUGO_PIENO, 0, 1);
    else if (this.fase === 'condisci') {
      c.coda = this.ricetta.condimenti
        .map((k) => `${T.condimenti[k.tipo]} ${k.pezzi - this.rimasti[k.tipo]}/${k.pezzi}`)
        .join('   ');
    } else if (this.fase === 'cuoci' || this.fase === 'sforna') {
      const tf = this.infornata.tForno;
      c.barra = limita(tf / COTTURA.bruciata, 0, 1);
      c.zona = [COTTURA.cotta / COTTURA.bruciata, COTTURA.giustaFino / COTTURA.bruciata];
      c.coda = T.cottura[statoCottura(tf)];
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
      const righe = ['stesa', 'sugo', 'condimento', 'cottura'];
      ctx.font = "400 40px Inter, 'Helvetica Neue', Arial, sans-serif";
      righe.forEach((r, i) => {
        const y = 186 + i * 54;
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
      ctx.fillText(this.T.ancora, 48, 422);
    } else {
      ctx.fillStyle = GESSO;
      ctx.font = titolo;
      ctx.fillText(c.titolo.toUpperCase(), 48, 118);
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
        if (c.zona) tondo(ctx, x0 + larga * c.barra - 5, yb - 12, 10, 50, 5); // la cottura è un segno che scorre
        else tondo(ctx, x0, yb, Math.max(26, larga * c.barra), 26, 13);
      }
      if (c.coda) {
        ctx.font = "400 40px Inter, 'Helvetica Neue', Arial, sans-serif";
        ctx.fillStyle = c.zona ? ORO : GESSO;
        ctx.fillText(c.coda, 48, c.barra != null ? 330 : 372);
      }
    }
    trama.needsUpdate = true;
  }

  butta() {
    if (this.pizza) {
      this.stanza.scena.remove(this.pizza.gruppo);
      this.pizza.butta();
    }
    this.avviso.removeFromParent();
  }
}
