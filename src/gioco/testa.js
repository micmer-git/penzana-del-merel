// Mani in pasta — la testa. Col telefono nel visore la rotazione arriva dai sensori
// del telefono (deviceorientation); senza, si guarda trascinando o con le frecce.
//
// Tre cose tengono fermo il mondo dentro il visore:
//  · l'anticipo: fra la lettura del sensore e la luce che arriva agli occhi passano
//    decine di millisecondi. Si disegna dove la testa SARÀ, non dov'era (40 ms oltre
//    i 20°/s, come fa Cardboard);
//  · la lisciatura che si spegne da sola: a testa ferma toglie il tremolio del
//    sensore, a testa che gira non aggiunge ritardo;
//  · il collo: il visore di cartone non sa dove sei, ma gli occhi non stanno sul
//    perno del collo. Girando la testa si spostano di qualche centimetro, e le cose
//    vicine (le mani, il banco) scorrono sullo sfondo come dal vero.

import * as THREE from 'three';

const ASSE_Z = new THREE.Vector3(0, 0, 1);
const ASSE_Y = new THREE.Vector3(0, 1, 0);
const GIRA_SCHERMO = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // la fotocamera guarda dal retro, non dall'alto
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/** Gli occhi rispetto al perno del collo, in metri: 7,5 cm più su e 8 più avanti. */
export const COLLO = new THREE.Vector3(0, 0.075, -0.08);
/** Quanto si guarda avanti nel tempo, e da che velocità (radianti al secondo). */
const ANTICIPO = 0.04;
const LENTA = (10 * Math.PI) / 180;
const SVELTA = (30 * Math.PI) / 180;

/** La velocità angolare (rad/s, negli assi di `da`) che porta da una rotazione all'altra in `dt` secondi. */
export function velocitaAngolare(da, a, dt, esito = new THREE.Vector3()) {
  _q2.copy(da).invert().multiply(a);
  const segno = _q2.w < 0 ? -1 : 1;
  const w = Math.min(1, _q2.w * segno);
  const seno = Math.sqrt(Math.max(0, 1 - w * w));
  if (seno < 1e-6 || !(dt > 0)) return esito.set(0, 0, 0);
  const k = (2 * Math.acos(w) * segno) / (seno * dt);
  return esito.set(_q2.x * k, _q2.y * k, _q2.z * k);
}

/** Dove sarà fra `secondi` una rotazione che gira a `velocita` (rad/s nei suoi assi). */
export function anticipa(q, velocita, secondi, esito = new THREE.Quaternion()) {
  const svelto = velocita.length();
  esito.copy(q);
  if (svelto < 1e-5 || !(secondi > 0)) return esito;
  return esito.multiply(_q2.setFromAxisAngle(_w.copy(velocita).divideScalar(svelto), svelto * secondi));
}

/** Dagli angoli del telefono (gradi) alla rotazione della testa. */
export function rotazioneDaSensori(alfa, beta, gamma, schermoGradi, esito = new THREE.Quaternion()) {
  const r = Math.PI / 180;
  _e.set(beta * r, alfa * r, -gamma * r, 'YXZ');
  esito.setFromEuler(_e);
  esito.multiply(GIRA_SCHERMO);
  esito.multiply(_q.setFromAxisAngle(ASSE_Z, -schermoGradi * r));
  return esito;
}

export class Testa {
  /** `oggetto` è il gruppo che porta le telecamere. */
  constructor(oggetto) {
    this.oggetto = oggetto;
    this.sensori = false; // arrivano dati veri dal telefono?
    this._grezza = new THREE.Quaternion();
    this._centro = new THREE.Quaternion(); // toglie l'imbardata di partenza
    this._daCentrare = true;
    // senza sensori: uno sguardo fisso verso il banco, che si può spostare
    this.imbardata = 0;
    this.beccheggio = -0.58; // abbastanza in basso da vedere le ciotole davanti, senza perdere la bocca del forno
    this._storia = []; // { t, q } per sapere dov'era la testa quando la fotocamera ha scattato
    this._suSensore = (e) => this._leggi(e);
    this.perno = oggetto.position.clone().sub(COLLO); // il collo: da qui in su gira tutto
    this._velocita = new THREE.Vector3();
    this._prima = new THREE.Quaternion();
    this._tLettura = 0;
    this._letture = 0;
  }

  /** Dove stanno gli occhi quando la testa è girata così. */
  posizionePer(q, esito = new THREE.Vector3()) {
    return esito.copy(COLLO).applyQuaternion(q).add(this.perno);
  }

  /** Su iPhone i sensori vanno chiesti, e solo dentro un tocco. */
  static async chiediPermesso() {
    const D = globalThis.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === 'function') {
      try {
        return (await D.requestPermission()) === 'granted';
      } catch {
        return false;
      }
    }
    return !!D;
  }

  avvia() {
    window.addEventListener('deviceorientation', this._suSensore);
  }

  ferma() {
    window.removeEventListener('deviceorientation', this._suSensore);
  }

  _leggi(e) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const schermo = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
    rotazioneDaSensori(e.alpha, e.beta, e.gamma, schermo, this._grezza);
    const adesso = performance.now() / 1000;
    const dt = adesso - this._tLettura;
    if (this._letture && dt > 0.003 && dt < 0.2) {
      velocitaAngolare(this._prima, this._grezza, dt, _v);
      // un salto impossibile (lo schermo che gira, il sensore che riparte) non è un movimento
      if (_v.length() < 12) this._velocita.lerp(_v, 0.45);
    } else if (dt >= 0.2) this._velocita.set(0, 0, 0);
    if (dt > 0.003 || !this._letture) {
      this._prima.copy(this._grezza);
      this._tLettura = adesso;
    }
    this._letture++;
    this.sensori = true;
  }

  /** Rimette il forno davanti a dove stai guardando adesso. */
  ricentra() {
    this._daCentrare = true;
  }

  /** Sposta lo sguardo a mano (mouse, dito, frecce). Radianti. */
  guarda(dImbardata, dBeccheggio) {
    this.imbardata += dImbardata;
    this.beccheggio = Math.min(1.2, Math.max(-1.35, this.beccheggio + dBeccheggio));
  }

  aggiorna(t) {
    const q = this.oggetto.quaternion;
    if (this.sensori) {
      if (this._daCentrare) {
        _v.set(0, 0, -1).applyQuaternion(this._grezza);
        // guardando dritto in giù l'imbardata non si legge: si aspetta
        if (Math.hypot(_v.x, _v.z) > 0.25) {
          this._centro.setFromAxisAngle(ASSE_Y, -Math.atan2(-_v.x, -_v.z));
          this._daCentrare = false;
        }
      }
      // dove sarà la testa quando questo fotogramma arriva agli occhi
      const svelto = this._velocita.length();
      const rampa = Math.min(1, Math.max(0, (svelto - LENTA) / (SVELTA - LENTA)));
      const eta = Math.min(0.05, Math.max(0, performance.now() / 1000 - this._tLettura));
      anticipa(this._grezza, this._velocita, eta + ANTICIPO * rampa, _q);
      _q.premultiply(this._centro);
      // ferma: si liscia il tremolio. In movimento: si segue senza ritardo.
      q.slerp(_q, Math.min(1, 0.3 + svelto * 2.2));
    } else {
      _e.set(this.beccheggio, this.imbardata, 0, 'YXZ');
      q.setFromEuler(_e);
    }
    this.posizionePer(q, this.oggetto.position);
    this.oggetto.updateMatrixWorld(true);
    const s = this._storia;
    s.push({ t, q: q.clone() });
    if (s.length > 16) s.shift();
  }

  /** La rotazione che la testa aveva al tempo `t` (per mettere le mani dove erano davvero). */
  rotazioneA(t, esito) {
    const s = this._storia;
    if (!s.length) return esito.copy(this.oggetto.quaternion);
    let meglio = s[s.length - 1];
    for (let i = s.length - 1; i >= 0; i--) {
      if (Math.abs(s[i].t - t) < Math.abs(meglio.t - t)) meglio = s[i];
      if (s[i].t < t) break;
    }
    return esito.copy(meglio.q);
  }
}
