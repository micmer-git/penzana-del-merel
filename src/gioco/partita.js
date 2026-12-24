// Mani in pasta — la partita: un servizio di pizzeria. Le comande arrivano una dopo
// l'altra, e di pizze in lavorazione ce n'è più d'una: una sul banco (stesa, pomodoro,
// condimenti), due nel forno, una che esce nel cartone. Qui si incontrano le mani
// (mani.js), le regole (logica.js), la fisica dei pezzi (fisica.js) e le cose della
// stanza (scena.js).
//
// · Ogni comanda è un «lavoro»: nasce in attesa, passa sul banco, sale sulla pala,
//   cuoce in uno dei due posti del forno, e servita finisce nel cartone del passe.
// · I condimenti sono corpi veri: stanno ammucchiati nelle ciotole, si pizzicano, si
//   lasciano cadere (o si lanciano), rotolano, si appoggiano l'uno sull'altro, e le
//   dita li spostano. Conta quello che alla fine è fermo sulla pizza.
// · Il pomodoro si prende col mestolo dalla pentola, si versa e si allarga col fondo.
// · La pala entra nel forno di sbieco, col manico che fa perno nella bocca: va sotto
//   la pizza (che si solleva da una parte, senza farsi attraversare) e la riporta.
// · Niente attraversa niente: il banco, l'impasto, le ciotole e gli attrezzi sono lo
//   stesso «suolo» per i pezzi, per il mestolo e per le mani.

import * as THREE from 'three';
import {
  BANCO_Y, CENTRO, FORNO, RICETTE, SERVIZIO, COTTURA, LARGO_CORNICIONE, POSTI_FORNO, LAMA,
  stendi, stesaCompleta, progressoStesa, raggioVerso, raggioMedio, votoStesa,
  misuraSugo, votoSugo, sugoIn, SUGO_MINIMO, SUGO_PIENO, MESTOLO_ML, VERSA_ML_S,
  sullaPizza, votoCondimento,
  zPala, riferimentoPala, posaPala, nelPiatto, dalPiatto, adagiaSul, creaCorsa, passoCorsa, postoLibero, adagia,
  cuociLati, avvisoCottura, votoCotturaLati, statoCottura, votoFinale, fascia,
} from './logica.js';
import { Pizza, preparaPizzaCotta } from './pizza.js';
import { INGREDIENTI, creaPezzo, buttaPezzo } from './ingredienti.js';
import { Mondo, ammucchia } from './fisica.js';
import { POSTI, BOCCA, CIOTOLA, PENTOLA } from './scena.js';
import { TESTI } from './testi.js';
import { creaRumore } from './trame.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const IDENTITA = new THREE.Quaternion();
const SU = new THREE.Vector3(0, 1, 0);
const DI_LATO = new THREE.Vector3(1, 0, 0);
/** Versando, il cucchiaio si inclina in avanti. */
const Q_VERSA = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.42);
/** Quanti pezzi in più del necessario stanno in ogni ciotola. */
const SCORTA = 3;
/** I bordi del banco: oltre c'è il pavimento, dietro il muro del forno. */
const BANCO = { x: 0.8, dietro: FORNO.boccaZ, davanti: -0.05 };
/** Più forte di così un pezzo non parte dalla mano, qualunque cosa dica la fotocamera. */
const LANCIO_MASSIMO = 2.2;
/** Le comande: quante ne restano aperte insieme, e ogni quanto ne arriva una (secondi). */
const APERTE = 3;
const FRA_COMANDE = 32;
const SECONDA_COMANDA = 14;
/** La pala in mano: a che quota viaggia la punta (sopra il piano del forno), e di quanto scavalca una pizza. */
const PUNTA_SU = 0.007;
const SCAVALCA = 0.078;
/** Per quanti secondi la lavagna mostra il voto di una pizza appena servita. */
const MOSTRA_VOTO = 7;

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
   * @param comande, effetti, passe   i foglietti al muro, le particelle, il cartone: se mancano si gioca lo stesso
   */
  constructor({
    stanza, mani, testa, suoni, lingua = 'it', alFine = () => {}, alPasso = () => {}, magazzino = null,
    comande = null, effetti = null, passe = null,
  }) {
    this.stanza = stanza;
    // la tela della pizza cotta: grande al computer, la metà sul telefono
    this.latoPizza = magazzino && !magazzino.piccola ? 1024 : 512;
    // al computer le ciotole sono piene; sul telefono ogni pezzo è un disegno in più per occhio
    this.pieno = magazzino && !magazzino.piccola ? 9 : 0;
    if (magazzino) preparaPizzaCotta(magazzino.base); // la pizza vera scansionata: arriva mentre si stende
    this.mani = mani;
    this.suoni = suoni;
    this.comande = comande;
    this.effetti = effetti;
    this.passe = passe;
    this.lingua = TESTI[lingua] ? lingua : 'it';
    this.T = TESTI[this.lingua];
    this.alFine = alFine;
    this.alPasso = alPasso; // lo stesso contenuto della lavagna, per chi gioca sullo schermo
    this.attiva = false;
    this.animazioni = [];
    this.t = 0;
    this._lavagnaChiave = '';
    this._lavagnaQuando = -1;
    this._fondoLavagna = null;
    this.caso = creaRumore(1961).caso;
    /** Il servizio: quante pizze sono uscite e con che voti. */
    this.servizio = { fatte: 0, somma: 0, attesa: 0 };
    /** Le comande aperte, in ordine d'arrivo; quella sul banco; i due posti del forno. */
    this.lavori = [];
    this.banco = null;
    this.forno = POSTI_FORNO.map(() => null);
    this.postiForno = POSTI_FORNO;
    this.pala = this._palaFerma();
    this.voti = null;
    this.ricetta = RICETTE.margherita;

    // la fisica dei pezzi: il suolo è tutto quello che sta fermo sul banco
    this.ostacoli = [];
    this.mondo = new Mondo({ suolo: (x, z) => this._suolo(x, z), colla: (x, z) => this._colla(x, z) });
    this.inMano = [null, null];
    mani.suolo = (x, z) => this._suolo(x, z, true); // le mani si fermano sulle stesse cose
    mani.bersagli = [];

    // dove si prende la pala quando sta appoggiata al muro: lungo mezzo metro di manico
    const u = stanza.pala.userData;
    this._manico = [u.presa.clone().lerp(u.riposoP, -0.2), u.presa.clone().lerp(u.riposoP, 0.45)];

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

    // il forno che chiama, davanti agli occhi: chi sta stendendo non guarda né la lavagna né le comande
    const tela2 = document.createElement('canvas');
    tela2.width = 768;
    tela2.height = 96;
    const tr2 = new THREE.CanvasTexture(tela2);
    tr2.colorSpace = THREE.SRGBColorSpace;
    this._richiamoTela = { ctx: tela2.getContext('2d'), trama: tr2 };
    this.richiamo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.045),
      new THREE.MeshBasicMaterial({ map: tr2, transparent: true, depthTest: false, toneMapped: false }),
    );
    this.richiamo.position.set(0, 0.17, -0.7);
    this.richiamo.renderOrder = 20;
    this.richiamo.visible = false;
    testa.add(this.richiamo);
    this._richiamoFino = 0;
  }

  // ---------------------------------------------------------------- com'era prima: una pizza sola

  /** La pizza a cui si sta lavorando: quella sul banco, o quella sulla pala, o la prima nel forno. */
  get pizza() {
    const l = this.banco || this.pala.carico || this.forno.find(Boolean) || this._ultimo;
    return l ? l.pizza : null;
  }

  /** Il passo del banco ('stendi', 'sugo', 'condisci', 'inforna'); senza pizza sul banco, 'forno' o 'attesa'. */
  get fase() {
    if (!this.attiva) return 'ferma';
    if (this.banco) return this.banco.fase;
    return this.pala.carico || this.forno.some(Boolean) ? 'forno' : 'attesa';
  }

  get conti() {
    return this.banco ? this.banco.conti : {};
  }

  get manoPala() {
    return this.pala.mano;
  }

  // ---------------------------------------------------------------- avvio

  _palaFerma() {
    return {
      mano: -1, carico: null, corsa: null, lasciata: null, daMano: false, torna: false, dx: 0, dz: 0, pende: 0,
      x: 0, z: CENTRO.z, giro: 0, avanti: CENTRO.z, alza: 0, presa: 0, raccoglie: false,
      hx: 0, hy: BANCO_Y + 0.2, hz: -0.3, zRif: -0.3, aperta: 0, persa: 0,
      scarto: { lato: 0, avanti: 0 }, da: { p: new THREE.Vector3(), q: new THREE.Quaternion() },
    };
  }

  /** Via una pizza dalla scena. */
  _buttaPizza(l) {
    if (!l || !l.pizza) return;
    if (l.ombra) {
      l.ombra.removeFromParent();
      l.ombra.material.dispose(); // la geometria è di tutte le ombre, il materiale è suo
      l.ombra = null;
    }
    l.pizza.gruppo.removeFromParent();
    l.pizza.butta();
    l.pizza = null;
  }

  /** Via i pezzi sciolti (ciotole e banco): le pizze si tengono i loro. */
  _sgombraPezzi() {
    const s = this.stanza;
    for (const c of this.mondo.corpi) {
      s.scena.remove(c.dati.mesh);
      buttaPezzo(c.dati.mesh);
    }
    this.mondo.corpi.length = 0;
    this.inMano = [null, null];
    for (const segno of this.segni) segno.visible = false;
  }

  /** Via tutto quello della partita prima. */
  _sgombra() {
    this._sgombraPezzi();
    const tutti = new Set([...this.lavori, this.banco, this.pala.carico, ...this.forno, this._ultimo]);
    for (const l of tutti) this._buttaPizza(l);
    this.lavori = [];
    this.banco = null;
    this.forno = POSTI_FORNO.map(() => null);
    this._ultimo = null;
  }

  /** Comincia un servizio: la prima comanda è `idRicetta`, le altre seguono l'ordine di SERVIZIO. */
  nuova(idRicetta = 'margherita') {
    const s = this.stanza;
    this._sgombra();
    const fattibili = SERVIZIO.filter((id) => RICETTE[id] && RICETTE[id].condimenti.every((c) => INGREDIENTI[c.tipo]));
    const prima = RICETTE[idRicetta] ? idRicetta : 'margherita';
    const da = Math.max(0, fattibili.indexOf(prima));
    this._coda = [prima, ...fattibili.slice(da + 1), ...fattibili.slice(0, da)].filter((id, i, tutti) => tutti.indexOf(id) === i);
    this._nComande = 0;
    this._ultimoId = this._ultimoId || 0; // non riparte da capo: un foglietto di prima, ancora appeso, non si confonde col nuovo
    this.servizio = { fatte: 0, somma: 0, attesa: 0 };
    this.manoMestolo = -1;
    this.mestoloMl = 0;
    this.pala = this._palaFerma();
    this.voti = null;
    this._tVoti = -100;
    this.nota = null;
    this.animazioni.length = 0;
    this._ultimoMestolo = null;
    this._copertura = 0;
    this._tMisura = -1;
    this._tRabbocco = 0;
    this._tTonfo = 0;
    this._tCampanello = -10;
    this._mestoloTorna = false;
    this.mani.quotaPuntatore = null;
    for (const mano of this.mani.mani) mano.presa = null;
    s.mestolo.position.copy(s.mestolo.userData.riposoP);
    s.mestolo.quaternion.copy(s.mestolo.userData.riposoQ);
    s.mestolo.userData.sugo.visible = true;
    s.mestolo.userData.sugo.scale.setScalar(1);
    s.colata.visible = false;
    s.pala.position.copy(s.pala.userData.riposoP);
    s.pala.quaternion.copy(s.pala.userData.riposoQ);
    s.campanello.visible = true; // chi vuole la comanda dopo subito, lo suona
    s.preparaCiotole([]);
    this.ostacoli = this._impronte();
    this.suoni.sfrigolio(0);
    this.suoni.cola(0);
    this.attiva = true;
    this._tProssima = this.t + SECONDA_COMANDA;
    this._arriva(true);
    this._mettiSulBanco(this.lavori[0], true);
  }

  /** Le cose ferme sul banco, cartone del passe compreso. */
  _impronte() {
    const lista = this.stanza.impronte().filter((o) => !o.soloProva);
    if (this.passe && this.passe.impronta) lista.push({ ...this.passe.impronta, sopra: 'cartoni' });
    return lista;
  }

  /** La ricetta della comanda che arriverà dopo. */
  get prossima() {
    const inAttesa = this.lavori.find((l) => l.stato === 'attesa');
    return inAttesa ? inAttesa.idRicetta : this._coda[this._nComande % this._coda.length];
  }

  /** Arriva una comanda: resta in attesa finché il banco non è libero. */
  _arriva(zitta = false) {
    const s = this.stanza;
    const id = this._coda[this._nComande % this._coda.length];
    const voluta = RICETTE[id];
    this._nComande++;
    const lavoro = {
      id: ++this._ultimoId, tavolo: 1 + Math.floor(this.caso() * 14), idRicetta: id,
      // solo i condimenti di cui c'è il modello, e non più delle ciotole
      ricetta: { ...voluta, condimenti: voluta.condimenti.filter((c) => INGREDIENTI[c.tipo]).slice(0, s.ciotole.length) },
      nata: this.t, stato: 'attesa', fase: null, pizza: null, ombra: null, conti: {}, posati: [],
      lati: [0, 0], giri: 0, tForno: 0, posto: -1, cx: 0, cz: 0, giroY: 0, rel: 0, avviso: null, voti: null, tServita: 0,
    };
    this.lavori.push(lavoro);
    if (!zitta) {
      this.suoni.comanda();
      this._squilla();
    }
    return lavoro;
  }

  /** Il campanello che dà un colpo. */
  _squilla() {
    const c = this.stanza.campanello;
    this._anima(0.35, (k) => { c.scale.y = 1 - 0.1 * Math.sin(k * Math.PI); }, () => { c.scale.y = 1; });
  }

  /** La pallina di una comanda arriva sul banco, con le ciotole dei suoi condimenti. */
  _mettiSulBanco(l, subito = false) {
    const s = this.stanza;
    this._sgombraPezzi();
    this.ricetta = l.ricetta;
    l.pizza = new Pizza({ lato: this.latoPizza });
    l.pizza.gruppo.position.set(CENTRO.x, BANCO_Y + 0.001, CENTRO.z);
    // il buio di contatto sotto l'orlo: senza, l'impasto sembra appoggiato sopra una fotografia
    l.ombra = s.ombra(1, 0.62);
    l.ombra.position.y = 0.0006;
    l.pizza.gruppo.add(l.ombra);
    s.scena.add(l.pizza.gruppo);
    l.stato = 'banco';
    l.sulBanco = true;
    l.conti = {};
    l.posati = [];
    this.banco = l;
    s.preparaCiotole(l.ricetta.condimenti);
    this.ostacoli = this._impronte();
    l.ricetta.condimenti.forEach((c, i) => this._versaInCiotola(i, c.tipo, Math.max(c.pezzi + SCORTA, this.pieno)));
    this._fase(l, 'stendi');
    if (!subito) {
      // la pallina cade sul banco infarinato
      const g = l.pizza.gruppo;
      this._anima(0.22, (k) => { g.position.y = BANCO_Y + 0.001 + 0.09 * (1 - k) * (1 - k); }, () => {
        this.effetti?.sbuffo(CENTRO.x, BANCO_Y + 0.012, CENTRO.z, 1);
        this.suoni.impasto();
      });
    }
  }

  _fase(l, fase) {
    l.fase = fase;
    this.nota = null;
    this._lavagnaChiave = '';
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
    const b = this.banco;
    if (b && b.sulBanco) {
      const g = b.pizza.gruppo.position;
      const px = x - g.x, pz = z - g.z;
      if (px > -0.2 && px < 0.2 && pz > -0.2 && pz < 0.2) {
        // un pezzo affonda nel pomodoro fino quasi all'impasto; la mano ci passa sopra
        const h = g.y + b.pizza.altezzaIn(px, pz, mani ? 1 : 0.3);
        if (h > y) y = h;
      }
    }
    return y;
  }

  /** Quanto trattiene il suolo: il pomodoro è appiccicoso, l'impasto un po'. */
  _colla(x, z) {
    const b = this.banco;
    if (!b || !b.sulBanco) return 0;
    const g = b.pizza.gruppo.position;
    const px = x - g.x, pz = z - g.z;
    if (Math.hypot(px, pz) >= raggioVerso(b.pizza.impasto, Math.atan2(pz, px))) return 0;
    return Math.min(1, 0.3 + (b.pizza._terreno ? sugoIn(b.pizza.sugo, px, pz) / 1.1 : 0));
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
    if (!this.attiva) return;
    this._arrivi(t);
    const b = this.banco;
    this.mani.premi = !!b && b.fase === 'stendi'; // col puntatore, la mano sta giù sull'impasto solo mentre si stende
    if (b && b.fase === 'stendi') this._stendi(t, dt, b);
    else if (b && b.fase === 'sugo') this._sugo(t, dt, b);
    else if (b && b.fase === 'condisci') this._condisci(b);
    this._pala(t, dt);
    this._cuoci(t, dt);
    this._pezzi(t, dt);
    for (const l of this.lavori) {
      if (!l.pizza) continue;
      l.pizza.aggiorna(dt);
      if (l.ombra) {
        l.ombra.scale.setScalar(raggioMedio(l.pizza.impasto) * 2.32 + 0.012);
        // l'ombra di contatto è per quando sta su un piano largo: sulla pala e nel cartone sporgerebbe nel vuoto
        l.ombra.visible = l.stato === 'banco' || l.stato === 'forno';
      }
    }
    if (this.richiamo.visible && t > this._richiamoFino) this.richiamo.visible = false;
    if (this.nota && this._notaFino && t > this._notaFino) {
      this.nota = null;
      this._notaFino = 0;
      this._lavagnaChiave = '';
    }
    this.passe?.aggiorna(dt);
    this._prese();
    this._faro();
    this._bersagli();
    this._lavagna(t);
    this._foglietti(t);
    this.comande?.aggiorna(t, dt);
    this.effetti?.aggiorna(dt);

    // nessuna mano in vista da un po': lo si dice davanti agli occhi
    if (this.mani.sorgente === 'fotocamera' && !this.mani.inVista) this._senzaMani += dt;
    else this._senzaMani = 0;
    this.avviso.visible = this._senzaMani > 2.5;
  }

  /** Le comande che arrivano, e quella in attesa che passa sul banco appena è libero. */
  _arrivi(t) {
    const s = this.stanza;
    const aperte = this.lavori.filter((l) => l.stato !== 'servita').length;
    // col campanello la comanda dopo arriva subito
    _v.copy(s.campanello.position).setY(BANCO_Y + 0.06);
    let colpo = false, pizzicato = false;
    const sopra = this._sopraCampanello || (this._sopraCampanello = [false, false]);
    this.mani.mani.forEach((mano, i) => {
      const libera = mano.visibile && !this.inMano[i] && this.pala.mano !== i && this.manoMestolo !== i;
      const vicina = libera && Math.hypot(mano.pizzico.x - _v.x, mano.pizzico.z - _v.z) < 0.075;
      const preme = vicina && mano.spinta > 0.02;
      // un colpo dall'alto: la mano era già lì sopra senza toccarlo, e ora quella vera scende di due dita dentro
      // il campanello. Chi lo attraversa basso, andando alle ciotole, non lo suona
      if (preme && sopra[i]) colpo = true;
      sopra[i] = vicina && !preme;
      // o un pizzico sul pomello (non chi sta prendendo un pezzo lì accanto)
      if (vicina && mano.evento === 'preso' && mano.pizzico.distanceTo(_v) < 0.14
        && !(this._pezzoVicino(mano.pizzico) || this._dallaCiotola(mano.pizzico))) pizzicato = true;
    });
    const suonato = t - this._tCampanello > 0.8 && (pizzicato || colpo);
    if (suonato) {
      this._tCampanello = t;
      this.suoni.campanello();
      this._squilla();
    }
    if (suonato && aperte >= APERTE) this._avvisa(this.T.troppe);
    if (aperte < APERTE && (suonato || t >= this._tProssima || aperte === 0)) {
      this._arriva(suonato);
      this._tProssima = t + FRA_COMANDE;
    }
    // il banco è libero (e la pala non ci sta passando sopra): tocca alla prossima
    const P = this.pala;
    const palaSulBanco = P.torna || (P.mano >= 0 && (P.presa < 1 || P.avanti > -0.74));
    if (!this.banco && !palaSulBanco) {
      const l = this.lavori.find((x) => x.stato === 'attesa');
      if (l) this._mettiSulBanco(l);
    }
    // le comande servite restano appese il tempo di leggere il voto
    for (let i = this.lavori.length - 1; i >= 0; i--) {
      const l = this.lavori[i];
      if (l.stato === 'servita' && !l.pizza && t - l.tServita > 5) this.lavori.splice(i, 1);
    }
  }

  /** Il forno chiama: il nome della pizza e cosa vuole, tre secondi davanti agli occhi. */
  _richiama(l, avviso) {
    const { ctx, trama } = this._richiamoTela;
    ctx.clearRect(0, 0, 768, 96);
    ctx.font = "600 46px Oswald, 'Arial Narrow', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = avviso === 'brucia' ? 'rgba(122,22,14,0.86)' : 'rgba(18,12,8,0.78)';
    tondo(ctx, 4, 4, 760, 88, 44);
    ctx.fillStyle = '#f1c15d';
    ctx.fillText(`${l.ricetta.nome[this.lingua]} · ${this.T.avvisi[avviso]}`.toUpperCase(), 384, 50);
    trama.needsUpdate = true;
    this.richiamo.visible = true;
    this._richiamoFino = this.t + 3;
    l._tRichiamo = this.t;
  }

  /** Una riga d'oro sulla lavagna, per qualche secondo. */
  _avvisa(testo, secondi = 4) {
    if (this.nota !== testo) this._lavagnaChiave = '';
    this.nota = testo;
    this._notaFino = this.t + secondi;
  }

  /** Una mano ha appena pizzicato vicino a `punto`? (o ci è arrivata già chiusa) */
  _pizzicaVicino(mano, punto, largo = 0.14, stretto = 0.075) {
    if (!mano.visibile) return false;
    const d = typeof punto === 'number' ? punto : mano.pizzico.distanceTo(punto);
    return (mano.evento === 'preso' && d < largo) || (mano.pizzicoAttivo && d < stretto);
  }

  // ---------------------------------------------------------------- 1 · stendi

  _stendi(t, dt, b) {
    const imp = b.pizza.impasto;
    let cambiato = false;
    this.mani.mani.forEach((mano, i) => {
      if (!mano.visibile || this.pala.mano === i) return;
      if (mano.palmo.y - BANCO_Y > 0.17) return; // la mano è per aria
      // le dita che premono lasciano la fossetta
      if (mano.spinta > 0.0015 && t - (mano._tFossa || 0) > 0.09) {
        mano._tFossa = t;
        const g = mano.visti;
        for (const k of [8, 12, 16]) {
          const x = g[k * 3] - CENTRO.x, z = g[k * 3 + 2] - CENTRO.z;
          if (Math.hypot(x, z) < raggioVerso(imp, Math.atan2(z, x)) - 0.004) b.pizza.premi(x, z, Math.min(1, mano.spinta / 0.01));
        }
      }
      const vel = Math.hypot(mano.velocita.x, mano.velocita.z);
      if (vel < 0.04) return; // ferma non stende
      if (stendi(imp, mano.palmo.x - CENTRO.x, mano.palmo.z - CENTRO.z, Math.min(vel, 1) * dt) > 0) {
        cambiato = true;
        // una manata svelta alza la farina
        if (vel > 0.45 && t - (this._tSbuffo || 0) > 0.5) {
          this._tSbuffo = t;
          this.effetti?.sbuffo(mano.palmo.x, BANCO_Y + 0.02, mano.palmo.z, 0.5);
        }
      }
    });
    if (cambiato) {
      b.pizza.sporca();
      if (t - (this._tImpasto || 0) > 0.35) {
        this._tImpasto = t;
        this.suoni.impasto();
      }
    }
    if (stesaCompleta(imp)) {
      this.suoni.passo();
      // una pizza bianca non ha il pomodoro: dalla stesa si passa alle ciotole
      this._fase(b, b.ricetta.bianca ? 'condisci' : 'sugo');
      if (b.ricetta.bianca) this.nota = this.T.bianca;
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

  _sugo(t, dt, b) {
    const { mestolo, colata } = this.stanza;
    const u = mestolo.userData;
    const mani = this.mani.mani;
    const imp = b.pizza.impasto;
    let cola = 0;
    if (t - this._tMisura > 0.15) {
      this._tMisura = t;
      this._copertura = misuraSugo(b.pizza.sugo, imp).copertura;
    }
    if (this.manoMestolo < 0) {
      if (!this._mestoloTorna) {
        const presa = this._presaMestolo().clone();
        const i = mani.findIndex((mano, k) => this.pala.mano !== k && this._pizzicaVicino(mano, presa));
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
        const alta = c.y - (BANCO_Y + 0.001 + b.pizza.altezzaIn(px, pz));
        // si versa dentro il cornicione, con la paletta bassa: portato alto non cola
        const versa = this.mestoloMl > 0 && d < r - LARGO_CORNICIONE - 0.012 && alta < 0.06;
        if (versa) {
          const q = Math.min(this.mestoloMl, VERSA_ML_S * dt);
          // cola dal labbro davanti
          _w.set(0, 0.006, -0.026).applyQuaternion(mestolo.quaternion).add(c);
          const lx = _w.x - CENTRO.x, lz = _w.z - CENTRO.z;
          b.pizza.versaSugo(lx, lz, q);
          this.mestoloMl -= q;
          cola = 1;
          const giu = BANCO_Y + 0.001 + b.pizza.altezzaIn(lx, lz);
          colata.position.copy(_w);
          colata.scale.set(1, Math.max(0.004, _w.y - giu), 1);
          colata.rotation.y = t * 7;
        }
        // il fondo tocca: tira il pomodoro dove serve
        if (d < r + 0.02 && alta < 0.008) {
          const ul = this._ultimoMestolo;
          if (!ul) this._ultimoMestolo = [px, pz];
          else if (Math.hypot(px - ul[0], pz - ul[1]) > 0.0015) {
            b.pizza.spalmaSugo(px, pz, px - ul[0], pz - ul[1]);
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
          if (this.banco !== b || b.fase !== 'sugo') return;
          this._copertura = misuraSugo(b.pizza.sugo, imp).copertura;
          if (this._copertura >= SUGO_MINIMO) {
            this.suoni.passo();
            this._fase(b, 'condisci');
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
    const b = this.banco;
    const sipuo = !!b && (b.fase === 'condisci' || b.fase === 'inforna');
    mani.forEach((mano, i) => {
      const tiene = this.inMano[i];
      const segno = this.segni[i];
      if (!tiene) {
        // la mano che tiene la pala o il mestolo non prende altro
        if (!sipuo || !mano.visibile || this.pala.mano === i || this.manoMestolo === i) return;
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
    const sulBanco = !!b && b.sulBanco;
    const imp = sulBanco ? b.pizza.impasto : null;
    for (const c of this.mondo.corpi) {
      this._posa(c);
      c.dati.sulla = sulBanco && !c.tenuto && c.fermo && c.p[1] > BANCO_Y && sullaPizza(imp, c.p[0] - CENTRO.x, c.p[2] - CENTRO.z);
      if (c.dati.sulla) conti[c.dati.tipo] = (conti[c.dati.tipo] || 0) + 1;
    }
    if (sulBanco) b.conti = conti;
    for (const urto of this.mondo.urti) {
      if (urto.forza < 0.45 || t - this._tTonfo < 0.045) continue;
      this._tTonfo = t;
      this.suoni.tonfo(urto.forza / 2.4, this._colla(urto.corpo.p[0], urto.corpo.p[2]) > 0.5);
    }

    // una ciotola non resta vuota finché quel condimento serve ancora
    if (sipuo && t - this._tRabbocco > 0.6) {
      this._tRabbocco = t;
      b.ricetta.condimenti.forEach((k, i) => {
        const g = s.ciotole[i];
        if (!g || (conti[k.tipo] || 0) >= k.pezzi || this._nellaCiotola(g) > 0) return;
        if (this.inMano.some((m) => m && m.cosa === 'pezzo' && m.corpo.dati.tipo === k.tipo)) return;
        this._versaInCiotola(i, k.tipo, 2);
      });
    }
  }

  // ---------------------------------------------------------------- 3 · condisci

  _condisci(b) {
    const completa = b.ricetta.condimenti.every((k) => (b.conti[k.tipo] || 0) >= k.pezzi);
    if (completa && !this.inMano.some((m) => m)) {
      this.suoni.passo();
      this._fase(b, 'inforna');
    }
  }

  /** I pezzi fermi sulla pizza diventano suoi: da qui la seguono sulla pala e nel forno. */
  _raccogli(b) {
    for (let i = 0; i < 2; i++) this._lascia(i);
    const g = b.pizza.gruppo.position;
    const imp = b.pizza.impasto;
    const corpi = this.mondo.corpi;
    for (let i = corpi.length - 1; i >= 0; i--) {
      const c = corpi[i];
      const x = c.p[0] - g.x, z = c.p[2] - g.z;
      if (c.p[1] < BANCO_Y || !sullaPizza(imp, x, z)) continue;
      if (c.p[1] - c.ext > g.y + b.pizza.altezzaIn(x, z) + 0.04) continue; // ancora per aria: cadrà sul banco
      corpi.splice(i, 1);
      b.pizza.prendi(c.dati.mesh, c.dati.tipo, x, z, c.p[1] - g.y);
      b.posati.push({ tipo: c.dati.tipo, x, z });
    }
    b.sulBanco = false;
    this.mondo.svegliaTutti();
  }

  // ---------------------------------------------------------------- 4 · la pala e il forno

  /** Il raggio di una pizza, per i conti con la pala. */
  _raggio(l) {
    return raggioMedio(l.pizza.impasto);
  }

  /**
   * Dove deve stare la pala adesso, data la mano che la tiene: posizione del piatto,
   * giro e pendenza. Dentro la bocca il piatto non può sbattere nei piedritti: se
   * serve, si raddrizza.
   */
  _posaPala(P) {
    let posa = posaPala(P.hx, P.hz, P.zRif);
    const r = P.carico ? this._raggio(P.carico) : 0;
    // gli angoli del piatto (e la pizza che porta) passano dalla bocca?
    const passa = (q) => {
      const s = Math.sin(q.giro), c = Math.cos(q.giro);
      for (const [lato, avanti] of [[-LAMA.mezza, LAMA.punta], [LAMA.mezza, LAMA.punta], [-LAMA.mezza, -LAMA.coda], [LAMA.mezza, -LAMA.coda]]) {
        const x = q.x + lato * c + avanti * s, z = q.z + lato * s - avanti * c;
        if (z < BANCO.dietro + 0.01 && z > BANCO.dietro - 0.165 && Math.abs(x) > BOCCA.a - 0.008) return false;
      }
      if (r > 0) {
        // la pizza: dove taglia la faccia interna della bocca non deve essere più larga della bocca
        const dz = Math.max(0, Math.min(r, BANCO.dietro - 0.16 - q.z));
        if (q.z + r > BANCO.dietro - 0.16 && q.z - r < BANCO.dietro && Math.abs(q.x) + Math.sqrt(r * r - dz * dz) > BOCCA.a - 0.004) return false;
      }
      return true;
    };
    if (passa(posa)) return posa;
    // la stessa mano, ma più dritta: il minimo che passa, cercato a metà e metà (dritta del tutto passa sempre)
    let no = 0, si = 1;
    for (let k = 0; k < 11; k++) {
      const m = (no + si) / 2;
      if (passa(posaPala(P.hx, P.hz, P.zRif, m))) si = m;
      else no = m;
    }
    return posaPala(P.hx, P.hz, P.zRif, si);
  }

  /** Mette la pala (l'oggetto) dove dice lo stato `P`: punta a `yPunta`, giro e pendenza. */
  _mettiPala(P, yPunta, pende, esitoP, esitoQ) {
    _q.setFromAxisAngle(SU, -P.giro);
    _p.setFromAxisAngle(DI_LATO, -pende);
    esitoQ.copy(_q).multiply(_p);
    esitoP.set(P.x, yPunta + Math.max(0, Math.sin(pende)) * LAMA.punta, P.z);
  }

  /** Una pizza ferma (sul banco o nel forno) col piatto che le passa sotto: sta in bilico, poi si corica. */
  _adagia(l, piano, yPunta, pende, P = this.pala) {
    const r = this._raggio(l);
    const g = l.pizza.gruppo;
    const a = adagiaSul(P, l.cx, l.cz, r, Math.max(0.004, yPunta + 0.0065 - piano), pende);
    g.position.set(l.cx, piano + 0.002 + a.su, l.cz);
    // il disco sta sul piano che sale di (gx, gz): la sua normale, e poi il suo giro
    _q.setFromUnitVectors(SU, _u.set(-a.gx, 1, -a.gz).normalize());
    _p.setFromAxisAngle(SU, l.giroY);
    g.quaternion.copy(_q).multiply(_p);
    a.r = r;
    return a;
  }

  /** Una pizza ferma nel forno senza pala intorno. */
  _posata(l) {
    const g = l.pizza.gruppo;
    g.position.set(l.cx, FORNO.pianoY + 0.002, l.cz);
    g.quaternion.setFromAxisAngle(SU, l.giroY);
  }

  /** La pizza sulla pala: sta sul piatto e ne prende giro e pendenza. */
  _sullaPala(l) {
    const { pala } = this.stanza;
    const P = this.pala;
    const g = l.pizza.gruppo;
    g.position.set(P.scarto.lato, 0.0068, -P.scarto.avanti).applyQuaternion(pala.quaternion).add(pala.position);
    _p.setFromAxisAngle(SU, l.rel);
    g.quaternion.copy(pala.quaternion).multiply(_p);
  }

  /** La pizza pronta sul banco sale sulla pala: il piatto scende davanti a lei e le scivola sotto. */
  _carica(b, giaInMano) {
    const { pala } = this.stanza;
    const P = this.pala;
    this._raccogli(b);
    b.stato = 'pala';
    b.cx = CENTRO.x;
    b.cz = CENTRO.z;
    b.rel = 0;
    P.carico = b;
    P.raccoglie = true;
    P.daMano = giaInMano; // dalla mano il piatto prima arretra alla sua quota, poi scende: sotto c'è la pizza
    P.presa = 0;
    P.corsa = creaCorsa(CENTRO.z, true);
    P.scarto.lato = P.scarto.avanti = 0;
    P.da.p.copy(pala.position);
    P.da.q.copy(pala.quaternion);
    this.banco = null;
    this._lavagnaChiave = '';
  }

  _pala(t, dt) {
    const { pala } = this.stanza;
    const P = this.pala;
    const mani = this.mani.mani;
    // le pizze ferme nel forno stanno al loro posto (se la pala ci passa sotto, ci pensa più giù)
    for (const l of this.forno) if (l) this._posata(l);

    if (P.mano < 0) {
      if (P.torna) return;
      // si può prendere lungo mezzo metro di manico, non in un punto solo
      const i = mani.findIndex((mano, k) => mano.visibile && !this.inMano[k] && this.manoMestolo !== k
        && this._pizzicaVicino(mano, dalSegmento(mano.pizzico, this._manico[0], this._manico[1]), 0.16, 0.085)
        && !(mano.evento === 'preso' && (this._pezzoVicino(mano.pizzico) || this._dallaCiotola(mano.pizzico))));
      if (i < 0) return;
      const mano = mani[i];
      Object.assign(P, {
        mano: i, zRif: riferimentoPala(mano.pizzico.z), presa: 0, aperta: 0, persa: 0, alza: 0, lasciata: null, dx: 0, dz: 0,
        hx: mano.pizzico.x, hy: mano.pizzico.y, hz: mano.pizzico.z, carico: null, corsa: null, raccoglie: false,
      });
      P.da.p.copy(pala.position);
      P.da.q.copy(pala.quaternion);
      this.suoni.tocco();
      // la pizza pronta sale subito sulla pala, se in forno c'è un posto per lei
      const b = this.banco;
      if (b && b.fase === 'inforna' && this.forno.some((x) => !x)) this._carica(b, false);
      return;
    }

    // ---- la mano che la tiene
    let mano = mani[P.mano];
    if (!mano.visibile) {
      // la mano è uscita di vista: la pala resta dov'è, e passa all'altra solo se quella stringe sul manico
      // (succede anche quando la fotocamera scambia una mano per l'altra)
      const altra = mani[1 - P.mano];
      P.persa += dt;
      // «sul manico»: a una spanna dalla retta che va dal piatto a dove lo teneva la mano di prima,
      // e non più di due palmi più avanti o più indietro
      const yPiatto = FORNO.pianoY + PUNTA_SU + P.alza;
      _v.set(P.hx - P.x, P.hy - yPiatto, P.hz - P.z);
      const finoAllaMano = _v.length() || 1;
      _v.divideScalar(finoAllaMano);
      _w.set(altra.pizzico.x - P.x, altra.pizzico.y - yPiatto, altra.pizzico.z - P.z);
      const lungoIlManico = _w.dot(_v);
      const sulManico = Math.abs(lungoIlManico - finoAllaMano) < 0.2 && _w.addScaledVector(_v, -lungoIlManico).length() < 0.14;
      if (altra.visibile && altra.pizzicoAttivo && sulManico && P.persa > 0.3 && !this.inMano[1 - P.mano] && this.manoMestolo !== 1 - P.mano) {
        // la prende dov'è: il piatto non si muove, e da lì segue la mano nuova
        P.dx = altra.pizzico.x - P.hx;
        P.dz = altra.pizzico.z - P.hz;
        mani[P.mano].presa = null;
        P.mano = 1 - P.mano;
        mano = altra;
        P.persa = 0;
      }
    } else P.persa = 0;
    if (mano.visibile) {
      const k = Math.min(1, dt * 9);
      P.hx += (mano.pizzico.x - P.dx - P.hx) * k;
      P.hy += (mano.pizzico.y - P.hy) * k;
      P.hz += (mano.pizzico.z - P.dz - P.hz) * k;
    }
    const posa = this._posaPala(P);
    P.x = posa.x;
    P.z = posa.z;
    P.giro = posa.giro;
    P.avanti = zPala(P.hz, P.zRif);

    // ---- le pizze ferme nel forno: quella sotto il piatto si solleva, le altre si scavalcano
    let scavalca = 0;
    const sotto = [];
    const arriva = P.presa < 1; // sta ancora volando dal muro alla mano
    for (const l of this.forno) {
      if (!l) continue;
      const r = this._raggio(l);
      const dove = nelPiatto(P, l.cx, l.cz);
      const dal = dalPiatto(dove);
      if (l === P.lasciata) {
        // il piatto le sta uscendo da sotto; uscito, la prossima volta la riprende
        if (dal < r) sotto.push(l);
        else P.lasciata = null;
        l.sottoPala = null;
        continue;
      }
      if (dal >= r + 0.05) {
        l.sottoPala = null; // l'ha passata
        continue;
      }
      if (!l.sottoPala) {
        // primo contatto. Le va sotto il piatto vuoto che arriva basso, di punta o col bordo vicino alla punta;
        // con una pizza sopra, ancora alto da uno scavalco, col bordo verso il manico (che sale), o se sta
        // ancora arrivando dal muro e le atterrerebbe addosso, la scavalca
        const bordo = PUNTA_SU + 0.0065 + Math.tan(P.pende) * (LAMA.punta - limita(dove.avanti, -LAMA.coda, LAMA.punta));
        l.sottoPala = P.carico || arriva || P.alza > 0.002 || bordo > 0.022 ? 'sopra' : 'sotto';
      }
      if (l.sottoPala === 'sopra') scavalca = 1;
      else if (dal < r) sotto.push(l);
    }
    // su in fretta (la pizza è lì), giù con calma
    P.alza += (scavalca * SCAVALCA - P.alza) * Math.min(1, dt * (scavalca ? 22 : 9));
    const yPunta = FORNO.pianoY + PUNTA_SU + P.alza;
    // il manico passa per la mano: la pala pende di conseguenza, con la punta che resta giù
    const lontana = Math.max(0.3, Math.hypot(P.hx - P.x, P.hz - P.z) + LAMA.punta);
    const pende = limita(Math.atan2(P.hy - yPunta, lontana), 0, 0.1); // mai con la coda più bassa della punta: sotto c'è la soglia
    P.pende = pende;

    // ---- l'arrivo: dalla parete alla mano. Con una pizza pronta sul banco, prima le va sotto
    if (arriva) P.presa = Math.min(1, P.presa + dt / (P.raccoglie ? 0.85 : 0.4));
    const morbido = (a, b, x) => scalino(a, b, x);
    if (arriva && P.raccoglie) {
      const l = P.carico;
      const yBanco = BANCO_Y + 0.006;
      const k = P.presa;
      if (k < 0.72) {
        // 1: scende piatta davanti alla pizza; 2: le scivola sotto
        const giu = morbido(0, 0.42, k), sottoK = morbido(0.42, 0.72, k);
        _w.set(CENTRO.x, yBanco, CENTRO.z + 0.445 - 0.435 * sottoK);
        pala.position.lerpVectors(P.da.p, _w, P.daMano ? morbido(0, 0.3, k) : giu);
        if (P.daMano) pala.position.y = P.da.p.y + (yBanco - P.da.p.y) * morbido(0.26, 0.42, k);
        pala.quaternion.slerpQuaternions(P.da.q, IDENTITA, giu);
        // finché è per aria la pizza non si muove; poi si solleva da una parte man mano che il piatto entra
        if (giu >= 1) this._adagia(l, BANCO_Y, yBanco - 0.0005, 0, { x: pala.position.x, z: pala.position.z, giro: 0 });
        P.scarto.avanti = 0.01;
      } else {
        // 3: su, alla quota a cui viaggia, verso dove la vuole la mano
        const su = morbido(0.72, 1, k);
        this._mettiPala(P, yPunta, pende, _v, _q);
        _w.set(CENTRO.x, yBanco, CENTRO.z + 0.01);
        pala.position.lerpVectors(_w, _v, su);
        pala.quaternion.slerpQuaternions(IDENTITA, _q.clone(), su);
        this._sullaPala(l);
      }
      return;
    }
    this._mettiPala(P, yPunta, pende, _v, _q);
    if (arriva) {
      const k = morbido(0, 1, P.presa);
      pala.position.lerpVectors(P.da.p, _v, k);
      pala.quaternion.slerpQuaternions(P.da.q, _q.clone(), k);
    } else {
      pala.position.copy(_v);
      pala.quaternion.copy(_q);
    }

    // ---- le pizze col piatto sotto: stanno in bilico; quella a cui la punta arriva al bordo lontano è ripresa
    // (mentre la pala arriva dal muro il piatto non è ancora lì: restano posate)
    if (!arriva) for (const l of sotto) {
      const m = this._adagia(l, FORNO.pianoY, yPunta, pende);
      if (!P.carico && l !== P.lasciata && m.avanti <= LAMA.punta - m.r + 0.01 && m.avanti > m.r - LAMA.coda - 0.03 && Math.abs(m.lato) < 0.12) {
        this.forno[l.posto] = null;
        l.posto = -1;
        l.sottoPala = null;
        l.stato = 'pala';
        l.rel = l.giroY + P.giro;
        P.carico = l;
        P.corsa = creaCorsa(P.avanti, false);
        P.scarto.lato = m.lato;
        P.scarto.avanti = m.avanti;
        this.suoni.tocco();
        this._lavagnaChiave = '';
      }
    }

    // ---- la pizza sulla pala
    const l = P.carico;
    if (l) {
      // scivola al centro del piatto
      const k = Math.min(1, dt * 5);
      P.scarto.lato -= P.scarto.lato * k;
      P.scarto.avanti -= P.scarto.avanti * k;
      this._sullaPala(l);
      const evento = passoCorsa(P.corsa, P.avanti);
      if (evento === 'deposta') this._deponi(l);
      else if (evento === 'fuori' && (!this.passe || this.passe.libero)) this._servi(l);
      else if (evento === 'fuori') this._avvisa(this.T.cartoneVia, 2); // il cartone di prima sta partendo: resta sulla pala un momento
      else if (P.corsa.fresca && P.corsa.min < FORNO.depositoDa && postoLibero(this.forno, P.x, P.z) < 0) this._avvisa(this.T.fornoPieno);
    }

    // ---- vuota e in mano, tornata sopra il banco dove aspetta una pizza pronta: la carica
    const pronta = this.banco;
    if (!P.carico && !arriva && !P.lasciata && pronta && pronta.fase === 'inforna' && this.forno.some((x) => !x)
      && P.avanti > -0.5 && Math.abs(P.x - CENTRO.x) < 0.1 && mano.visibile && mano.pizzicoAttivo) {
      this._carica(pronta, true);
      return;
    }

    // ---- a mani aperte, vuota e fuori dal forno, torna alla parete
    if (!P.carico && !arriva) {
      if (mano.visibile && !mano.pizzicoAttivo) P.aperta += dt;
      else if (mano.visibile) P.aperta = 0;
      const fuori = P.avanti > BANCO.dietro + 0.04 && !P.lasciata;
      if (fuori && (P.aperta > 0.35 || P.persa > 1.5)) this._posaLaPala();
    } else P.aperta = 0;
  }

  /** La pala torna appoggiata al muro. */
  _posaLaPala() {
    const { pala } = this.stanza;
    const P = this.pala;
    const u = pala.userData;
    const daP = pala.position.clone(), daQ = pala.quaternion.clone();
    this.mani.mani[P.mano].presa = null;
    P.mano = -1;
    P.torna = true;
    P.alza = 0;
    this._anima(0.5, (k) => {
      pala.position.lerpVectors(daP, u.riposoP, k);
      pala.position.y += Math.sin(k * Math.PI) * 0.06;
      pala.quaternion.slerpQuaternions(daQ, u.riposoQ, k);
    }, () => { P.torna = false; });
  }

  /** Tirata indietro la pala, la pizza resta nel forno: nel posto libero più vicino. Se c'era già stata, girata. */
  _deponi(l) {
    const P = this.pala;
    const i = postoLibero(this.forno, P.x, P.z);
    // il posto sotto il piatto: se c'è già una pizza non la si lascia lì sopra
    const sotto = Math.hypot(P.x - POSTI_FORNO[0].x, P.z - POSTI_FORNO[0].z) <= Math.hypot(P.x - POSTI_FORNO[1].x, P.z - POSTI_FORNO[1].z) ? 0 : 1;
    if (i < 0 || this.forno[sotto]) {
      // resta sulla pala, e la corsa ricomincia
      P.corsa = creaCorsa(P.avanti, P.corsa.fresca);
      this._avvisa(i < 0 ? this.T.fornoPieno : this.T.postoPreso);
      return;
    }
    const g = l.pizza.gruppo;
    const eraFresca = P.corsa.fresca;
    l.stato = 'forno';
    l.fase = null;
    l.posto = i;
    this.forno[i] = l;
    // resta dov'è il piatto, e mentre la pala se ne va scivola al suo posto
    l.cx = g.position.x;
    l.cz = g.position.z;
    l.giroY = l.rel - P.giro;
    const da = { x: l.cx, z: l.cz, giro: l.giroY };
    const a = POSTI_FORNO[i];
    if (!eraFresca) l.giri++;
    this._anima(0.4, (k) => {
      l.cx = da.x + (a.x - da.x) * k;
      l.cz = da.z + (a.z - da.z) * k;
      if (!eraFresca) l.giroY = da.giro + Math.PI * k; // rimessa giù: mezzo giro, e ora guarda il fuoco con l'altra metà
    });
    P.carico = null;
    P.corsa = null;
    P.lasciata = l;
    this.nota = null;
    this.suoni.posa();
    this.effetti?.faville(a.x, FORNO.pianoY + 0.02, a.z, 5);
    this._lavagnaChiave = '';
  }

  /** Il forno cuoce: le pizze ferme ai loro posti, e quella sulla pala finché è dentro. */
  _cuoci(t, dt) {
    const P = this.pala;
    let dentro = 0;
    const cuoce = (l) => {
      cuociLati(l.lati, l.giri, dt);
      l.tForno += dt;
      dentro++;
      if (t - (l._tVista || -1) > 0.4) {
        l._tVista = t;
        l.pizza.cuoci(l.lati);
      }
      const avviso = avvisoCottura(l.lati, l.giri);
      if (avviso !== l.avviso) {
        l.avviso = avviso;
        if (avviso) {
          this.suoni.avviso(avviso);
          this._richiama(l, avviso);
        }
        this._lavagnaChiave = '';
      } else if (avviso === 'brucia' && t - (l._tRichiamo || 0) > 6) {
        // sta bruciando e nessuno la toglie: lo ripete
        this.suoni.avviso(avviso);
        this._richiama(l, avviso);
      }
      if (avviso === 'brucia') this.effetti?.fumo(l.pizza.gruppo.position.x, FORNO.pianoY + 0.03, l.pizza.gruppo.position.z, 1, dt);
    };
    for (const l of this.forno) if (l) cuoce(l);
    if (P.carico && !P.corsa.fresca && P.z < FORNO.boccaZ) cuoce(P.carico);
    this.suoni.sfrigolio(Math.min(1.4, dentro * 0.8));
    // la pizza appena servita fuma nel cartone
    for (const l of this.lavori) {
      if (l.stato === 'servita' && l.pizza && t - l.tServita < 4.5 && t - l.tServita > 0.5) {
        const p = l.pizza.gruppo.position;
        this.effetti?.vapore(p.x, p.y + 0.02, p.z, 0.7, dt);
      }
    }
  }

  /** Fuori dal forno: i voti, e la pizza vola nel cartone del passe. */
  _servi(l) {
    const s = this.stanza;
    const P = this.pala;
    l.pizza.cuoci(l.lati);
    const m = misuraSugo(l.pizza.sugo, l.pizza.impasto);
    const voti = {
      stesa: votoStesa(l.pizza.impasto),
      sugo: l.ricetta.bianca ? null : votoSugo(m),
      condimento: votoCondimento(l.posati, l.pizza.impasto, l.ricetta.condimenti),
      cottura: votoCotturaLati(l.lati),
    };
    l.voti = {
      ...voti,
      totale: votoFinale(voti),
      cottura_stato: statoCottura((l.lati[0] + l.lati[1]) / 2),
      ricetta: l.ricetta.id,
      giri: l.giri,
      attesa: Math.round(this.t - l.nata),
      prossima: RICETTE[this.prossima].nome[this.lingua],
    };
    l.voti.fascia = fascia(l.voti.totale);
    l.stato = 'servita';
    l.tServita = this.t;
    l.avviso = null;
    this.voti = l.voti;
    this._tVoti = this.t;
    this._ultimo = l;
    this.servizio.fatte++;
    this.servizio.somma += l.voti.totale;
    this.servizio.attesa += this.t - l.nata; // dalla comanda al cartone
    P.carico = null;
    P.corsa = null;
    // dalla pala al cartone, con un arco
    const g = l.pizza.gruppo;
    const da = g.position.clone(), daQ = g.quaternion.clone();
    const a = this.passe ? this.passe.dentro.clone() : _v.set(POSTI.cartoni[0], BANCO_Y + 0.176, POSTI.cartoni[1]).clone();
    const dritta = new THREE.Quaternion().setFromAxisAngle(SU, l.rel - P.giro);
    this._anima(0.5, (k) => {
      g.position.lerpVectors(da, a, k);
      g.position.y += Math.sin(k * Math.PI) * 0.09;
      g.quaternion.slerpQuaternions(daQ, dritta, k);
    }, () => {
      const via = () => this._buttaPizza(l);
      if (this.passe) this.passe.servi(g, { attesa: 5, alFine: via });
      else this._anima(5, () => {}, via);
      this.suoni.tonfo(0.5);
    });
    this.suoni.sfornata();
    this._lavagnaChiave = '';
    this.alFine(l.voti);
    void s;
  }

  // ---------------------------------------------------------------- come si disegnano le mani sugli attrezzi

  /** Dice alle mani cosa stanno tenendo: si disegnano strette sul manico, non ricostruite dal sensore. */
  _prese() {
    const { pala, mestolo } = this.stanza;
    const P = this.pala;
    this.mani.mani.forEach((mano, i) => {
      let presa = null;
      if (P.mano === i && P.presa >= 1) {
        // sul manico della pala, nel punto più vicino alla mano vera
        _u.set(0, 0, 1).applyQuaternion(pala.quaternion);
        const lungo = limita(_w.copy(mano.pizzico).sub(pala.position).dot(_u), 0.23, 1.05);
        presa = mano._presaPala || (mano._presaPala = { tipo: 'manico', punto: new THREE.Vector3(), asse: new THREE.Vector3(), raggio: 0.0135 });
        presa.punto.copy(pala.position).addScaledVector(_u, lungo);
        presa.asse.copy(_u).negate();
      } else if (this.manoMestolo === i) {
        presa = mano._presaMestolo || (mano._presaMestolo = { tipo: 'manico', punto: new THREE.Vector3(), asse: new THREE.Vector3(), raggio: 0.007 });
        presa.punto.copy(this._presaMestolo());
        presa.asse.copy(mestolo.userData.presa).normalize().negate().applyQuaternion(mestolo.quaternion);
      } else if (this.inMano[i] && this.inMano[i].cosa === 'pezzo') {
        presa = mano._presaPezzo || (mano._presaPezzo = { tipo: 'pezzo', raggio: 0.01 });
        presa.raggio = this.inMano[i].corpo.r;
      }
      mano.presa = presa;
    });
  }

  // ---------------------------------------------------------------- «pizzica qui»

  /** L'anello d'oro attorno a quello che si deve prendere adesso. */
  _faro() {
    const s = this.stanza;
    const f = s.faro;
    const b = this.banco;
    const P = this.pala;
    let raggio = 0.03;
    f.visible = true;
    // una pizza in forno che chiama viene prima di tutto il resto
    const chiama = this.forno.some((l) => l && l.avviso);
    if (P.mano < 0 && !P.torna && (chiama || (b && b.fase === 'inforna'))) {
      f.position.copy(s.pala.userData.presa);
      raggio = 0.04;
    } else if (b && b.fase === 'sugo' && this.manoMestolo < 0 && !this._mestoloTorna) f.position.copy(this._presaMestolo());
    else if (b && b.fase === 'sugo' && this.manoMestolo >= 0 && this.mestoloMl <= 0.5 && this._copertura < SUGO_PIENO) {
      // mestolo vuoto: l'anello va sull'orlo della pentola
      f.position.set(POSTI.pentola[0], BANCO_Y + PENTOLA.alta + 0.006, POSTI.pentola[1]);
      raggio = PENTOLA.raggio + 0.004;
    } else if (b && b.fase === 'condisci') {
      const i = b.ricetta.condimenti.findIndex((k) => (b.conti[k.tipo] || 0) < k.pezzi);
      if (i >= 0 && !this.inMano.some((m) => m)) {
        f.position.copy(s.ciotole[i].position).setY(BANCO_Y + CIOTOLA.alta + 0.005);
        raggio = CIOTOLA.raggio + 0.004;
      } else f.visible = false;
    } else f.visible = false;
    f.userData.raggio = raggio;
  }

  /** Col puntatore: i punti a cui la mano si porta in quota quando ci passa sopra. */
  _bersagli() {
    const bersagli = this.mani.bersagli;
    bersagli.length = 0;
    if (this.mani.sorgente !== 'mouse') return;
    const s = this.stanza;
    const b = this.banco;
    const P = this.pala;
    if (b && b.fase === 'sugo' && this.manoMestolo < 0) bersagli.push(this._presaMestolo().clone());
    if (b && (b.fase === 'condisci' || b.fase === 'inforna') && P.mano < 0) {
      for (const c of this.mondo.corpi) if (!c.tenuto && c.p[1] > BANCO_Y) bersagli.push(_v.set(c.p[0], c.p[1] + c.ext, c.p[2]).clone());
    }
    if (P.mano < 0 && ((b && b.fase === 'inforna') || this.forno.some(Boolean))) {
      const u = s.pala.userData;
      for (const k of [-0.15, 0, 0.2, 0.4]) bersagli.push(u.presa.clone().lerp(u.riposoP, k));
    }
    bersagli.push(s.campanello.position.clone().setY(BANCO_Y + 0.06));
  }

  // ---------------------------------------------------------------- i foglietti delle comande

  _foglietti() {
    if (!this.comande) return;
    const T = this.T;
    const zona = [COTTURA.cotta / COTTURA.bruciata, COTTURA.giustaFino / COTTURA.bruciata];
    const lista = this.lavori.map((l) => {
      const inForno = l.stato === 'forno' || (l.stato === 'pala' && l.tForno > 0);
      return {
        id: l.id, tavolo: l.tavolo, nome: l.ricetta.nome[this.lingua], pomodoro: !l.ricetta.bianca,
        condimenti: l.ricetta.condimenti.map((k) => ({
          nome: T.condimenti[k.tipo] || k.tipo, su: k.pezzi,
          fatti: l.stato === 'banco' ? Math.min(k.pezzi, l.conti[k.tipo] || 0) : l.stato === 'attesa' ? 0 : k.pezzi,
        })),
        stato: l.stato === 'pala' ? (inForno ? 'forno' : 'banco') : l.stato,
        passo: l.stato === 'banco' ? l.fase : l.stato === 'pala' && !inForno ? 'inforna' : null,
        attesa: this.t - l.nata,
        cottura: inForno ? { lati: [limita(l.lati[0] / COTTURA.bruciata, 0, 1), limita(l.lati[1] / COTTURA.bruciata, 0, 1)], zona, avviso: l.avviso } : null,
        voto: l.voti ? l.voti.totale : null, fascia: l.voti ? l.voti.fascia : 0,
      };
    });
    this.comande.mostra(lista);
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
    const b = this.banco, P = this.pala;
    const cotte = (l) => (l.lati[0] + l.lati[1]) / 2;
    const inForno = this.forno.filter(Boolean).concat(P.carico && !P.corsa.fresca ? [P.carico] : []);
    const forno = inForno.map((l) => ({ nome: l.ricetta.nome[this.lingua], stato: T.cottura[statoCottura(cotte(l))], avviso: l.avviso ? T.avvisi[l.avviso] : null }));
    if (this.voti && this.t - this._tVoti < MOSTRA_VOTO) return { voti: this.voti, servizio: this.servizio, forno };
    let chiave, lavoro = b;
    if (P.carico) {
      lavoro = P.carico;
      chiave = !P.corsa.fresca ? 'sforna' : P.avanti < FORNO.boccaZ + 0.1 ? 'lascia' : 'inforna2';
    } else if (b) chiave = b.fase;
    else chiave = inForno.length ? 'forno' : 'attesa';
    const [titolo, riga] = T.passi[chiave] || ['', ''];
    const c = {
      titolo, riga: this.nota || riga, barra: null, zona: null, segni: null, coda: null, lista: null,
      comanda: lavoro ? lavoro.ricetta.nome[this.lingua] : '', forno,
    };
    if (chiave === 'stendi') c.barra = progressoStesa(b.pizza.impasto);
    else if (chiave === 'sugo') {
      c.barra = limita((this._copertura || 0) / SUGO_PIENO, 0, 1);
      if (this.manoMestolo >= 0 && this.mestoloMl <= 0.5 && this._copertura < SUGO_PIENO) c.riga = T.mestoloVuoto;
    } else if (chiave === 'condisci' || chiave === 'inforna') {
      c.lista = b.ricetta.condimenti.map((k) => ({
        nome: T.condimenti[k.tipo] || k.tipo, fatti: Math.min(k.pezzi, b.conti[k.tipo] || 0), su: k.pezzi,
      }));
      c.coda = c.lista.map((k) => `${k.nome} ${k.fatti}/${k.su}`).join('   ');
    } else if (chiave === 'sforna' || chiave === 'forno') {
      // la cottura di quella che ha più fretta: quella sulla pala, o quella più avanti
      const l = P.carico || inForno.slice().sort((x, y) => cotte(y) - cotte(x))[0];
      const lati = l.lati;
      c.comanda = l.ricetta.nome[this.lingua];
      c.barra = limita(cotte(l) / COTTURA.bruciata, 0, 1);
      c.segni = [limita(lati[0] / COTTURA.bruciata, 0, 1), limita(lati[1] / COTTURA.bruciata, 0, 1)];
      c.zona = [COTTURA.cotta / COTTURA.bruciata, COTTURA.giustaFino / COTTURA.bruciata];
      c.coda = T.cottura[statoCottura(cotte(l))] + (l.avviso ? ` · ${T.avvisi[l.avviso]}` : '');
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
        const attesa = Math.round(c.servizio.attesa / c.servizio.fatte);
        ctx.fillText(this.T.servizio.replace('{n}', c.servizio.fatte).replace('{m}', Math.round(c.servizio.somma / c.servizio.fatte))
          .replace('{a}', `${Math.floor(attesa / 60)}:${String(attesa % 60).padStart(2, '0')}`), 976, 420);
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
      ctx.fillStyle = this.nota && c.riga === this.nota ? ORO : TENUE;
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
    if (c.forno && c.forno.length && !c.voti && !c.zona) {
      // in fondo: le pizze che stanno cuocendo, e cosa chiedono
      ctx.textAlign = 'left';
      ctx.font = "600 34px Oswald, 'Arial Narrow', 'Helvetica Neue', sans-serif";
      let x = 48;
      ctx.fillStyle = TENUE;
      ctx.fillText(this.T.forno.toUpperCase(), x, 438);
      x += ctx.measureText(this.T.forno.toUpperCase()).width + 26;
      ctx.font = "400 32px Inter, 'Helvetica Neue', Arial, sans-serif";
      for (const f of c.forno) {
        const scritta = `${f.nome} · ${f.avviso || f.stato}`;
        ctx.fillStyle = f.avviso ? ORO : GESSO;
        ctx.fillText(scritta, x, 438);
        x += ctx.measureText(scritta).width + 40;
      }
    }
    trama.needsUpdate = true;
  }

  butta() {
    this._sgombra();
    for (const segno of this.segni) segno.removeFromParent();
    for (const mano of this.mani.mani) mano.presa = null;
    this.mani.suolo = null;
    for (const m of [this.avviso, this.richiamo]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    }
    this.comande?.butta();
    this.effetti?.butta();
    this.passe?.butta();
  }
}
