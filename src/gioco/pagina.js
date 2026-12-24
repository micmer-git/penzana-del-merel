// Mani in pasta — la pagina: i due tasti d'ingresso, i permessi, l'uscita.
// È leggero apposta: il gioco vero (avvio.js, con three.js e MediaPipe) si scarica
// solo al tocco. I permessi invece vanno chiesti QUI, dentro il tocco: se si
// aspetta lo scaricamento, iPhone non li concede più.

const CHIAVE = 'manipasta';

function leggi(nome, riserva) {
  try {
    const v = localStorage.getItem(`${CHIAVE}:${nome}`);
    return v == null ? riserva : JSON.parse(v);
  } catch {
    return riserva;
  }
}
function scrivi(nome, valore) {
  try {
    localStorage.setItem(`${CHIAVE}:${nome}`, JSON.stringify(valore));
  } catch { /* navigazione privata: pazienza */ }
}

/** Su iPhone i sensori di movimento si chiedono, e solo dentro un tocco. */
function chiediSensori() {
  const D = window.DeviceOrientationEvent;
  if (!D) return Promise.resolve(false);
  if (typeof D.requestPermission !== 'function') return Promise.resolve(true);
  return D.requestPermission().then((r) => r === 'granted', () => false);
}

function chiediFotocamera() {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.resolve(null);
  return navigator.mediaDevices
    .getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    })
    .catch(() => null);
}

export function preparaPagina(radice) {
  const lingua = radice.dataset.lingua || 'it';
  const T = JSON.parse(radice.dataset.testi);
  const q = (sel) => radice.querySelector(sel);
  const palco = q('[data-palco]');
  const tela = q('[data-tela]');
  const stato = q('[data-stato]');
  const cartello = q('[data-cartello]');
  const meglio = q('[data-meglio]');
  const parametri = new URLSearchParams(location.search);
  let gioco = null;
  let sveglia = null;
  let modoAttuale = 'schermo';

  // il meglio di chi gioca, se c'è: un numero vero o niente
  function mostraMeglio() {
    const m = leggi('meglio', null);
    if (!m || !meglio) return;
    meglio.hidden = false;
    meglio.querySelector('[data-meglio-voto]').textContent = String(m.totale);
    meglio.querySelector('[data-meglio-ricetta]').textContent = T.ricette[m.ricetta] || m.ricetta;
  }
  mostraMeglio();

  // la regolazione del visore resta da una volta all'altra
  const lenti = q('[data-lenti]');
  const regola = q('[data-regola]');
  const regolaValore = q('[data-regola-valore]');
  if (lenti) lenti.checked = leggi('lenti', true);
  if (regola) regola.value = String(leggi('regola', 0));
  const scriviRegola = () => {
    if (regolaValore) regolaValore.textContent = `${Number(regola.value) > 0 ? '+' : ''}${regola.value} mm`;
  };
  if (regola) {
    scriviRegola();
    regola.addEventListener('input', scriviRegola);
  }

  function diStato(testo) {
    stato.textContent = testo || '';
    stato.hidden = !testo;
  }

  function aggiornaCartello(c) {
    if (modoAttuale !== 'schermo' || !cartello) return;
    cartello.hidden = false;
    const titolo = cartello.querySelector('[data-cartello-titolo]');
    const riga = cartello.querySelector('[data-cartello-riga]');
    const barra = cartello.querySelector('[data-cartello-barra]');
    const coda = cartello.querySelector('[data-cartello-coda]');
    if (c.voti) {
      titolo.textContent = `${T.fasce[c.voti.fascia]} · ${c.voti.totale}`;
      riga.textContent = ['stesa', 'sugo', 'condimento', 'cottura'].filter((k) => c.voti[k] != null).map((k) => `${T.voti[k]} ${c.voti[k]}`).join(' · ');
      barra.hidden = true;
      coda.textContent = T.ancora.replace('{pizza}', c.voti.prossima || '');
      return;
    }
    titolo.textContent = c.titolo;
    riga.textContent = c.riga;
    barra.hidden = c.barra == null;
    if (c.barra != null) barra.firstElementChild.style.transform = `scaleX(${c.barra.toFixed(3)})`;
    coda.textContent = c.coda || '';
  }

  async function entra(modo) {
    if (gioco) return;
    modoAttuale = modo;
    radice.dataset.modo = modo;
    palco.hidden = false;
    document.documentElement.classList.add('mip-in-gioco');
    cartello.hidden = true;
    diStato(T.accendo);

    // ---- dentro il tocco: schermo intero, sensori, fotocamera (niente await prima di qui)
    const pieno = palco.requestFullscreen ? palco.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}) : Promise.resolve();
    const tocco = matchMedia('(pointer: coarse)').matches;
    const conFotocamera = modo === 'visore' || parametri.get('mani') === 'camera';
    const sensoriP = modo === 'visore' || tocco ? chiediSensori() : Promise.resolve(false);
    const flussoP = conFotocamera ? chiediFotocamera() : Promise.resolve(null);
    const moduloP = import('./avvio.js');

    try {
      const [modulo, sensori, flusso] = await Promise.all([moduloP, sensoriP, flussoP]);
      await pieno;
      if (modo === 'visore') {
        // iPhone non lo concede, e certe versioni lo rifiutano lanciando: il cartello «gira il telefono» resta
        try {
          await screen.orientation?.lock?.('landscape');
        } catch { /* si gira a mano */ }
      }
      try {
        sveglia = await navigator.wakeLock?.request('screen');
      } catch { /* lo schermo si spegnerà quando vuole lui */ }
      const ricetta = q('input[name="mip-ricetta"]:checked')?.value || 'margherita';
      if (lenti) scrivi('lenti', lenti.checked);
      if (regola) scrivi('regola', Number(regola.value));
      gioco = await modulo.avvia({
        tela, modo, ricetta, lingua, flusso, sensori,
        lenti: lenti ? lenti.checked : true,
        regolazione: regola ? Number(regola.value) : 0,
        prova: parametri.has('prova'),
        alPasso: aggiornaCartello,
        alFine(voti) {
          const prima = leggi('meglio', null);
          if (!prima || voti.totale > prima.totale) scrivi('meglio', { totale: voti.totale, ricetta: voti.ricetta });
        },
        alStato(cosa, come) {
          if (cosa === 'mani') diStato(come === 'carico' ? T.caricoMani : come === 'errore' ? T.senzaFotocamera : '');
          if (cosa === 'gioco' && come === 'errore') diStato(T.rotto);
        },
      });
      window.__manipasta = gioco; // per le prove e per guardarci dentro dalla console
      if (conFotocamera && !flusso) diStato(T.senzaFotocamera);
      else if (!conFotocamera) diStato('');
      if (conFotocamera && !flusso) setTimeout(() => diStato(''), 5000);
    } catch (e) {
      console.error(e);
      diStato(T.rotto);
    }
  }

  function esci() {
    if (gioco) {
      gioco.ferma();
      gioco = null;
      window.__manipasta = null;
    }
    sveglia?.release?.().catch(() => {});
    sveglia = null;
    try {
      screen.orientation?.unlock?.();
    } catch { /* non era bloccato */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    palco.hidden = true;
    document.documentElement.classList.remove('mip-in-gioco');
    mostraMeglio();
  }

  radice.querySelectorAll('[data-entra]').forEach((b) => b.addEventListener('click', () => entra(b.dataset.entra)));
  q('[data-esci]').addEventListener('click', esci);
  document.addEventListener('fullscreenchange', () => {
    // nel visore, uscire dallo schermo intero (il gesto «indietro») vuol dire smettere
    if (!document.fullscreenElement && gioco && modoAttuale === 'visore') esci();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && gioco) esci();
  });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && gioco && !sveglia) {
      try {
        sveglia = await navigator.wakeLock?.request('screen');
      } catch { /* niente */ }
    }
  });

  // le prove automatiche entrano senza tocco: ?prova&modo=visore
  if (parametri.has('prova')) entra(parametri.get('modo') || 'schermo');
}
