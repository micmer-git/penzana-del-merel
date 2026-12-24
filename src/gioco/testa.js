// Mani in pasta — la testa. Col telefono nel visore la rotazione arriva dai sensori
// del telefono (deviceorientation); senza, si guarda trascinando o con le frecce.
// La posizione non cambia mai: il visore di cartone non la sa.

import * as THREE from 'three';

const ASSE_Z = new THREE.Vector3(0, 0, 1);
const ASSE_Y = new THREE.Vector3(0, 1, 0);
const GIRA_SCHERMO = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // la fotocamera guarda dal retro, non dall'alto
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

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
    this.beccheggio = -0.52;
    this._storia = []; // { t, q } per sapere dov'era la testa quando la fotocamera ha scattato
    this._suSensore = (e) => this._leggi(e);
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
      _q.copy(this._centro).multiply(this._grezza);
      q.slerp(_q, 0.7);
    } else {
      _e.set(this.beccheggio, this.imbardata, 0, 'YXZ');
      q.setFromEuler(_e);
    }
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
