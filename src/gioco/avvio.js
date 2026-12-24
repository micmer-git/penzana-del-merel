// Mani in pasta — l'avvio: mette insieme stanza, testa, visore, mani e partita,
// e fa girare il fotogramma. Questo file (con three.js e MediaPipe) si scarica
// solo quando qualcuno preme «gioca»: lo chiama pagina.js.

import * as THREE from 'three';
import { creaScena } from './scena.js';
import { Magazzino } from './materiali.js';
import { Testa } from './testa.js';
import { Visore } from './visore.js';
import { Mani } from './mani.js';
import { Partita } from './partita.js';
import { Suoni } from './suoni.js';
import { Comande } from './comande.js';
import { Effetti } from './effetti.js';
import { Passe } from './passe.js';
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
  // la scena si disegna sempre su una tela a parte (visore.js), e lì si fa l'antialias
  const renderer = new THREE.WebGLRenderer({ canvas: tela, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // quella a 17 campioni con raggio: ombre morbide a poco prezzo

  // sul telefono: mappe piccole e ombre più corte, che ogni occhio ha pochi pixel
  const piccola = modo === 'visore' || window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600;
  const magazzino = await new Magazzino(BASE, renderer, { piccola }).apri();
  const stanza = creaScena(renderer, magazzino, { ombre: piccola ? 1024 : 2048 });
  const gruppoTesta = new THREE.Group();
  gruppoTesta.position.set(TESTA.x, TESTA.y, TESTA.z);
  stanza.scena.add(gruppoTesta);
  const testa = new Testa(gruppoTesta);
  const visore = new Visore(renderer, gruppoTesta, { tetto: piccola ? 1216 : 1408 });
  visore.imposta({ modo, lenti, regolazione });
  visore.alCalo = (gradino) => stanza.alleggerisci(gradino);
  const mani = new Mani(stanza.scena, testa, stanza.ombra, magazzino);
  const suoni = new Suoni();
  if (!prova) suoni.avvia();

  // la lavagna scrive con i caratteri del sito: meglio averli prima di disegnarla
  if (document.fonts?.load) {
    await Promise.race([
      Promise.all([document.fonts.load('600 92px Oswald'), document.fonts.load('400 50px Inter')]),
      new Promise((ok) => setTimeout(ok, 1500)),
    ]).catch(() => {});
  }

  // le comande appese al muro, le particelle (farina, vapore, fumo, faville) e il cartone dove finisce la pizza
  const comande = new Comande(stanza.scena, { lingua, piccola, materiali: stanza.materiali });
  const effetti = new Effetti(stanza.scena, { piccola });
  const passe = new Passe(stanza.scena, { materiali: { cartone: stanza.materiali.cartone, logo: null } });
  stanza.conMarchio((trama) => passe.mettiLogo(trama));
  const partita = new Partita({ stanza, mani, testa: gruppoTesta, suoni, lingua, alFine, alPasso, magazzino, comande, effetti, passe });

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

  // «Accendo il forno…» resta finché la cucina non è arrivata: niente pareti grigie che si colorano dopo.
  // Con una rete lenta non si aspetta all'infinito: dopo un quarto di minuto si entra con quello che c'è.
  await Promise.race([magazzino.tutto(), new Promise((ok) => setTimeout(ok, 15000))]);
  try {
    await renderer.compileAsync(stanza.scena, visore.telecamera); // i programmi pronti prima del primo fotogramma
  } catch { /* si compilano al primo fotogramma */ }
  if (!prova) visore.tara(stanza.scena); // quanto regge questo telefono: lo si scopre adesso, non giocando


  // three rimette da solo fotografie, forme e programmi; le tele e la luce d'ambiente no
  let persa = false;
  ascolta(tela, 'webglcontextlost', (e) => { e.preventDefault(); persa = true; });
  ascolta(tela, 'webglcontextrestored', () => {
    visore.ripresa();
    stanza.riaccendi();
    persa = false;
  });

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
    if (api.disegna && !persa) visore.render(stanza.scena, dt);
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
    partita, mani, testa, visore, stanza, renderer, passo, magazzino, comande, effetti, passe,
    ferma() {
      vivo = false;
      ascolti.forEach((via) => via());
      testa.ferma();
      mani.ferma();
      suoni.ferma();
      partita.butta();
      visore.butta();
      magazzino.butta();
      renderer.dispose();
    },
  });
}
