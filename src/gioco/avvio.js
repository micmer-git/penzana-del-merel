// Mani in pasta — l'avvio: mette insieme stanza, testa, visore, mani e partita,
// e fa girare il fotogramma. Questo file (con three.js e MediaPipe) si scarica
// solo quando qualcuno preme «gioca»: lo chiama pagina.js.

import * as THREE from 'three';
import { creaScena } from './scena.js';
import { caricaFoto } from './trame.js';
import { Testa } from './testa.js';
import { Visore } from './visore.js';
import { Mani } from './mani.js';
import { Partita } from './partita.js';
import { Suoni } from './suoni.js';
import { TESTA } from './logica.js';

/** Dove stanno i file che il gioco carica da sé: wasm, modello delle mani, fotografie. */
const BASE = '/mani-in-pasta/';

/**
 * @param tela      il <canvas>
 * @param modo      'visore' (due occhi) | 'schermo'
 * @param flusso    la fotocamera già aperta, o null: allora le mani sono il puntatore
 * @param sensori   il telefono ha dato il permesso di leggere come è girato
 * @param prova     niente ciclo automatico: i fotogrammi li chiama la prova con `passo(dt)`
 */
export async function avvia({
  tela, modo = 'schermo', ricetta = 'margherita', lingua = 'it', flusso = null, sensori = false,
  lenti = true, regolazione = 0, prova = false,
  alFine = () => {}, alPasso = () => {}, alStato = () => {},
}) {
  const renderer = new THREE.WebGLRenderer({ canvas: tela, antialias: modo !== 'visore', powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const stanza = creaScena(renderer);
  const gruppoTesta = new THREE.Group();
  gruppoTesta.position.set(TESTA.x, TESTA.y, TESTA.z);
  stanza.scena.add(gruppoTesta);
  const testa = new Testa(gruppoTesta);
  const visore = new Visore(renderer, gruppoTesta);
  visore.imposta({ modo, lenti, regolazione });
  const mani = new Mani(stanza.scena, testa, stanza.ombra);
  const suoni = new Suoni();
  if (!prova) suoni.avvia();

  // la lavagna scrive con i caratteri del sito: meglio averli prima di disegnarla
  if (document.fonts?.load) {
    await Promise.race([
      Promise.all([document.fonts.load('600 92px Oswald'), document.fonts.load('400 50px Inter')]),
      new Promise((ok) => setTimeout(ok, 1500)),
    ]).catch(() => {});
  }

  const partita = new Partita({ stanza, mani, testa: gruppoTesta, suoni, lingua, alFine, alPasso });
  caricaFoto(`${BASE}trame/`, stanza.materiali); // le fotografie, se ci sono, arrivano quando arrivano

  if (sensori) testa.avvia();
  const ascolti = [];
  const ascolta = (chi, cosa, fn, opz) => {
    chi.addEventListener(cosa, fn, opz);
    ascolti.push(() => chi.removeEventListener(cosa, fn, opz));
  };
  if (modo === 'visore') {
    // il tasto del visore tocca lo schermo: rimette il forno davanti
    ascolta(tela, 'pointerdown', () => testa.ricentra());
  } else {
    mani.avviaMouse(tela, () => visore.telecamera);
    ascolta(window, 'keydown', (e) => {
      const passo = 0.06;
      if (e.key === 'ArrowLeft') testa.guarda(passo, 0);
      else if (e.key === 'ArrowRight') testa.guarda(-passo, 0);
      else if (e.key === 'ArrowUp') testa.guarda(0, passo);
      else if (e.key === 'ArrowDown') testa.guarda(0, -passo);
      else return;
      e.preventDefault();
    });
  }

  if (flusso) {
    alStato('mani', 'carico');
    mani.avviaFotocamera(flusso, BASE).then(
      () => alStato('mani', 'pronta'),
      (e) => {
        console.warn('Mani in pasta: fotocamera non usabile', e);
        alStato('mani', 'errore');
        if (!mani._mouse) mani.avviaMouse(tela, () => visore.telecamera);
        mani.sorgente = 'mouse';
      },
    );
  }

  const misura = () => {
    const r = tela.getBoundingClientRect();
    visore.ridimensiona(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
  };
  misura();
  ascolta(window, 'resize', misura);
  ascolta(window, 'orientationchange', () => setTimeout(misura, 250));

  partita.nuova(ricetta);

  let t = 0;
  let vivo = true;
  let ultimo = 0;
  let errori = 0;
  const api = { disegna: true }; // le prove lo spengono: senza scheda grafica disegnare costa secondi
  function passo(dt) {
    t += dt;
    testa.aggiorna(t);
    mani.aggiorna(t, dt);
    partita.aggiorna(t, dt);
    stanza.aggiorna(t);
    suoni.aggiorna();
    if (api.disegna) visore.render(stanza.scena, dt);
  }
  function giro(adesso) {
    if (!vivo) return;
    requestAnimationFrame(giro);
    const dt = Math.min(0.05, ultimo ? (adesso - ultimo) / 1000 : 1 / 60);
    ultimo = adesso;
    try {
      passo(dt);
    } catch (e) {
      // un fotogramma storto non deve lasciare lo schermo nero dentro il visore
      if (++errori > 30) {
        vivo = false;
        alStato('gioco', 'errore');
      }
      console.error(e);
    }
  }
  if (!prova) requestAnimationFrame(giro);
  else passo(1 / 60);

  return Object.assign(api, {
    partita, mani, testa, visore, stanza, renderer, passo,
    ferma() {
      vivo = false;
      ascolti.forEach((via) => via());
      testa.ferma();
      mani.ferma();
      suoni.ferma();
      partita.butta();
      visore.butta();
      renderer.dispose();
    },
  });
}
