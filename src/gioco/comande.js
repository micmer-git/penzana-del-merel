// Mani in pasta — le comande: i foglietti appesi alla barra portacomande, sul muro
// del forno a sinistra della lavagna. La partita dice cosa c'è (`mostra`), qui si
// disegna e si muove: il foglietto nuovo scorre sulla barra e dondola, quello servito
// prende il timbro col voto e dopo qualche secondo se ne va, gli altri scalano.
//
// · La comanda più vecchia è la più vicina alla lavagna: è quella che scotta, e sta
//   dove la testa si gira meno. Le nuove entrano dal fondo della barra, a sinistra.
// · Si leggono da più di un metro, di sbieco, attraverso due lenti: il nome ha lettere
//   alte due centimetri e mezzo, e l'avviso del forno è una fascia piena, non una riga.
// · Cinque chiamate di disegno in tutto: la barra, le tre mollette (istanziate), tre
//   foglietti. Una tela si ridisegna solo quando quello che dice cambia.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** La barra (metri, mondo): il muro del forno è a z = −0.8, lei ne sta staccata due centimetri. */
const BARRA = { da: -1.17, a: -0.52, y: 1.905, z: -0.78, raggio: 0.008 };
/** I tre posti, dal più vicino alla lavagna al più lontano. */
const POSTI_X = [-0.64, -0.845, -1.05];
const FOGLIO = { largo: 0.19, alto: 0.27 };
/** Il foglietto pende da sotto la barra, un filo più avanti del suo asse. */
const Y_FOGLIO = BARRA.y - BARRA.raggio;
const Z_FOGLIO = BARRA.z + 0.006;
/**
 * Quanto i foglietti guardano verso chi gioca. Poco: visti di sbieco, girandoli di più
 * il bordo di uno copre il margine di quello accanto (fra due foglietti c'è un dito).
 */
const GIRO = 0.06;
/** Verso il muro il foglietto ha un centimetro: più in là non dondola. */
const CONTRO_IL_MURO = -0.03;
/** Quanto resta appeso un foglietto timbrato; meno, se una comanda nuova aspetta il posto. */
const DOPO_IL_TIMBRO = 4;
const DOPO_IL_TIMBRO_IN_CODA = 1.5;
/** Da dove entra una comanda nuova: il fondo della barra, a sinistra. */
const X_ARRIVO = BARRA.da + 0.05;

const TITOLO = "Oswald, 'Arial Narrow', 'Helvetica Neue', sans-serif";
const TESTO = "Inter, 'Helvetica Neue', Arial, sans-serif";
const NERO = '#1c1915', GRIGIO = '#6f675b', ROSSO = '#b3261e', ROSSO_SCURO = '#8a1410', ORO = '#d7a02e', VERDE = '#23703f', BLU = '#27408b';
/** L'inchiostro del timbro, per fascia di voto. */
const INCHIOSTRO = [ROSSO, BLU, VERDE, VERDE];

const PAROLE = {
  it: {
    tavolo: 'Tavolo', attesa: 'in attesa', banco: 'sul banco', forno: 'in forno', servita: 'servita',
    passi: { stendi: 'Stendi', sugo: 'Pomodoro', condisci: 'Condisci', inforna: 'Inforna' },
    avvisi: { gira: 'Gira', pronta: 'Pronta', brucia: 'Brucia' },
    bianca: 'bianca, senza pomodoro',
    fasce: ['Da rifare', 'Onesta', 'Buona', 'Da Penzana'],
  },
  en: {
    tavolo: 'Table', attesa: 'waiting', banco: 'on the counter', forno: 'in the oven', servita: 'served',
    passi: { stendi: 'Stretch', sugo: 'Tomato', condisci: 'Top it', inforna: 'Into the oven' },
    avvisi: { gira: 'Turn', pronta: 'Ready', brucia: 'Burning' },
    bianca: 'white, no tomato',
    fasce: ['Try again', 'Honest', 'Good', 'Penzana-grade'],
  },
};
const PASSI = ['stendi', 'sugo', 'condisci', 'inforna'];

const limita = (v, a, b) => Math.min(b, Math.max(a, v));
const tempo = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
/** Rettangolo con gli angoli tondi; sui browser senza roundRect resta squadrato. */
function tondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** Un numero a caso ripetibile: la carta è la stessa a ogni partita. */
function creaCaso(seme) {
  let s = seme >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Il foglio bianco del blocchetto: carta calda, un filo stropicciata, con le righe. */
function cartaBianca(W, H) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const k = W / 512;
  ctx.scale(k, k);
  ctx.fillStyle = '#f3eee1';
  ctx.fillRect(0, 0, 512, 728);
  const caso = creaCaso(77);
  // la carta non è di un colore solo: aloni larghi, più caldi o più grigi
  for (let i = 0; i < 26; i++) {
    const x = caso() * 512, y = caso() * 728, r = 60 + caso() * 170;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const scuro = caso() < 0.6;
    g.addColorStop(0, scuro ? `rgba(128,104,70,${0.03 + caso() * 0.04})` : `rgba(255,255,250,${0.1 + caso() * 0.1})`);
    g.addColorStop(1, 'rgba(128,104,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // le pieghe di quando è stato strappato dal blocchetto: una riga di luce accanto a una d'ombra
  for (let i = 0; i < 4; i++) {
    const x0 = caso() * 512, y0 = caso() * 728, a = (caso() - 0.5) * 1.6, l = 220 + caso() * 380;
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    for (const [sposta, colore] of [[0, 'rgba(90,72,48,0.085)'], [2.2, 'rgba(255,255,255,0.3)']]) {
      ctx.strokeStyle = colore;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0 - dx / 2, y0 - dy / 2 + sposta);
      ctx.lineTo(x0 + dx / 2, y0 + dy / 2 + sposta);
      ctx.stroke();
    }
  }
  // le righe del blocchetto, dove il cameriere scrive i condimenti
  ctx.strokeStyle = 'rgba(64,96,140,0.2)';
  ctx.lineWidth = 1.5;
  for (let y = 264; y <= 470; y += 44) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(488, y);
    ctx.stroke();
  }
  // in fondo la carta si imbarca e prende meno luce; in cima resta lo strappo
  const ombra = ctx.createLinearGradient(0, 0, 0, 728);
  ombra.addColorStop(0, 'rgba(70,52,30,0.1)');
  ombra.addColorStop(0.06, 'rgba(70,52,30,0)');
  ombra.addColorStop(0.8, 'rgba(70,52,30,0)');
  ombra.addColorStop(1, 'rgba(70,52,30,0.12)');
  ctx.fillStyle = ombra;
  ctx.fillRect(0, 0, 512, 728);
  ctx.fillStyle = 'rgba(70,52,30,0.32)';
  for (let x = 14; x < 512; x += 20) ctx.fillRect(x, 7, 9, 2.5);
  return c;
}

export class Comande {
  /**
   * @param scena     dove appendere barra e foglietti
   * @param opzioni   `lingua` ('it' | 'en'); `piccola`: sul telefono le tele sono la metà;
   *                  `materiali`: quelli della stanza, se ci sono (si usa `ferro` per le mollette);
   *                  `luce`: quanta luce propria tiene la carta, per leggersi nel buio della cucina;
   *                  `ombre`: i foglietti fanno ombra sul muro (una chiamata in più a foglietto per
   *                  ogni luce con le ombre: spento, tutto il resto sta in cinque chiamate).
   */
  constructor(scena, { lingua = 'it', piccola = false, materiali = null, luce = 0.24, ombre = false } = {}) {
    this.scena = scena;
    this.P = PAROLE[lingua] || PAROLE.it;
    this.luce = luce;
    this._t = 0;
    /** Le comande già timbrate e volate via che la partita tiene ancora in lista. */
    this._andati = new Set();
    this._visti = new Set();
    this._inCoda = false;
    this._capi = new Map();
    this._suoi = []; // quello che va buttato alla fine

    this.gruppo = new THREE.Group();
    this.gruppo.name = 'comande';

    // ---- la barra: un tondino d'acciaio satinato su due staffe, coi tappi alle punte
    const r = BARRA.raggio, lungo = BARRA.a - BARRA.da;
    const pezzi = [new THREE.CylinderGeometry(r, r, lungo, 16).rotateZ(Math.PI / 2).translate((BARRA.da + BARRA.a) / 2, BARRA.y, BARRA.z)];
    for (const x of [BARRA.da, BARRA.a]) pezzi.push(new THREE.SphereGeometry(r * 1.3, 14, 10).translate(x, BARRA.y, BARRA.z));
    for (const x of [BARRA.da + 0.014, BARRA.a - 0.014]) {
      const fondo = BARRA.z - 0.02; // il muro
      pezzi.push(new THREE.CylinderGeometry(0.0046, 0.0046, 0.02, 10).rotateX(Math.PI / 2).translate(x, BARRA.y, fondo + 0.01));
      pezzi.push(new THREE.CylinderGeometry(0.014, 0.014, 0.003, 18).rotateX(Math.PI / 2).translate(x, BARRA.y, fondo + 0.0015));
    }
    const geoBarra = mergeGeometries(pezzi);
    for (const p of pezzi) p.dispose();
    const acciaio = (materiali && materiali.acciaio) || new THREE.MeshStandardMaterial({ color: 0xc3c6ca, roughness: 0.36, metalness: 1, envMapIntensity: 1.1 });
    this.barra = new THREE.Mesh(geoBarra, acciaio);
    this.barra.receiveShadow = true;
    this.gruppo.add(this.barra);
    this._suoi.push(geoBarra);
    if (!(materiali && materiali.acciaio)) this._suoi.push(acciaio);

    // ---- le mollette: una placca di ferro brunito a cavallo della barra, che stringe il foglio.
    // Ognuna è del suo foglietto: arriva con lui e con lui se ne va (due mollette non si
    // scavalcano su una barra).
    const parti = [
      new THREE.BoxGeometry(0.03, 0.036, 0.003).translate(0, 0.002, 0.0035),
      new THREE.BoxGeometry(0.03, 0.003, 0.0125).translate(0, 0.0185, -0.0012),
      new THREE.CylinderGeometry(0.0028, 0.0028, 0.03, 8).rotateZ(Math.PI / 2).translate(0, -0.0155, 0.0032),
    ];
    const geoMolletta = mergeGeometries(parti);
    for (const p of parti) p.dispose();
    const ferro = (materiali && materiali.ferro) || new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.5, metalness: 0.75 });
    this.mollette = new THREE.InstancedMesh(geoMolletta, ferro, 3);
    this.mollette.receiveShadow = true;
    this.mollette.frustumCulled = false;
    this.gruppo.add(this.mollette);
    this._suoi.push(geoMolletta);
    if (!(materiali && materiali.ferro)) this._suoi.push(ferro);

    // ---- i foglietti: tre in tutto, si riusano
    const W = piccola ? 256 : 512, H = piccola ? 364 : 728;
    this._carta = cartaBianca(W, H);
    const geo = new THREE.PlaneGeometry(FOGLIO.largo, FOGLIO.alto, 6, 12).translate(0, -FOGLIO.alto / 2, 0);
    {
      // la carta appesa non è un piano: in fondo si imbarca, e fra i due bordi fa un po' di pancia
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const giu = -p.getY(i) / FOGLIO.alto, lato = p.getX(i) / (FOGLIO.largo / 2);
        p.setZ(i, 0.007 * giu * giu + 0.0022 * giu * (1 - lato * lato) + 0.0011 * Math.sin(giu * 9 + lato * 2.2) * giu);
      }
      geo.computeVertexNormals();
    }
    this._suoi.push(geo);
    this.fogli = [0, 1, 2].map((i) => {
      const tela = document.createElement('canvas');
      tela.width = W;
      tela.height = H;
      const trama = new THREE.CanvasTexture(tela);
      trama.colorSpace = THREE.SRGBColorSpace;
      trama.anisotropy = 8; // si guardano di sbieco
      const carta = new THREE.MeshStandardMaterial({
        map: trama, roughness: 0.88, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide,
        emissive: 0xffffff, emissiveMap: trama, emissiveIntensity: luce,
      });
      const mesh = new THREE.Mesh(geo, carta);
      mesh.castShadow = !!ombre;
      mesh.receiveShadow = true;
      mesh.visible = false;
      mesh.position.set(X_ARRIVO, Y_FOGLIO, Z_FOGLIO);
      this.gruppo.add(mesh);
      this._suoi.push(trama, carta);
      return {
        i, mesh, tela, ctx: tela.getContext('2d'), trama, carta,
        id: null, dati: null, chiave: '', fase: 'libero', posto: 0,
        x: X_ARRIVO, vx: 0, a: 0, va: 0, az: 0, vz: 0,
        srotola: 0, tTimbro: -1, tEsce: 0, orfano: false, finale: null,
        storto: (i - 1) * 0.022 + 0.008, battito: i * 2.1,
      };
    });
    scena.add(this.gruppo);
    this._mollette();

    // i caratteri del sito arrivano dopo: quando ci sono, i foglietti si riscrivono
    if (typeof document !== 'undefined' && document.fonts) {
      this._alCarattere = () => {
        this._capi.clear();
        for (const f of this.fogli) f.chiave = '';
      };
      document.fonts.ready.then(this._alCarattere);
      document.fonts.addEventListener?.('loadingdone', this._alCarattere);
    }
  }

  // ---------------------------------------------------------------- cosa c'è appeso

  /**
   * Lo stato delle comande aperte, a ogni fotogramma. `lista`: da 0 a 3, in ordine d'arrivo:
   *   { id, tavolo, nome, condimenti: [{ nome, fatti, su }], pomodoro, stato: 'attesa' | 'banco' | 'forno' | 'servita',
   *     passo: 'stendi' | 'sugo' | 'condisci' | 'inforna' | null, attesa: secondi,
   *     cottura: null | { lati: [a, b], zona: [da, a], avviso: null | 'gira' | 'pronta' | 'brucia' }, voto, fascia }
   * Un id nuovo arriva sulla barra, uno che sparisce se ne va (dopo il timbro, se era servita).
   */
  mostra(lista) {
    const elenco = lista || [];
    const visti = this._visti;
    visti.clear();
    this._inCoda = false;
    for (const c of elenco) {
      visti.add(c.id);
      if (this._andati.has(c.id)) continue;
      let f = this._trova(c.id);
      if (!f) {
        f = this.fogli.find((g) => g.fase === 'libero');
        if (!f) {
          this._inCoda = true; // tutti e tre occupati: aspetta che uno voli via
          continue;
        }
        this._appendi(f, c.id);
      }
      if (c.stato === 'servita' && f.tTimbro < 0) {
        // il timbro: un colpo, e il foglietto sobbalza
        f.tTimbro = this._t;
        f.finale = c.attesa;
        f.va += 2.4;
        f.vz += (f.i % 2 ? 1 : -1) * 0.8;
      }
      const chiave = this._chiave(c);
      if (chiave !== f.chiave) {
        f.chiave = chiave;
        f.dati = {
          ...c,
          condimenti: (c.condimenti || []).map((k) => ({ nome: k.nome, fatti: k.fatti, su: k.su })),
          cottura: c.cottura ? {
            lati: [c.cottura.lati?.[0] ?? 0, c.cottura.lati?.[1] ?? 0],
            zona: [c.cottura.zona?.[0] ?? 0.43, c.cottura.zona?.[1] ?? 0.67],
            avviso: c.cottura.avviso || null,
          } : null,
        };
        this._disegna(f);
      }
    }
    // chi non è più in lista se ne va: subito, o finito di mostrare il timbro
    for (const f of this.fogli) {
      if (f.fase === 'libero' || f.fase === 'esce' || visti.has(f.id)) continue;
      if (f.tTimbro >= 0) f.orfano = true;
      else this._stacca(f);
    }
    for (const id of this._andati) if (!visti.has(id)) this._andati.delete(id);
    // i posti: prima chi sta finendo di mostrare il timbro, poi gli altri nell'ordine d'arrivo
    let n = 0;
    for (let posto = 0; posto < 3; posto++) {
      for (const f of this.fogli) if (f.orfano && f.posto === posto && (f.fase === 'arriva' || f.fase === 'appeso')) f._nuovo = n++;
    }
    for (const c of elenco) {
      const f = this._trova(c.id);
      if (f && !f.orfano) f._nuovo = n++;
    }
    for (const f of this.fogli) if (f.fase === 'arriva' || f.fase === 'appeso') f.posto = Math.min(2, f._nuovo ?? f.posto);
  }

  _trova(id) {
    for (const f of this.fogli) if (f.id === id && (f.fase === 'arriva' || f.fase === 'appeso')) return f;
    return null;
  }

  _appendi(f, id) {
    f.id = id;
    f.fase = 'arriva';
    f.x = X_ARRIVO; // entra dal fondo della barra
    f.vx = 0;
    f.a = 0;
    f.va = 1.5;
    f.az = 0;
    f.vz = 0;
    f.srotola = 0;
    f.tTimbro = -1;
    f.tEsce = 0;
    f.orfano = false;
    f.finale = null;
    f.chiave = '';
    f._nuovo = undefined;
    f.posto = 2;
    f.mesh.visible = true;
  }

  _stacca(f) {
    if (!f.orfano) this._andati.add(f.id);
    f.fase = 'esce';
    f.tEsce = 0;
  }

  /** Quello che il foglietto dice, in una riga: se non cambia non si ridisegna. */
  _chiave(c) {
    let s = `${c.nome}|${c.tavolo}|${c.stato}|${c.passo || ''}|${c.pomodoro === false ? 0 : 1}|`;
    for (const k of c.condimenti || []) s += `${k.nome}:${Math.min(k.fatti, k.su)}/${k.su},`;
    if (c.stato !== 'servita') s += `|${Math.floor(c.attesa || 0)}`; // il tempo: una volta al secondo
    if (c.cottura) s += `|${Math.round((c.cottura.lati?.[0] ?? 0) * 48)},${Math.round((c.cottura.lati?.[1] ?? 0) * 48)},${c.cottura.avviso || ''}`;
    if (c.voto != null) s += `|v${c.voto},${c.fascia}`;
    return s;
  }

  // ---------------------------------------------------------------- la tela

  /**
   * Una scritta alta `alto` (l'altezza delle maiuscole, in punti della tela da 512):
   * se non ci sta si stringe, non si abbassa — da lontano conta quanto è alta.
   */
  _scrivi(ctx, testo, x, y, largoMax, peso, famiglia, alto, allinea, colore) {
    const quale = `${peso} ${famiglia}`;
    let capo = this._capi.get(quale);
    if (!capo) {
      ctx.font = `${peso} 100px ${famiglia}`;
      capo = ctx.measureText('H').actualBoundingBoxAscent || 72;
      this._capi.set(quale, capo);
    }
    ctx.font = `${peso} ${((alto / capo) * 100).toFixed(1)}px ${famiglia}`;
    const largo = ctx.measureText(testo).width;
    const stringi = largo > largoMax ? largoMax / largo : 1;
    ctx.fillStyle = colore;
    ctx.textAlign = allinea;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(stringi, 1);
    ctx.fillText(testo, 0, 0);
    ctx.restore();
    return largo * stringi;
  }

  _disegna(f) {
    const c = f.dati, ctx = f.ctx, P = this.P;
    const k = f.tela.width / 512; // si disegna sempre su 512 × 728
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(this._carta, 0, 0);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.textBaseline = 'alphabetic';
    ctx.setLineDash([]);
    const scrivi = (...a) => this._scrivi(ctx, ...a);
    const servita = c.stato === 'servita';

    // l'intestazione: il tavolo, e da quanto aspetta
    scrivi(`${P.tavolo} ${c.tavolo ?? ''}`, 30, 64, 280, '600', TESTO, 22, 'left', NERO);
    if (c.stato === 'banco' || c.stato === 'forno') scrivi(tempo(c.attesa), 482, 64, 150, '500', TITOLO, 25, 'right', NERO);
    ctx.fillStyle = ROSSO;
    ctx.fillRect(24, 77, 464, 3);
    ctx.fillRect(24, 83, 464, 1.5);

    // il nome: quello che si deve leggere da lontano (maiuscole alte 2,8 cm sul foglietto)
    scrivi(String(c.nome || '').toUpperCase(), 28, 180, 456, '600', TITOLO, 76, 'left', NERO);
    ctx.fillStyle = NERO;
    ctx.fillRect(24, 204, 464, 2.5);

    // i condimenti, come li scrive il cameriere
    const righe = c.condimenti.slice(0, 5);
    righe.forEach((r, i) => {
      const y = 252 + i * 44;
      const fatto = r.fatti >= r.su;
      const largo = scrivi(String(r.nome), 30, y, 330, '500', TESTO, 23, 'left', fatto ? GRIGIO : NERO);
      if (fatto) {
        // fatto: una riga sopra e la spunta
        ctx.strokeStyle = GRIGIO;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(26, y - 9);
        ctx.lineTo(34 + largo, y - 11);
        ctx.stroke();
        ctx.strokeStyle = VERDE;
        ctx.lineWidth = 5.5;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(450, y - 12);
        ctx.lineTo(460, y - 2);
        ctx.lineTo(482, y - 24);
        ctx.stroke();
        ctx.lineCap = 'butt';
      } else {
        scrivi(c.stato === 'attesa' ? `×${r.su}` : `${Math.max(0, r.fatti)}/${r.su}`, 482, y, 110, '600', TESTO, 23, 'right', NERO);
      }
    });
    if (c.pomodoro === false) {
      scrivi(P.bianca, 30, 252 + righe.length * 44, 452, 'italic 400', TESTO, 20, 'left', GRIGIO);
    }

    // lo strappo: sotto c'è lo stato
    ctx.strokeStyle = 'rgba(111,103,91,0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(24, 486);
    ctx.lineTo(488, 486);
    ctx.stroke();
    ctx.setLineDash([]);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
    scrivi((P[c.stato] || '').toUpperCase(), 30, 526, 300, '600', TESTO, 18, 'left', GRIGIO);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    if (c.stato === 'attesa') {
      scrivi(tempo(c.attesa), 30, 642, 452, '600', TITOLO, 78, 'left', NERO);
    } else if (c.stato === 'banco') {
      scrivi((P.passi[c.passo] || '').toUpperCase(), 30, 628, 452, '600', TITOLO, 62, 'left', NERO);
      // a che punto è: un pallino per passo (una bianca ne ha uno in meno)
      const passi = PASSI.filter((p) => p !== 'sugo' || c.pomodoro !== false);
      const qui = passi.indexOf(c.passo);
      passi.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(44 + i * 44, 678, 13, 0, Math.PI * 2);
        if (i <= qui) {
          ctx.fillStyle = NERO;
          ctx.fill();
        } else {
          ctx.strokeStyle = NERO;
          ctx.lineWidth = 3.5;
          ctx.stroke();
        }
      });
    } else if (c.stato === 'forno' && c.cottura) {
      const x0 = 30, larga = 452, y = 552, alta = 30;
      ctx.fillStyle = 'rgba(28,25,21,0.2)';
      tondo(ctx, x0, y, larga, alta, 15);
      ctx.fill();
      const [da, a] = c.cottura.zona;
      ctx.fillStyle = ORO;
      ctx.fillRect(x0 + larga * limita(da, 0, 1), y, larga * (limita(a, 0, 1) - limita(da, 0, 1)), alta);
      // un segno per lato: quello verso il fuoco corre di più
      ctx.fillStyle = NERO;
      for (const lato of c.cottura.lati) {
        tondo(ctx, x0 + larga * limita(lato, 0, 1) - 5.5, y - 10, 11, alta + 20, 5);
        ctx.fill();
      }
      const avviso = c.cottura.avviso;
      if (avviso) {
        const pieno = avviso !== 'gira';
        ctx.fillStyle = avviso === 'brucia' ? ROSSO_SCURO : ROSSO;
        if (pieno) {
          tondo(ctx, 26, 606, 460, 102, 14);
          ctx.fill();
        } else {
          ctx.strokeStyle = ROSSO;
          ctx.lineWidth = 8;
          tondo(ctx, 30, 610, 452, 94, 12);
          ctx.stroke();
        }
        scrivi((P.avvisi[avviso] || avviso).toUpperCase(), 256, 688, 400, '700', TITOLO, 62, 'center', pieno ? '#fff6ea' : ROSSO);
      }
    } else if (servita) {
      scrivi(tempo(f.finale ?? c.attesa), 30, 612, 452, '600', TITOLO, 50, 'left', NERO);
    }

    if (servita && c.voto != null) {
      // il timbro: storto, con l'inchiostro che non prende dappertutto
      const tinta = INCHIOSTRO[limita(c.fascia ?? 0, 0, 3)] || ROSSO;
      ctx.save();
      ctx.translate(258, 344);
      ctx.rotate(-0.17);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'rgba(243,238,225,0.86)'; // sotto il timbro la scritta si attenua: il voto si deve leggere
      tondo(ctx, -206, -128, 412, 256, 26);
      ctx.fill();
      ctx.strokeStyle = tinta;
      ctx.lineWidth = 12;
      tondo(ctx, -206, -128, 412, 256, 26);
      ctx.stroke();
      ctx.lineWidth = 3.5;
      tondo(ctx, -188, -110, 376, 220, 15);
      ctx.stroke();
      scrivi(String(c.voto), 0, 34, 340, '700', TITOLO, 126, 'center', tinta);
      scrivi((P.fasce[limita(c.fascia ?? 0, 0, 3)] || '').toUpperCase(), 0, 90, 340, '600', TITOLO, 30, 'center', tinta);
      // dove il timbro non ha preso
      const caso = creaCaso(1000 + (c.voto | 0) * 7 + (Number(c.id) | 0));
      ctx.fillStyle = '#f3eee1';
      ctx.globalAlpha = 0.75;
      for (let i = 0; i < 70; i++) {
        const x = (caso() - 0.5) * 412, y = (caso() - 0.5) * 256, r = 1 + caso() * 3.2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    f.trama.needsUpdate = true;
  }

  // ---------------------------------------------------------------- ogni fotogramma

  aggiorna(t, dt) {
    this._t = t;
    const h = Math.min(Math.max(dt, 0), 0.05);
    for (const f of this.fogli) {
      if (f.fase === 'libero') continue;
      const m = f.mesh;
      if (f.fase === 'esce') {
        // strappato dalla molletta: viene avanti, cade di lato e sparisce
        f.tEsce += dt;
        const k = Math.min(1, f.tEsce / 0.55);
        m.position.set(f.x + 0.1 * k, Y_FOGLIO + 0.05 * k - 0.42 * k * k, Z_FOGLIO + 0.22 * k);
        m.rotation.set(-f.a - 0.8 * k, GIRO, f.az + f.storto + 0.9 * k);
        m.scale.setScalar(Math.max(0.001, 1 - k * k * k));
        if (k >= 1) {
          f.fase = 'libero';
          f.id = null;
          f.dati = null;
          f.chiave = '';
          f.orfano = false;
          m.visible = false;
          m.scale.setScalar(1);
        }
        continue;
      }
      // scorre sulla barra verso il suo posto…
      const spinta = 42 * (POSTI_X[f.posto] - f.x) - 13 * f.vx;
      f.vx += spinta * h;
      f.x += f.vx * h;
      // …e pende: resta indietro quando parte, va avanti quando si ferma
      f.vz += (-60 * f.az - 3.2 * f.vz - 1.6 * spinta) * h;
      f.az = limita(f.az + f.vz * h, -0.4, 0.4);
      // avanti e indietro, col muro alle spalle
      f.va += (-48 * f.a - 2.4 * f.va) * h;
      f.a += f.va * h;
      if (f.a < CONTRO_IL_MURO) {
        f.a = CONTRO_IL_MURO;
        f.va = Math.abs(f.va) * 0.35;
      }
      if (f.fase === 'arriva') {
        f.srotola = Math.min(1, f.srotola + dt / 0.4);
        if (f.srotola >= 1 && Math.abs(POSTI_X[f.posto] - f.x) < 0.004) f.fase = 'appeso';
      }
      // l'aria calda del forno lo muove appena
      const fiato = 0.006 * Math.sin(t * 1.3 + f.battito), fiatoZ = 0.004 * Math.sin(t * 0.9 + f.battito * 1.7);
      m.position.set(f.x, Y_FOGLIO, Z_FOGLIO);
      m.rotation.set(-(f.a + fiato), GIRO, f.az + f.storto + fiatoZ);
      // si srotola dalla molletta, e passa un filo oltre prima di fermarsi
      const s = f.srotola - 1;
      m.scale.set(1, Math.max(0.04, 1 + 2.70158 * s * s * s + 1.70158 * s * s), 1);
      // l'avviso del forno batte: più in fretta se brucia
      const avviso = f.dati && f.dati.stato === 'forno' && f.dati.cottura ? f.dati.cottura.avviso : null;
      const batte = avviso === 'brucia' ? [9, 1.1] : avviso === 'pronta' ? [4.5, 0.6] : avviso === 'gira' ? [3, 0.35] : null;
      f.carta.emissiveIntensity = this.luce * (batte ? 1 + batte[1] * (0.5 + 0.5 * Math.sin(t * batte[0])) : 1);
      // timbrato: resta a farsi guardare, poi via (prima, se una comanda aspetta il posto)
      if (f.tTimbro >= 0 && t - f.tTimbro > (this._inCoda ? DOPO_IL_TIMBRO_IN_CODA : DOPO_IL_TIMBRO)) this._stacca(f);
    }
    this._mollette();
  }

  /** Ogni molletta sta col suo foglietto: sulla barra finché è appeso, via con lui quando lo staccano. */
  _mollette() {
    for (const f of this.fogli) {
      const m = f.mesh;
      if (f.fase === 'libero') _m.makeScale(0, 0, 0);
      else if (f.fase === 'esce') _m.compose(m.position, m.quaternion, m.scale);
      else {
        // sulla barra non gira col foglio: pende solo un po' di lato, e cresce mentre il foglio si srotola
        _e.set(0, 0, (f.az + f.storto) * 0.45);
        _m.compose(_p.set(f.x, Y_FOGLIO, Z_FOGLIO), _q.setFromEuler(_e), _s.setScalar(Math.min(1, f.srotola * 3)));
      }
      this.mollette.setMatrixAt(f.i, _m);
    }
    this.mollette.instanceMatrix.needsUpdate = true;
  }

  butta() {
    this.gruppo.removeFromParent();
    this.mollette.dispose?.();
    for (const cosa of this._suoi) cosa.dispose?.();
    this._suoi.length = 0;
    if (this._alCarattere && typeof document !== 'undefined' && document.fonts) {
      document.fonts.removeEventListener?.('loadingdone', this._alCarattere);
    }
    this._alCarattere = null;
  }
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
