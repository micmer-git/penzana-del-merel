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
export const R_INIZIO = 0.06;
export const R_PIZZA = 0.165;
export const R_MASSIMO = R_PIZZA * 1.15;
export const SETTORI = 24;

/**
 * Le ricette vengono dal menù vero (src/data/menu.js): stesso `id`, stesso nome, e
 * i condimenti sono quelli della descrizione (i pelati sono il passo del pomodoro;
 * origano, peperoncino e olio non sono pezzi da posare). `pezzi` è quanti se ne
 * mettono su una pizza da 33 cm. Un test controlla che ogni condimento stia nel menù.
 */
const ricetta = (id, it, en, ...condimenti) => ({
  id, nome: { it, en }, condimenti: condimenti.map(([tipo, pezzi]) => ({ tipo, pezzi })),
});
export const RICETTE = {
  margherita: ricetta('margherita', 'Margherita', 'Margherita', ['mozzarella', 6]),
  marinara: ricetta('marinara', 'Marinara', 'Marinara', ['aglio', 6], ['basilico', 4]),
  prosciutto: ricetta('prosciutto', 'Prosciutto', 'Prosciutto', ['mozzarella', 5], ['prosciutto', 4]),
  romana: ricetta('romana', 'Romana', 'Romana', ['mozzarella', 5], ['olive', 7]),
  caprese: ricetta('caprese', 'Caprese', 'Caprese', ['mozzarella', 5], ['pomodorini', 6], ['basilico', 4]),
  diavola: ricetta('diavola', 'Diavola', 'Diavola', ['mozzarella', 5], ['salamino', 7], ['acciughe', 3]),
  napoli: ricetta('napoli', 'Napoli', 'Napoli', ['mozzarella', 5], ['acciughe', 4], ['capperi', 8], ['basilico', 3]),
  capricciosa: ricetta('capricciosa', 'Capricciosa', 'Capricciosa', ['mozzarella', 5], ['prosciutto', 3], ['carciofi', 4], ['funghi', 5]),
  '4stagioni': ricetta('4stagioni', '4 Stagioni', '4 Seasons', ['mozzarella', 4], ['prosciutto', 3], ['carciofi', 3], ['funghi', 4], ['olive', 5]),
  merel: ricetta('merel', 'Merel', 'Merel', ['mozzarella', 4], ['salame', 4], ['tonno', 4], ['carciofi', 3]),
  // nel menù non ha i pelati: è bianca, e il passo del pomodoro si salta
  paradiso: { ...ricetta('paradiso', 'Paradiso', 'Paradise', ['mozzarella', 7], ['mele', 6], ['gorgonzola', 4]), bianca: true },
};
/** Come il menù chiama ogni condimento (serve al test che li confronta con le descrizioni). */
export const NEL_MENU = {
  mozzarella: 'mozzarella', aglio: 'aglio', basilico: 'basilico', prosciutto: 'prosciutto cotto', olive: 'olive',
  pomodorini: 'pomodorini', salamino: 'salamino', acciughe: 'acciughe', capperi: 'capperi', carciofi: 'carciofi',
  funghi: 'funghi', salame: 'salame', tonno: 'tonno', mele: 'mele', gorgonzola: 'gorgonzola',
};
/** L'ordine in cui arrivano le comande: dalla più semplice a quella della casa. */
export const SERVIZIO = ['margherita', 'prosciutto', 'romana', 'caprese', 'diavola', 'capricciosa', 'napoli', 'paradiso', 'marinara', '4stagioni', 'merel'];

const TAU = Math.PI * 2;
const limita = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------- impasto

/** Il cornicione: quei due centimetri d'orlo che il pizzaiolo non schiaccia mai. */
export const LARGO_CORNICIONE = 0.022;
/** Un panetto da 250 grammi: 230 centimetri cubi, che stendendo non cambiano. */
export const VOLUME_IMPASTO = 2.3e-4;

/** `raggi`: quanto è largo in ogni direzione. `bordo`: quanto cornicione è rimasto lì (1 intatto, 0 schiacciato). */
export function creaImpasto() {
  return { raggi: new Float64Array(SETTORI).fill(R_INIZIO), bordo: new Float64Array(SETTORI).fill(1) };
}

export function raggioMedio(imp) {
  let s = 0;
  for (let i = 0; i < SETTORI; i++) s += imp.raggi[i];
  return s / SETTORI;
}

/**
 * Raggio dell'impasto in una direzione (angolo in radianti, atan2(z, x)).
 * Fra un settore e l'altro passa una curva, non una spezzata: l'orlo non ha spigoli.
 */
export function raggioVerso(imp, angolo) {
  const t = (((angolo % TAU) + TAU) % TAU) / TAU * SETTORI;
  const i = Math.floor(t) % SETTORI;
  const f = t - Math.floor(t);
  const r = imp.raggi;
  const p0 = r[(i + SETTORI - 1) % SETTORI], p1 = r[i], p2 = r[(i + 1) % SETTORI], p3 = r[(i + 2) % SETTORI];
  return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
}

/** Quanto cornicione c'è in una direzione, 0..1. */
export function bordoVerso(imp, angolo) {
  const t = (((angolo % TAU) + TAU) % TAU) / TAU * SETTORI;
  const i = Math.floor(t) % SETTORI;
  const f = t - Math.floor(t);
  return imp.bordo[i] * (1 - f) + imp.bordo[(i + 1) % SETTORI] * f;
}

export function bordoMedio(imp) {
  let s = 0;
  for (let i = 0; i < SETTORI; i++) s += imp.bordo[i];
  return s / SETTORI;
}

/** L'area del disco, in metri quadri. */
export function areaImpasto(imp) {
  let a = 0;
  for (let i = 0; i < SETTORI; i++) a += imp.raggi[i] * imp.raggi[i];
  return (a / SETTORI) * Math.PI;
}

/** Lo spessore che l'impasto avrebbe se fosse tutto uguale: il volume non cambia, quindi allargando si assottiglia. */
export function spessoreMedio(imp) {
  return VOLUME_IMPASTO / areaImpasto(imp);
}

/**
 * Una mano che lavora l'impasto. (dx, dz) è la mano rispetto al centro,
 * `lavoro` i metri che ha percorso premendo in questo fotogramma.
 * L'impasto cresce dalla parte dove sta la mano: per farlo tondo bisogna girarci intorno.
 * Chi lavora sull'orlo invece che dal centro in fuori schiaccia il cornicione.
 */
export function stendi(imp, dx, dz, lavoro) {
  if (!(lavoro > 0)) return 0;
  const d = Math.hypot(dx, dz);
  const ang = Math.atan2(dz, dx);
  const qui = raggioVerso(imp, ang);
  if (d > qui + 0.07) return 0; // fuori dall'impasto: è farina
  const alCentro = d < 0.035;
  // la pallina è tutta sotto il palmo e un orlo ancora non ce l'ha: si schiaccia solo dopo
  const sulBordo = d > qui - 0.03 ? limita((progressoStesa(imp) - 0.25) / 0.3, 0, 1) : 0;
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
    if (sulBordo > 0) imp.bordo[i] = Math.max(0, imp.bordo[i] - 3 * lavoro * peso * sulBordo);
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
  const p = (raggioMedio(imp) - R_INIZIO) / (R_PIZZA - R_INIZIO);
  return p < 1e-9 ? 0 : Math.min(1, p); // la media di 24 raggi uguali non è esattamente quel raggio
}

export function stesaCompleta(imp) {
  return raggioMedio(imp) >= R_PIZZA;
}

/** 100 = tonda perfetta e col cornicione intatto. La tondezza conta per tre quarti. */
export function votoStesa(imp) {
  const m = raggioMedio(imp);
  let v = 0;
  for (let i = 0; i < SETTORI; i++) v += (imp.raggi[i] - m) ** 2;
  const cv = Math.sqrt(v / SETTORI) / m;
  return Math.round(100 * limita(1 - cv / 0.18, 0, 1) * (0.74 + 0.26 * bordoMedio(imp)));
}

// ---------------------------------------------------------------- pomodoro

// Il pomodoro è un liquido denso: una griglia di spessori, in millimetri, sopra il
// «terreno» dell'impasto. Versato fa un mucchio, il mucchio cola piano finché la
// sua pendenza è quella che un pelato schiacciato regge, e il fondo del mestolo lo
// tira dove serve. Il cornicione è un argine: per scavalcarlo ce ne vuole troppo.

/** Mezza larghezza della griglia del sugo (e della tela disegnata sulla pizza). */
export const R_GRIGLIA = 0.2;
export const N_GRIGLIA = 64;
const PASSO_G = (2 * R_GRIGLIA) / N_GRIGLIA;
/** Millilitri che stanno in una cella alta un millimetro. */
export const ML_PER_MM = PASSO_G * PASSO_G * 1000;
/** Un mestolo da pizzeria, e quanto in fretta si vuota. */
export const MESTOLO_ML = 90;
export const VERSA_ML_S = 60;
/** Sotto questo spessore l'impasto è solo macchiato: non conta come coperto. */
const VELO = 0.3;
/** Il dislivello, in millimetri fra due celle, che il pomodoro regge senza muoversi. */
const REGGE = 0.2;
/** Quanto è alto il cornicione crudo sopra il piano dell'impasto, e il banco sotto. */
const ARGINE_MM = 7;
const BANCO_MM = -3;

export function creaSugo() {
  const n = N_GRIGLIA * N_GRIGLIA;
  return { mm: new Float32Array(n), terreno: new Float32Array(n), _d: new Float32Array(n), versato: 0, mosso: 0 };
}

/** Dove sta il centro della cella (i, j), rispetto al centro della pizza. */
const cellaX = (i) => -R_GRIGLIA + (i + 0.5) * PASSO_G;

/** Prepara il terreno su cui scorrerà il pomodoro: l'impasto com'è adesso. */
export function terrenoSugo(sugo, imp) {
  for (let j = 0; j < N_GRIGLIA; j++) {
    for (let i = 0; i < N_GRIGLIA; i++) {
      const x = cellaX(i), z = cellaX(j);
      const d = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      const r = raggioVerso(imp, ang);
      let h = BANCO_MM;
      if (d < r) {
        const t = (r - d) / LARGO_CORNICIONE; // 0 all'orlo, 1 dove il cornicione finisce
        h = t < 1 ? ARGINE_MM * bordoVerso(imp, ang) * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7 : 0;
      }
      sugo.terreno[j * N_GRIGLIA + i] = h;
    }
  }
}

/** Versa `ml` millilitri attorno a (x, z): una colata larga due centimetri. Torna quanto ne è entrato in griglia. */
export function versa(sugo, x, z, ml) {
  if (!(ml > 0)) return 0;
  const S = 0.011; // metri
  const i0 = Math.floor((x - 3 * S + R_GRIGLIA) / PASSO_G), i1 = Math.ceil((x + 3 * S + R_GRIGLIA) / PASSO_G);
  const j0 = Math.floor((z - 3 * S + R_GRIGLIA) / PASSO_G), j1 = Math.ceil((z + 3 * S + R_GRIGLIA) / PASSO_G);
  let somma = 0;
  const pesi = [];
  for (let j = Math.max(0, j0); j <= Math.min(N_GRIGLIA - 1, j1); j++) {
    for (let i = Math.max(0, i0); i <= Math.min(N_GRIGLIA - 1, i1); i++) {
      const p = Math.exp(-((cellaX(i) - x) ** 2 + (cellaX(j) - z) ** 2) / (2 * S * S));
      pesi.push(j * N_GRIGLIA + i, p);
      somma += p;
    }
  }
  if (!(somma > 0)) return 0;
  for (let k = 0; k < pesi.length; k += 2) sugo.mm[pesi[k]] += ((ml * pesi[k + 1]) / somma) / ML_PER_MM;
  sugo.versato += ml;
  return ml;
}

/**
 * Il pomodoro cola: dove il pelo è più alto di quello accanto (più di quanto regge
 * da fermo) un po' passa di là. Un mucchio alto crolla in fretta, un velo striscia
 * appena: la corsa cresce col quadrato dello spessore. Il volume non cambia.
 * Torna i millilitri mossi.
 */
export function scorri(sugo, dt) {
  const N = N_GRIGLIA, mm = sugo.mm, terra = sugo.terreno, d = sugo._d;
  let alto = 0;
  for (let a = 0; a < N * N; a++) if (mm[a] > alto) alto = mm[a];
  if (alto <= 0) { sugo.mosso = 0; return 0; }
  // quanto corre il più alto decide in quanti passi piccoli si spezza il fotogramma
  const D0 = 230; // mm² al secondo, per un velo
  const cella2 = (PASSO_G * 1000) ** 2;
  const corsa = (h) => D0 * (1 + (h * h) / 2.2);
  const giri = Math.min(8, Math.max(1, Math.ceil((corsa(alto) * dt) / (0.2 * cella2))));
  let mosso = 0;
  const passa = (a, b) => {
    const dis = terra[a] + mm[a] - terra[b] - mm[b];
    if (dis > REGGE) {
      if (mm[a] <= 0) return;
      const q = Math.min(mm[a] * 0.24, Math.min(0.2, (corsa(mm[a]) * dt) / (giri * cella2)) * (dis - REGGE));
      d[a] -= q; d[b] += q; mosso += q;
    } else if (dis < -REGGE) {
      if (mm[b] <= 0) return;
      const q = Math.min(mm[b] * 0.24, Math.min(0.2, (corsa(mm[b]) * dt) / (giri * cella2)) * (-dis - REGGE));
      d[b] -= q; d[a] += q; mosso += q;
    }
  };
  for (let g = 0; g < giri; g++) {
    d.fill(0);
    const prima = mosso;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * N + i;
        if (i + 1 < N) passa(a, a + 1);
        if (j + 1 < N) passa(a, a + N);
      }
    }
    if (mosso === prima) break;
    for (let a = 0; a < N * N; a++) mm[a] += d[a];
  }
  sugo.mosso = mosso * ML_PER_MM;
  return sugo.mosso;
}

/**
 * Il fondo del mestolo passa in (x, z) andando verso (dx, dz): il pomodoro che sta
 * più in alto di un velo viene spinto davanti e ai lati. Torna i millilitri spostati.
 */
export function spalma(sugo, x, z, dx, dz, raggio = 0.03, velo = 0.9) {
  const N = N_GRIGLIA, mm = sugo.mm;
  const l = Math.hypot(dx, dz);
  const ux = l > 1e-6 ? dx / l : 0, uz = l > 1e-6 ? dz / l : 0;
  const i0 = Math.max(0, Math.floor((x - raggio + R_GRIGLIA) / PASSO_G)), i1 = Math.min(N - 1, Math.ceil((x + raggio + R_GRIGLIA) / PASSO_G));
  const j0 = Math.max(0, Math.floor((z - raggio + R_GRIGLIA) / PASSO_G)), j1 = Math.min(N - 1, Math.ceil((z + raggio + R_GRIGLIA) / PASSO_G));
  let mosso = 0;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const cx = cellaX(i) - x, cz = cellaX(j) - z;
      const dist = Math.hypot(cx, cz);
      if (dist > raggio) continue;
      const a = j * N + i;
      const troppo = mm[a] - velo;
      if (troppo <= 0) continue;
      // metà va avanti nel verso del gesto, metà di lato, appena fuori dal mestolo
      const fx = dist > 1e-6 ? cx / dist : ux, fz = dist > 1e-6 ? cz / dist : uz;
      const vx = ux * 0.65 + fx * 0.35, vz = uz * 0.65 + fz * 0.35;
      const lv = Math.hypot(vx, vz) || 1;
      const ti = Math.round((x + (vx / lv) * (raggio + PASSO_G) + cx * 0.3 + R_GRIGLIA) / PASSO_G - 0.5);
      const tj = Math.round((z + (vz / lv) * (raggio + PASSO_G) + cz * 0.3 + R_GRIGLIA) / PASSO_G - 0.5);
      if (ti < 0 || tj < 0 || ti >= N || tj >= N) continue;
      const q = troppo * 0.6;
      mm[a] -= q;
      mm[tj * N + ti] += q;
      mosso += q;
    }
  }
  return mosso * ML_PER_MM;
}

/** Lo spessore del pomodoro in (x, z), in millimetri (fra le celle si sfuma). */
export function sugoIn(sugo, x, z) {
  const N = N_GRIGLIA;
  const u = limita((x + R_GRIGLIA) / PASSO_G - 0.5, 0, N - 1.001), v = limita((z + R_GRIGLIA) / PASSO_G - 0.5, 0, N - 1.001);
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const a = j * N + i;
  return (sugo.mm[a] * (1 - fu) + sugo.mm[a + 1] * fu) * (1 - fv) + (sugo.mm[a + N] * (1 - fu) + sugo.mm[a + N + 1] * fu) * fv;
}

/**
 * Quanto disco è coperto, quanto pomodoro è finito sul cornicione e quanto sul banco
 * (in millilitri), quanto è spesso in media e quanto è a pozze (`grumi`: 0 = liscio).
 */
export function misuraSugo(sugo, imp) {
  let dentro = 0, dentroPiene = 0, bordo = 0, bordoPiene = 0, fuori = 0, somma = 0, quadri = 0, totale = 0;
  for (let j = 0; j < N_GRIGLIA; j++) {
    for (let i = 0; i < N_GRIGLIA; i++) {
      const cx = cellaX(i), cz = cellaX(j);
      const d = Math.hypot(cx, cz);
      const r = raggioVerso(imp, Math.atan2(cz, cx));
      const h = sugo.mm[j * N_GRIGLIA + i];
      totale += h;
      if (d < r - LARGO_CORNICIONE - 0.006) {
        dentro++;
        if (h > VELO) { dentroPiene++; somma += h; quadri += h * h; }
      } else if (d >= r - LARGO_CORNICIONE * 0.75 && d < r) {
        bordo++;
        if (h > VELO) bordoPiene++;
      } else if (d >= r + PASSO_G) fuori += h;
    }
  }
  const media = dentroPiene ? somma / dentroPiene : 0;
  const scarto = dentroPiene ? Math.sqrt(Math.max(0, quadri / dentroPiene - media * media)) : 0;
  return {
    copertura: dentro ? dentroPiene / dentro : 0,
    bordo: bordo ? bordoPiene / bordo : 0,
    fuori: fuori * ML_PER_MM,
    media,
    grumi: media > 0 ? scarto / media : 0,
    ml: totale * ML_PER_MM,
  };
}

/** Sotto questa copertura la pizza non va avanti: è ancora bianca. */
export const SUGO_MINIMO = 0.6;
export const SUGO_PIENO = 0.93;

/** Coperta, cornicione pulito, niente sul banco, steso liscio, e non affogata. */
export function votoSugo(m) {
  const pieno = limita(m.copertura / 0.92, 0, 1);
  const sporco = 1 - 0.6 * limita(m.bordo, 0, 1);
  const perso = 1 - 0.35 * limita((m.fuori || 0) / 30, 0, 1);
  const liscio = 1 - 0.22 * limita(((m.grumi || 0) - 0.55) / 0.7, 0, 1);
  const giusto = 1 - 0.2 * limita(((m.media || 0) - 2.6) / 1.5, 0, 1);
  return Math.round(100 * pieno * sporco * perso * liscio * giusto);
}

// ---------------------------------------------------------------- condimenti

/** Un pezzo lasciato in (x, z) rispetto al centro: sta sulla pizza? */
export function sullaPizza(imp, x, z) {
  return Math.hypot(x, z) < raggioVerso(imp, Math.atan2(z, x)) - 0.012;
}

/**
 * Voto dei condimenti. `pezzi`: quelli rimasti sulla pizza, { tipo, x, z }.
 * Ogni condimento sparso su tutti gli spicchi, né tutti al centro né tutti sul
 * bordo, non uno sopra l'altro, e — se si dice la ricetta — tutti quelli chiesti.
 */
export function votoCondimento(pezzi, imp, condimenti = null) {
  if (!pezzi.length) return 0;
  const SPICCHI = 6;
  const perTipo = new Map();
  let somma = 0;
  for (const p of pezzi) {
    const ang = Math.atan2(p.z, p.x);
    const tipo = p.tipo || '';
    if (!perTipo.has(tipo)) perTipo.set(tipo, { n: 0, visti: new Set() });
    const t = perTipo.get(tipo);
    t.n++;
    t.visti.add(Math.floor((((ang % TAU) + TAU) % TAU) / TAU * SPICCHI) % SPICCHI);
    somma += Math.hypot(p.x, p.z) / raggioVerso(imp, ang);
  }
  let sparsi = 0;
  for (const t of perTipo.values()) sparsi += (t.visti.size / Math.min(SPICCHI, t.n)) * t.n;
  sparsi /= pezzi.length;
  const media = somma / pezzi.length; // 0 = tutti al centro, 1 = tutti sul bordo
  const equilibrio = limita(1 - Math.abs(media - 0.5) * 2.2, 0, 1);
  let sovrapposti = 0;
  for (let i = 0; i < pezzi.length; i++)
    for (let j = i + 1; j < pezzi.length; j++)
      if (Math.hypot(pezzi[i].x - pezzi[j].x, pezzi[i].z - pezzi[j].z) < (pezzi[i].tipo === pezzi[j].tipo ? 0.04 : 0.022)) sovrapposti++;
  let completo = 1;
  if (condimenti) {
    let chiesti = 0, messi = 0;
    for (const c of condimenti) {
      chiesti += c.pezzi;
      messi += Math.min(c.pezzi, perTipo.get(c.tipo)?.n || 0);
    }
    completo = chiesti ? messi / chiesti : 1;
  }
  return Math.round(limita(100 * (0.6 * sparsi + 0.4 * equilibrio) - 8 * sovrapposti, 0, 100) * completo);
}

// ---------------------------------------------------------------- forno

/**
 * Il forno, in secondi di gioco. Un forno a legna cuoce in un minuto e mezzo: qui
 * metà, quanto basta a stendere la pizza dopo mentre questa cuoce. Le proporzioni
 * fra cruda, giusta e bruciata restano quelle.
 */
export const COTTURA = { cotta: 45, giustaFino: 80, bruciata: 125 };

export const FORNO = {
  boccaZ: -0.8, // la faccia del forno
  pianoY: BANCO_Y + 0.12, // il piano di cottura, un gradino sopra il banco
  centroZ: -1.22,
  depositoDa: -1.05, // la pizza si lascia solo oltre qui
  depositoA: -1.32,
  fuoriDa: -0.6, // riportata fin qui la pizza è uscita dalla bocca: si serve
  pernoZ: -0.9, // dentro la bocca il manico fa perno qui: la pala entra di sbieco
};

/**
 * I due posti del forno: uno a destra e uno a sinistra della bocca, col fuoco in
 * fondo al centro. La pala, entrando di sbieco, arriva a una pizza senza passare
 * sull'altra (lo conta un test); se ci passa perché entra storta, il piatto la
 * scavalca (partita.js), non la attraversa.
 */
export const POSTI_FORNO = [{ x: 0.3, z: -1.26 }, { x: -0.3, z: -1.26 }];
/** Il fuoco, in fondo al centro: il letto di brace è largo 60 cm, e il piatto della pala non ci entra. */
export const FUOCO = { x: 0, z: -1.74, raggio: 0.34, sfiora: 0.04 };
/** Di quanto gira al massimo la pala che fa perno nella bocca. */
export const GIRO_PALA = 0.72;
/** La volta, in pianta: un cerchio. Il piatto si ferma a un dito dal muro. */
export const VOLTA = { z: -1.42, raggio: 0.605 };
/** Il piatto della pala: mezza larghezza, quanto sporge avanti e dietro il suo centro. */
export const LAMA = { mezza: 0.175, punta: 0.245, coda: 0.185 };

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
 * La pala scorre nella mano: 31 cm di braccio diventano i 96 cm che separano il
 * banco dal fondo del forno. Entra la z della mano, esce quanto è avanti il piatto
 * (la sua z, finché va dritto). `zRiferimento` è dove stava la mano quando l'ha
 * presa: lì il piatto è sopra il centro del banco.
 */
export function zPala(zMano, zRiferimento = -0.3) {
  return limita(CENTRO.z + (zMano - zRiferimento) * 3.1, -1.38, -0.36);
}

/** Il riferimento della pala, dal punto dove è stata presa: mai troppo vicino né troppo lontano. */
export function riferimentoPala(zPresa) {
  return limita(zPresa, -0.36, -0.24);
}

/**
 * Dove sta il piatto della pala, data la mano. Fuori dal forno segue la mano di
 * lato (un po' meno di lei); dentro, il manico fa perno nella bocca: la mano a
 * sinistra manda il piatto a destra, come una pala vera. `giro` è l'angolo del
 * piatto (0 = dritto verso il fondo, positivo = verso destra).
 */
export function posaPala(xMano, zMano, zRiferimento, dritta = 0) {
  const avanti = zPala(zMano, zRiferimento);
  const perno = FORNO.pernoZ;
  const storta = 1 - limita(dritta, 0, 1); // `dritta` la riporta verso il mezzo della bocca (1 = dritta del tutto)
  if (avanti >= perno) {
    // avvicinandosi alla bocca si stringe al centro: ai lati ci sono i piedritti
    const t = limita((avanti - -0.62) / (perno - -0.62), 0, 1);
    const largo = 0.16 * (1 - t * t * (3 - 2 * t));
    const x = limita(xMano * 0.6, -largo, largo) * storta;
    return { x, z: avanti, giro: limita(Math.atan2(x - xMano, Math.max(0.25, zMano - avanti)), -GIRO_PALA, GIRO_PALA) * storta, dentro: 0 };
  }
  let lungo = perno - avanti;
  const giro = limita(Math.atan2(-xMano, Math.max(0.25, zMano - perno)), -GIRO_PALA, GIRO_PALA) * storta;
  const s = Math.sin(giro), c = Math.cos(giro);
  // la punta (il mezzo e i due angoli) si ferma davanti alla brace (dritta in fondo c'è il fuoco,
  // i posti sono ai lati) e contro il muro della volta
  for (const lato of [-LAMA.mezza, 0, LAMA.mezza]) {
    const px = LAMA.punta * s + lato * c, pz = perno - LAMA.punta * c + lato * s; // la punta con la pala tutta fuori
    let wx = px - FUOCO.x, wz = pz - FUOCO.z;
    let b = wx * s - wz * c;
    // quanto passa di fianco alla brace: se la sfiora il fermo si scioglie in un dito e mezzo, non di colpo
    const fianco = Math.sqrt(Math.max(0, wx * wx + wz * wz - b * b));
    if (fianco < FUOCO.raggio) {
      const fermo = Math.max(0, -b - Math.sqrt(FUOCO.raggio * FUOCO.raggio - fianco * fianco));
      const k = limita((fianco - (FUOCO.raggio - FUOCO.sfiora)) / FUOCO.sfiora, 0, 1);
      if (fermo < lungo) lungo = fermo + (lungo - fermo) * k * k * (3 - 2 * k);
    }
    wz = pz - VOLTA.z;
    wx = px;
    b = wx * s - wz * c;
    const disc = b * b - (wx * wx + wz * wz - VOLTA.raggio * VOLTA.raggio);
    if (disc > 0) lungo = Math.min(lungo, Math.max(0, -b + Math.sqrt(disc)));
  }
  return { x: lungo * s, z: perno - lungo * c, giro, dentro: lungo };
}

/** Un punto (x, z) del mondo visto dal piatto della pala: `lato` di fianco, `avanti` verso la punta. */
export function nelPiatto(pala, x, z) {
  const dx = x - pala.x, dz = z - pala.z, s = Math.sin(pala.giro), c = Math.cos(pala.giro);
  return { lato: dx * c + dz * s, avanti: dx * s - dz * c };
}

/** Quanto dista dal piatto (un rettangolo) un punto visto con `nelPiatto`: 0 se ci sta sopra. */
export function dalPiatto(p) {
  const dx = Math.max(0, Math.abs(p.lato) - LAMA.mezza);
  const dz = Math.max(0, p.avanti - LAMA.punta, -LAMA.coda - p.avanti);
  return Math.hypot(dx, dz);
}

/**
 * Il fuoco sta in fondo: la metà della pizza che lo guarda cuoce il 30% più in
 * fretta, l'altra il 30% più piano. Per cuocerla pari il pizzaiolo la gira.
 */
export const SBILANCIO = 0.3;

/**
 * Un passo di forno. `lati`: i secondi di forno della metà che all'inizio guardava
 * il fuoco, e dell'altra. `giri`: quante volte è stata girata di mezzo giro.
 */
export function cuociLati(lati, giri, dt) {
  const verso = giri % 2 === 0 ? 1 : -1;
  lati[0] += dt * (1 + SBILANCIO * verso);
  lati[1] += dt * (1 - SBILANCIO * verso);
}

/** Il voto della cottura contando i due lati: metà la media, metà il lato venuto peggio. */
export function votoCotturaLati(lati) {
  const a = votoCottura(lati[0]), b = votoCottura(lati[1]);
  return Math.round(0.5 * ((a + b) / 2) + 0.5 * Math.min(a, b));
}

/**
 * Cosa chiede una pizza in forno: 'gira' (la metà verso il fuoco sta correndo),
 * 'pronta' (cotta da tutte e due le parti: toglila), 'brucia', oppure null.
 */
export function avvisoCottura(lati, giri = 0) {
  const fuoco = giri % 2 === 0 ? 0 : 1;
  const avanti = Math.max(lati[0], lati[1]), indietro = Math.min(lati[0], lati[1]);
  if (avanti > COTTURA.giustaFino + 0.35 * (COTTURA.bruciata - COTTURA.giustaFino)) return 'brucia';
  if (indietro >= COTTURA.cotta) return 'pronta';
  if (lati[fuoco] >= COTTURA.cotta * 0.7 && lati[fuoco] - lati[1 - fuoco] > COTTURA.cotta * 0.2) return 'gira';
  return null;
}

/** Il posto libero più vicino a (x, z), o -1 se il forno è pieno. `forno`: un elemento per posto, nullo se libero. */
export function postoLibero(forno, x, z) {
  let scelto = -1, meglio = Infinity;
  POSTI_FORNO.forEach((p, i) => {
    if (forno[i]) return;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < meglio) { meglio = d; scelto = i; }
  });
  return scelto;
}

/**
 * La corsa di una pizza sulla pala. `fresca`: viene dal banco, cruda. Altrimenti
 * è stata ripresa nel forno, col piatto avanti di `avanti` (metri oltre il perno).
 */
export function creaCorsa(avanti, fresca) {
  return { fresca, presa: avanti, max: avanti, min: avanti };
}

/**
 * Un passo della corsa; `avanti` è quanto il piatto è dentro il forno (z del piatto
 * finché è fuori). Torna 'deposta' (tirando indietro la pala la pizza resta giù:
 * se era già stata nel forno, è girata), 'fuori' (è uscita dalla bocca) o null.
 * Si lavora in z «dritta»: più negativo = più in fondo.
 */
export function passoCorsa(st, z) {
  if (st.fresca) {
    if (z < st.min) st.min = z;
    // si lascia tirando indietro la pala, come fa il pizzaiolo
    return st.min < FORNO.depositoDa && z > st.min + 0.1 ? 'deposta' : null;
  }
  if (z > FORNO.fuoriDa) return 'fuori';
  // max: fin dove è stata portata verso la bocca; min: quanto è stata rispinta dentro da allora
  if (z > st.max) { st.max = z; st.min = z; } else if (z < st.min) st.min = z;
  // portata verso la bocca e rispinta in fondo: tirando indietro la pala resta giù, girata
  if (st.max > st.presa + 0.14 && st.min < FORNO.depositoDa && st.min < st.max - 0.14 && z > st.min + 0.1) return 'deposta';
  return null;
}

/**
 * Una pizza ferma (raggio r, appoggiata a quota 0) mentre il piatto della pala le
 * scivola sotto o se ne va. `sotto`: di quanto la punta ha passato il bordo vicino
 * (metri); `alto`: quanto è alta la faccia del piatto, alla punta, sopra il piano;
 * `pende`: l'inclinazione del piatto (la coda più alta della punta).
 *
 * La pizza è un disco rigido, e fa quello che farebbe un vassoio:
 *  - finché la punta non le è arrivata sotto il mezzo sta in bilico, col bordo
 *    lontano sul piano e appoggiata alla punta (o al piatto sotto il bordo vicino,
 *    se il piatto pende molto);
 *  - passata la punta sotto il mezzo, si corica sul piatto e ne prende la pendenza.
 * Così niente passa attraverso niente (lo conta un test). Nei primi `CUNEO`
 * centimetri la punta smussata fa da cuneo sotto l'orlo: sale senza scatto.
 *
 * Torna `su` (quanto si alza il centro), `piega` (di quanto si inclina: il bordo
 * verso la pala sale per primo) e `sopra` (0 = in bilico, 1 = tutta sul piatto).
 */
export const CUNEO = 0.03;
export function adagia(sotto, r, alto, pende = 0, massimo = 0.2) {
  if (sotto <= 0) return { su: 0, piega: 0, sopra: 0 };
  const tp = Math.tan(pende);
  const corda = 2 * r - sotto; // dal bordo lontano alla punta del piatto
  const c = limita(sotto / CUNEO, 0, 1);
  const h = alto * c * c * (3 - 2 * c);
  let m, y0, sopra;
  if (corda <= 0 || tp * corda <= h) {
    // appoggiata alla punta: da in bilico (bordo lontano sul piano) a coricata sul piatto
    const k = limita((r + 0.03 - corda) / 0.06, 0, 1);
    sopra = corda <= 0 ? 1 : k * k * (3 - 2 * k);
    const bilico = sopra < 1 ? h / corda : tp;
    m = bilico + (tp - bilico) * sopra;
    y0 = h - m * corda;
  } else {
    // il piatto pende più del bilico: bordo lontano sul piano, bordo vicino sul piatto
    m = (h + tp * sotto) / (2 * r);
    y0 = 0;
    sopra = 0;
  }
  m = Math.min(m, Math.tan(massimo));
  return { su: y0 + m * r, piega: Math.atan(m), sopra };
}

/**
 * Lo stesso bilico, ma col piatto che arriva da qualunque parte (di punta, di
 * sbieco, di fianco). `piatto`: { x, z, giro }; (cx, cz, r): la pizza ferma.
 * Torna il piano su cui sta il disco: `su` (quota del centro sopra il piano
 * d'appoggio), `gx` e `gz` (di quanto sale per metro verso +x e +z), più dove sta
 * la pizza vista dal piatto (`lato`, `avanti`) e `sopra` (0 in bilico, 1 coricata).
 *
 * In bilico il disco tocca il piano col bordo opposto al piatto e si appoggia al
 * punto del piatto più vicino al suo centro; coricato prende il piano del piatto.
 * Poi si controlla punto per punto che la faccia del piatto, dove sta sotto il
 * disco, non lo superi: se succede (piatto che pende, entrando di fianco) il disco
 * sale di quel che serve. Così non lo attraversa mai.
 */
export function adagiaSul(piatto, cx, cz, r, alto, pende = 0, massimo = 0.2) {
  const s = Math.sin(piatto.giro), c = Math.cos(piatto.giro);
  const dx = cx - piatto.x, dz = cz - piatto.z;
  const lato = dx * c + dz * s, avanti = dx * s - dz * c;
  // il punto del piatto più vicino al centro della pizza, nel riferimento del piatto
  const pl = limita(lato, -LAMA.mezza, LAMA.mezza), pa = limita(avanti, -LAMA.coda, LAMA.punta);
  const fuori = Math.hypot(lato - pl, avanti - pa);
  const dentro = Math.min(LAMA.punta - avanti, LAMA.mezza - lato, LAMA.mezza + lato, avanti + LAMA.coda);
  const sd = fuori > 0 ? fuori : -dentro; // distanza con segno del centro dal piatto: negativa se gli sta sopra
  const esito = { su: 0, gx: 0, gz: 0, sopra: 0, lato, avanti, sd };
  if (sd >= r) return esito;
  const tp = Math.tan(pende);
  const faccia = (a) => alto + tp * (LAMA.punta - a); // la faccia del piatto sale verso la coda
  const sotto = r - sd, corda = r + sd;
  const cu = limita(sotto / CUNEO, 0, 1), cuneo = cu * cu * (3 - 2 * cu);
  // coricata: il piano del piatto
  const Hc = faccia(avanti), Gca = -tp;
  let k = limita((SFUMA - sd) / (2 * SFUMA), 0, 1);
  k = k * k * (3 - 2 * k);
  // in bilico: sale dal centro verso il piatto (verso il suo interno, così girando attorno a un
  // angolo la pendenza ruota piano e non di scatto) e si appoggia al punto del piatto più vicino
  const ql = limita(lato, -LAMA.mezza + SFUMA, LAMA.mezza - SFUMA), qa = limita(avanti, -LAMA.coda + SFUMA, LAMA.punta - SFUMA);
  const verso = Math.hypot(ql - lato, qa - avanti);
  const ul = verso > 1e-9 ? (ql - lato) / verso : 0, ua = verso > 1e-9 ? (qa - avanti) / verso : -1;
  const appoggio = pa;
  const h = faccia(appoggio) * cuneo;
  const m = Math.min(Math.tan(massimo), Math.max(h / Math.max(corda, 1e-4), (h + Math.max(0, -tp * ua) * sotto) / (2 * r)));
  let H = m * r + (Hc - m * r) * k;
  // di fianco il disco prende anche la pendenza del bordo su cui sale (il piatto pende verso la punta)
  const Gb = m * ua - tp * cuneo * ul * ul;
  const Gl = m * ul * (1 - k), Ga = Gb + (Gca - Gb) * k;
  // il bordo più basso non affonda nel piano
  H = Math.max(H, Math.hypot(Gl, Ga) * r);
  // e la faccia del piatto, dove sta sotto il disco, non lo supera. Faccia e disco sono due piani:
  // la differenza è massima in un vertice della zona comune (angoli del piatto dentro il disco,
  // incroci fra i bordi del piatto e l'orlo, il punto dell'orlo più avanti lungo la pendenza)
  const fl = -Gl, fa = -cuneo * tp - Ga;
  const f0 = cuneo * (alto + tp * LAMA.punta) - H + Gl * lato + Ga * avanti;
  let manca = 0;
  const prova = (l, a) => {
    if (l < -LAMA.mezza - 1e-9 || l > LAMA.mezza + 1e-9 || a < -LAMA.coda - 1e-9 || a > LAMA.punta + 1e-9) return;
    if (Math.hypot(l - lato, a - avanti) > r + 1e-9) return;
    manca = Math.max(manca, f0 + fl * l + fa * a);
  };
  for (const l of [-LAMA.mezza, LAMA.mezza]) {
    for (const a of [-LAMA.coda, LAMA.punta]) prova(l, a);
    const q = r * r - (l - lato) * (l - lato);
    if (q >= 0) {
      prova(l, avanti + Math.sqrt(q));
      prova(l, avanti - Math.sqrt(q));
    }
  }
  for (const a of [-LAMA.coda, LAMA.punta]) {
    const q = r * r - (a - avanti) * (a - avanti);
    if (q >= 0) {
      prova(lato + Math.sqrt(q), a);
      prova(lato - Math.sqrt(q), a);
    }
  }
  const nf = Math.hypot(fl, fa);
  if (nf > 1e-12) prova(lato + (r * fl) / nf, avanti + (r * fa) / nf);
  H += manca;
  esito.su = H;
  // dal riferimento del piatto al mondo: «lato» è (c, s), «avanti» è (s, −c)
  esito.gx = Gl * c + Ga * s;
  esito.gz = Gl * s - Ga * c;
  esito.sopra = k;
  return esito;
}
/** Entro quanto dal bordo del piatto la pizza passa dal bilico al coricata. */
const SFUMA = 0.03;

// ---------------------------------------------------------------- voto finale

export const PESI = { stesa: 0.25, sugo: 0.25, condimento: 0.2, cottura: 0.3 };

export function votoFinale(v) {
  // una pizza bianca non ha il voto del pomodoro (`sugo` nullo): gli altri tre si dividono tutto
  const conSugo = v.sugo != null;
  const somma = v.stesa * PESI.stesa + (conSugo ? v.sugo * PESI.sugo : 0) + v.condimento * PESI.condimento + v.cottura * PESI.cottura;
  return Math.round(somma / (conSugo ? 1 : 1 - PESI.sugo));
}

/** Le quattro fasce del giudizio. Le parole stanno in testi.js. */
export function fascia(totale) {
  if (totale >= 85) return 3;
  if (totale >= 70) return 2;
  if (totale >= 50) return 1;
  return 0;
}
