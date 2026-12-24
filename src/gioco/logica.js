// Mani in pasta — le regole del gioco, senza grafica e senza browser.
// Tutto quello che decide un voto sta qui, così si prova con `node --test`
// (test/logica.test.mjs) senza accendere né il forno né la fotocamera.
//
// Unità: metri e secondi. Assi come three.js: x a destra, y in alto, -z davanti.

/** Dove sta la testa di chi gioca: il visore dà solo la rotazione, la posizione è fissa. */
export const TESTA = { x: 0, y: 1.5, z: 0 };
/** Il piano del banco: 42 cm sotto gli occhi, dove le mani arrivano da seduti e in piedi. */
export const BANCO_Y = 1.08;
/** Centro dell'impasto sul banco. */
export const CENTRO = { x: 0, z: -0.42 };

/** La pallina di partenza e la pizza finita: 33 cm di diametro, lo stesso del Pizzometro. */
export const R_INIZIO = 0.075;
export const R_PIZZA = 0.165;
export const R_MASSIMO = R_PIZZA * 1.15;
export const SETTORI = 24;

/** Le ricette vengono dal menù vero (src/data/menu.js: `margherita`, `merel`). */
export const RICETTE = {
  margherita: {
    id: 'margherita',
    nome: { it: 'Margherita', en: 'Margherita' },
    condimenti: [{ tipo: 'mozzarella', pezzi: 6 }],
  },
  merel: {
    id: 'merel',
    nome: { it: 'Merel', en: 'Merel' },
    condimenti: [
      { tipo: 'mozzarella', pezzi: 4 },
      { tipo: 'salame', pezzi: 3 },
      { tipo: 'tonno', pezzi: 3 },
      { tipo: 'carciofi', pezzi: 3 },
    ],
  },
};

const TAU = Math.PI * 2;
const limita = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------- impasto

export function creaImpasto() {
  return { raggi: new Float64Array(SETTORI).fill(R_INIZIO) };
}

export function raggioMedio(imp) {
  let s = 0;
  for (let i = 0; i < SETTORI; i++) s += imp.raggi[i];
  return s / SETTORI;
}

/** Raggio dell'impasto in una direzione (angolo in radianti, atan2(z, x)). */
export function raggioVerso(imp, angolo) {
  const t = (((angolo % TAU) + TAU) % TAU) / TAU * SETTORI;
  const i = Math.floor(t) % SETTORI;
  const f = t - Math.floor(t);
  return imp.raggi[i] * (1 - f) + imp.raggi[(i + 1) % SETTORI] * f;
}

/**
 * Una mano che lavora l'impasto. (dx, dz) è la mano rispetto al centro,
 * `lavoro` i metri che ha percorso premendo in questo fotogramma.
 * L'impasto cresce dalla parte dove sta la mano: per farlo tondo bisogna girarci intorno.
 */
export function stendi(imp, dx, dz, lavoro) {
  if (!(lavoro > 0)) return 0;
  const d = Math.hypot(dx, dz);
  const ang = Math.atan2(dz, dx);
  if (d > raggioVerso(imp, ang) + 0.07) return 0; // fuori dall'impasto: è farina
  const alCentro = d < 0.035;
  let cresciuto = 0;
  for (let i = 0; i < SETTORI; i++) {
    const a = (i / SETTORI) * TAU;
    let peso;
    if (alCentro) peso = 0.3;
    else {
      const c = Math.cos(a - ang);
      peso = c > 0 ? c * c * c : 0;
    }
    if (peso === 0) continue;
    const r = imp.raggi[i];
    const freno = Math.sqrt(limita((R_MASSIMO - r) / (R_MASSIMO - R_INIZIO), 0, 1));
    const dr = 0.14 * lavoro * peso * freno;
    imp.raggi[i] = Math.min(R_MASSIMO, r + dr);
    cresciuto += dr;
  }
  // l'impasto è elastico: i settori vicini si tirano dietro
  const k = Math.min(0.25, lavoro * 1.5);
  const prima = Float64Array.from(imp.raggi);
  for (let i = 0; i < SETTORI; i++) {
    const a = prima[(i + SETTORI - 1) % SETTORI];
    const b = prima[(i + 1) % SETTORI];
    imp.raggi[i] = prima[i] + k * (a + b - 2 * prima[i]) * 0.5;
  }
  return cresciuto / SETTORI;
}

export function progressoStesa(imp) {
  return limita((raggioMedio(imp) - R_INIZIO) / (R_PIZZA - R_INIZIO), 0, 1);
}

export function stesaCompleta(imp) {
  return raggioMedio(imp) >= R_PIZZA;
}

/** 100 = tonda perfetta. Conta solo quanto i raggi si somigliano. */
export function votoStesa(imp) {
  const m = raggioMedio(imp);
  let v = 0;
  for (let i = 0; i < SETTORI; i++) v += (imp.raggi[i] - m) ** 2;
  const cv = Math.sqrt(v / SETTORI) / m;
  return Math.round(100 * limita(1 - cv / 0.18, 0, 1));
}

// ---------------------------------------------------------------- pomodoro

/** Mezza larghezza della griglia del sugo (e della tela disegnata sulla pizza). */
export const R_GRIGLIA = 0.2;
export const N_GRIGLIA = 28;

export function creaSugo() {
  return { celle: new Uint8Array(N_GRIGLIA * N_GRIGLIA) };
}

/** Versa una mestolata centrata in (x, z) rispetto al centro. Torna le celle nuove. */
export function versa(sugo, x, z, raggio) {
  const passo = (2 * R_GRIGLIA) / N_GRIGLIA;
  let nuove = 0;
  for (let j = 0; j < N_GRIGLIA; j++) {
    const cz = -R_GRIGLIA + (j + 0.5) * passo;
    if (Math.abs(cz - z) > raggio) continue;
    for (let i = 0; i < N_GRIGLIA; i++) {
      const cx = -R_GRIGLIA + (i + 0.5) * passo;
      if ((cx - x) ** 2 + (cz - z) ** 2 > raggio * raggio) continue;
      const k = j * N_GRIGLIA + i;
      if (!sugo.celle[k]) {
        sugo.celle[k] = 1;
        nuove++;
      }
    }
  }
  return nuove;
}

/** Quanto disco è coperto, quanto sugo è finito sul cornicione, quanto sul banco. */
export function misuraSugo(sugo, imp) {
  const passo = (2 * R_GRIGLIA) / N_GRIGLIA;
  let dentro = 0, dentroPiene = 0, bordo = 0, bordoPiene = 0, fuori = 0;
  for (let j = 0; j < N_GRIGLIA; j++) {
    for (let i = 0; i < N_GRIGLIA; i++) {
      const cx = -R_GRIGLIA + (i + 0.5) * passo;
      const cz = -R_GRIGLIA + (j + 0.5) * passo;
      const d = Math.hypot(cx, cz);
      const r = raggioVerso(imp, Math.atan2(cz, cx));
      const piena = sugo.celle[j * N_GRIGLIA + i] === 1;
      if (d < 0.8 * r) {
        dentro++;
        if (piena) dentroPiene++;
      } else if (d >= 0.9 * r && d < r) {
        bordo++;
        if (piena) bordoPiene++;
      } else if (d >= r + passo && piena) fuori++;
    }
  }
  return {
    copertura: dentro ? dentroPiene / dentro : 0,
    bordo: bordo ? bordoPiene / bordo : 0,
    fuori,
  };
}

/** Sotto questa copertura la pizza non va avanti: è ancora bianca. */
export const SUGO_MINIMO = 0.6;
export const SUGO_PIENO = 0.93;

export function votoSugo(m) {
  const pieno = limita(m.copertura / 0.92, 0, 1);
  const sporco = 1 - 0.6 * limita(m.bordo, 0, 1);
  return Math.round(100 * pieno * sporco);
}

// ---------------------------------------------------------------- condimenti

/** Un pezzo lasciato in (x, z) rispetto al centro: sta sulla pizza? */
export function sullaPizza(imp, x, z) {
  return Math.hypot(x, z) < raggioVerso(imp, Math.atan2(z, x)) - 0.012;
}

/**
 * Voto dei condimenti: sparsi su tutti gli spicchi, né tutti al centro né tutti
 * sul bordo, e non uno sopra l'altro.
 */
export function votoCondimento(pezzi, imp) {
  if (!pezzi.length) return 0;
  const SPICCHI = 6;
  const visti = new Set();
  let somma = 0;
  for (const p of pezzi) {
    const ang = Math.atan2(p.z, p.x);
    visti.add(Math.floor((((ang % TAU) + TAU) % TAU) / TAU * SPICCHI) % SPICCHI);
    somma += Math.hypot(p.x, p.z) / raggioVerso(imp, ang);
  }
  const sparsi = visti.size / Math.min(SPICCHI, pezzi.length);
  const media = somma / pezzi.length; // 0 = tutti al centro, 1 = tutti sul bordo
  const equilibrio = limita(1 - Math.abs(media - 0.5) * 2.2, 0, 1);
  let sovrapposti = 0;
  for (let i = 0; i < pezzi.length; i++)
    for (let j = i + 1; j < pezzi.length; j++)
      if (Math.hypot(pezzi[i].x - pezzi[j].x, pezzi[i].z - pezzi[j].z) < 0.04) sovrapposti++;
  return Math.round(limita(100 * (0.6 * sparsi + 0.4 * equilibrio) - 8 * sovrapposti, 0, 100));
}

// ---------------------------------------------------------------- forno

/**
 * Il forno, in secondi di gioco. Un forno a legna cuoce in un minuto e mezzo:
 * qui il tempo è stretto di dieci volte, le proporzioni fra cruda, giusta e
 * bruciata restano quelle.
 */
export const COTTURA = { cotta: 9, giustaFino: 14, bruciata: 21 };

export const FORNO = {
  boccaZ: -0.8, // la faccia del forno
  pianoY: BANCO_Y + 0.12, // il piano di cottura, un gradino sopra il banco
  centroZ: -1.22,
  depositoDa: -1.05, // la pizza si lascia solo oltre qui
  depositoA: -1.32,
};

/** Da 0 (cruda) a 1 (giusta) a 2 (carbone). Serve a colorarla. */
export function livelloCottura(t) {
  if (t <= COTTURA.cotta) return limita(t / COTTURA.cotta, 0, 1);
  if (t <= COTTURA.giustaFino) return 1;
  return limita(1 + (t - COTTURA.giustaFino) / (COTTURA.bruciata - COTTURA.giustaFino), 1, 2);
}

export function statoCottura(t) {
  if (t < COTTURA.cotta * 0.55) return 'cruda';
  if (t < COTTURA.cotta) return 'pallida';
  if (t <= COTTURA.giustaFino) return 'giusta';
  if (t < COTTURA.bruciata) return 'scura';
  return 'bruciata';
}

export function votoCottura(t) {
  if (t < COTTURA.cotta) return Math.round(100 * (t / COTTURA.cotta) ** 1.5);
  if (t <= COTTURA.giustaFino) return 100;
  return Math.round(100 * limita(1 - (t - COTTURA.giustaFino) / (COTTURA.bruciata - COTTURA.giustaFino), 0, 1));
}

/**
 * La pala scorre nella mano: 27 cm di braccio diventano gli 83 cm che separano
 * il banco dal fondo del forno. Entra la z della mano, esce la z del piatto della
 * pala. `zRiferimento` è dove stava la mano quando l'ha presa: lì il piatto è
 * sopra il centro del banco, e tornarci vuol dire aver sfornato.
 */
export function zPala(zMano, zRiferimento = -0.3) {
  return limita(CENTRO.z + (zMano - zRiferimento) * 3.1, -1.38, -0.36);
}

/** Il riferimento della pala, dal punto dove è stata presa: mai troppo vicino né troppo lontano. */
export function riferimentoPala(zPresa) {
  return limita(zPresa, -0.36, -0.24);
}

/** Fasi dell'infornata: sullaPala → inForno → ritorno → servita. */
export function creaInfornata() {
  return { fase: 'sullaPala', zMin: 0, pizzaZ: 0, armata: false, tForno: 0 };
}

/**
 * Un passo dell'infornata. `z` è il piatto della pala. Torna l'evento, se c'è:
 * 'deposta' (la pizza resta nel forno), 'ripresa' (è di nuovo sulla pala), 'servita'.
 */
export function passoInfornata(st, z, dt) {
  if (st.fase === 'sullaPala') {
    if (z < st.zMin) st.zMin = z;
    // si lascia tirando indietro la pala, come fa il pizzaiolo
    if (st.zMin < FORNO.depositoDa && z > st.zMin + 0.1) {
      st.fase = 'inForno';
      st.pizzaZ = limita(st.zMin, FORNO.depositoA, FORNO.depositoDa);
      st.armata = false;
      return 'deposta';
    }
    return null;
  }
  if (st.fase === 'inForno') {
    st.tForno += dt;
    if (!st.armata) {
      if (z > FORNO.boccaZ - 0.08) st.armata = true; // la pala deve prima uscire
    } else if (Math.abs(z - st.pizzaZ) < 0.1) {
      st.fase = 'ritorno';
      return 'ripresa';
    }
    return null;
  }
  if (st.fase === 'ritorno') {
    if (z < FORNO.boccaZ) st.tForno += dt; // finché è dentro, cuoce
    if (z > -0.52) {
      st.fase = 'servita';
      return 'servita';
    }
  }
  return null;
}

// ---------------------------------------------------------------- voto finale

export const PESI = { stesa: 0.25, sugo: 0.25, condimento: 0.2, cottura: 0.3 };

export function votoFinale(v) {
  return Math.round(
    v.stesa * PESI.stesa + v.sugo * PESI.sugo + v.condimento * PESI.condimento + v.cottura * PESI.cottura,
  );
}

/** Le quattro fasce del giudizio. Le parole stanno in testi.js. */
export function fascia(totale) {
  if (totale >= 85) return 3;
  if (totale >= 70) return 2;
  if (totale >= 50) return 1;
  return 0;
}
