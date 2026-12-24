// Mani in pasta — le superfici. Ogni materiale ha una trama disegnata qui, a
// macchina, e può essere sostituito da una fotografia vera: basta mettere il file
// in public/mani-in-pasta/trame/ e scriverlo in public/mani-in-pasta/trame/elenco.json
// (vedi `caricaFoto` in fondo). Così il gioco parte anche senza nessuna foto.

import * as THREE from 'three';

// ---------------------------------------------------------------- rumore

/** Rumore a valori, liscio e ripetibile ai bordi (periodo in celle). */
export function creaRumore(seme = 1) {
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  let s = seme >>> 0 || 1;
  const caso = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(caso() * (i + 1));
    const t = base[i]; base[i] = base[j]; base[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];
  const nodo = (i, j, p) => perm[perm[((i % p) + p) % p] + (((j % p) + p) % p)] / 255;
  const r = (x, y, p = 256) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = nodo(xi, yi, p), b = nodo(xi + 1, yi, p);
    const c = nodo(xi, yi + 1, p), d = nodo(xi + 1, yi + 1, p);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  r.caso = caso;
  /** Somma di ottave: x, y in 0..1, `celle` è la frequenza di partenza. */
  r.strati = (x, y, celle = 4, ottave = 4) => {
    let somma = 0, amp = 0.5, tot = 0, c = celle;
    for (let o = 0; o < ottave; o++) {
      somma += r(x * c, y * c, c) * amp;
      tot += amp;
      amp *= 0.5;
      c *= 2;
    }
    return somma / tot;
  };
  return r;
}

function tela(n) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return c;
}

/** Riempie una tela pixel per pixel: `fn(u, v, px)` scrive r, g, b (e a) in px. */
function dipingi(n, fn) {
  const c = tela(n);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(n, n);
  const d = img.data;
  const px = [0, 0, 0, 255];
  for (let y = 0, k = 0; y < n; y++) {
    for (let x = 0; x < n; x++, k += 4) {
      px[3] = 255;
      fn((x + 0.5) / n, (y + 0.5) / n, px);
      d[k] = px[0]; d[k + 1] = px[1]; d[k + 2] = px[2]; d[k + 3] = px[3];
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const mescola = (a, b, t) => a + (b - a) * t;
const scalino = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- le tele

/** Muro di mattoni: `righe` corsi per piastrella, due mattoni per corso. Torna colore e rilievo. */
export function teleMattoni(n = 512, { righe = 7, scuro = 0 } = {}) {
  const r = creaRumore(11);
  const rilievo = tela(n);
  const imgR = rilievo.getContext('2d').createImageData(n, n);
  let k = 0;
  const colore = dipingi(n, (u, v, px) => {
    const riga = Math.floor(v * righe);
    const sfalsa = riga % 2 ? 0.25 : 0;
    const uu = (u + sfalsa) % 1;
    const col = Math.floor(uu * 2);
    const fu = uu * 2 - col, fv = v * righe - riga;
    const malta = 0.035;
    const bordoU = Math.min(fu, 1 - fu) / (malta * 0.56), bordoV = Math.min(fv, 1 - fv) / (malta * 2);
    const dentro = Math.min(1, Math.min(bordoU, bordoV));
    const grana = r.strati(u, v, 16, 4);
    const fine = r(u * 96, v * 96, 96);
    const tinta = r((col + sfalsa * 4 + 3) * 7.3, riga * 5.1 + 1.7, 64); // ogni mattone la sua
    let R, G, B, alt;
    if (dentro < 1) {
      const m = 150 + grana * 50;
      R = m; G = m * 0.94; B = m * 0.84;
      alt = 70 + grana * 40;
      const t = scalino(0.55, 1, dentro);
      const mr = 142 + tinta * 44, mg = 76 + tinta * 28, mb = 56 + tinta * 20;
      R = mescola(R, mr, t); G = mescola(G, mg, t); B = mescola(B, mb, t);
      alt = mescola(alt, 200, t);
    } else {
      const cotto = 0.82 + grana * 0.36 - (fine > 0.8 ? 0.12 : 0);
      R = (128 + tinta * 56) * cotto; G = (66 + tinta * 34) * cotto; B = (48 + tinta * 22) * cotto;
      alt = 200 + grana * 40 - (fine > 0.8 ? 40 : 0);
    }
    const fumo = 1 - scuro * (0.55 + grana * 0.3);
    px[0] = R * fumo; px[1] = G * fumo * (1 - scuro * 0.15); px[2] = B * fumo * (1 - scuro * 0.25);
    imgR.data[k] = imgR.data[k + 1] = imgR.data[k + 2] = alt;
    imgR.data[k + 3] = 255;
    k += 4;
  });
  rilievo.getContext('2d').putImageData(imgR, 0, 0);
  return { colore, rilievo };
}

/** Intonaco caldo, a calce, con le ombre della spatola. */
export function telaIntonaco(n = 256) {
  const r = creaRumore(23);
  return dipingi(n, (u, v, px) => {
    const m = r.strati(u, v, 3, 5);
    const g = r(u * 80, v * 80, 80);
    const l = 0.9 + m * 0.16 + (g - 0.5) * 0.04;
    px[0] = 236 * l; px[1] = 224 * l; px[2] = 202 * l;
  });
}

/** Marmo del banco: bardiglio grigio con le vene chiare, perché impasto e farina si stacchino. */
export function telaMarmo(n = 512) {
  const r = creaRumore(37);
  return dipingi(n, (u, v, px) => {
    const piega = r.strati(u, v, 3, 4);
    const vena = Math.abs(Math.sin((u * 2 + v * 1.2 + piega * 2.4) * Math.PI * 2));
    const linea = 1 - scalino(0, 0.09, vena);
    const vena2 = Math.abs(Math.sin((u * 5 - v * 3 + r.strati(v, u, 4, 3) * 3) * Math.PI * 2));
    const linea2 = (1 - scalino(0, 0.05, vena2)) * 0.4;
    const nuvola = r.strati(u + 0.3, v + 0.7, 5, 4);
    const l = 0.82 + nuvola * 0.26 + linea * 0.42 + linea2 * 0.2;
    px[0] = 112 * l; px[1] = 114 * l; px[2] = 118 * l;
  });
}

/** Legno: venature lunghe in u. */
export function telaLegno(n = 256, chiaro = 0) {
  const r = creaRumore(51);
  return dipingi(n, (u, v, px) => {
    const onda = r.strati(u * 0.25, v, 6, 3);
    const vena = Math.sin((v * 14 + onda * 6) * Math.PI * 2) * 0.5 + 0.5;
    const fibra = r(u * 6, v * 120, 120);
    const l = 0.72 + vena * 0.2 + (fibra - 0.5) * 0.16;
    px[0] = mescola(128, 196, chiaro) * l; px[1] = mescola(86, 152, chiaro) * l; px[2] = mescola(50, 98, chiaro) * l;
  });
}

/** Il piano del forno: mattonelle refrattarie con cenere e bruciature. */
export function telaCotto(n = 256) {
  const r = creaRumore(67);
  return dipingi(n, (u, v, px) => {
    const fu = (u * 3) % 1, fv = (v * 3) % 1;
    const fuga = Math.min(Math.min(fu, 1 - fu), Math.min(fv, 1 - fv)) < 0.02 ? 0.55 : 1;
    const cenere = r.strati(u, v, 5, 4);
    const brucia = scalino(0.55, 0.8, r.strati(u + 0.5, v + 0.2, 3, 3));
    const l = (0.75 + cenere * 0.4) * fuga * (1 - brucia * 0.45);
    px[0] = 176 * l; px[1] = 150 * l; px[2] = 122 * l;
  });
}

/** Impasto crudo: crema, con la farina sopra. */
export function telaImpasto(n = 512) {
  const r = creaRumore(83);
  return dipingi(n, (u, v, px) => {
    const m = r.strati(u, v, 6, 4);
    const farina = scalino(0.74, 0.9, r(u * 90, v * 90, 90));
    const bolla = scalino(0.72, 0.8, r(u * 26, v * 26, 26)) * 0.06;
    const l = 0.93 + m * 0.1 - bolla;
    px[0] = mescola(240 * l, 252, farina * 0.6);
    px[1] = mescola(225 * l, 250, farina * 0.6);
    px[2] = mescola(190 * l, 244, farina * 0.6);
  });
}

/** Fetta di salame: rosso con gli occhi di grasso. */
export function telaSalame(n = 128) {
  const r = creaRumore(97);
  return dipingi(n, (u, v, px) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const grasso = scalino(0.66, 0.74, r(u * 9, v * 9, 9));
    const m = r.strati(u, v, 8, 3);
    const bordo = scalino(0.86, 0.98, d);
    px[0] = mescola(mescola(168, 236, grasso), 120, bordo) * (0.85 + m * 0.3);
    px[1] = mescola(mescola(44, 214, grasso), 30, bordo) * (0.85 + m * 0.3);
    px[2] = mescola(40, 196, grasso) * (1 - bordo * 0.5) * (0.85 + m * 0.3);
    px[3] = d > 1 ? 0 : 255;
  });
}

/** Una macchia tonda e morbida, per le ombre finte sotto mani e ciotole. */
export function telaOmbra(n = 128) {
  return dipingi(n, (u, v, px) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    px[0] = px[1] = px[2] = 0;
    px[3] = 255 * (1 - scalino(0.1, 1, d)) ** 1.6;
  });
}

/** Un alone bianco che sfuma: la brace, i bagliori. */
export function telaAlone(n = 64) {
  return dipingi(n, (u, v, px) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    px[0] = px[1] = px[2] = 255;
    px[3] = 255 * (1 - scalino(0, 1, d)) ** 2;
  });
}

/** Spolvero di farina sul banco attorno all'impasto: una nuvola, non una macchia netta. */
export function telaFarina(n = 512) {
  const r = creaRumore(101);
  return dipingi(n, (u, v, px) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const m = r.strati(u, v, 5, 4);
    const fine = r.strati(u + 0.4, v + 0.1, 40, 3);
    const grani = scalino(0.42, 0.7, fine);
    px[0] = 250; px[1] = 247; px[2] = 240;
    px[3] = 255 * Math.max(0, 1 - scalino(0.2, 1, d + (m - 0.5) * 0.55)) * (0.25 + 0.6 * grani);
  });
}

/** Fuliggine sopra la bocca del forno: nera in basso al centro, sfuma in alto. */
export function telaFuliggine(n = 256) {
  const r = creaRumore(113);
  return dipingi(n, (u, v, px) => {
    const m = r.strati(u, v, 4, 4);
    const lato = 1 - scalino(0.12, 0.5, Math.abs(u - 0.5) + (m - 0.5) * 0.15);
    const alto = scalino(0.0, 1, v + (m - 0.5) * 0.3); // v = 1 è in basso
    px[0] = 18; px[1] = 14; px[2] = 12;
    px[3] = 255 * lato * alto * alto * 0.85;
  });
}

// ---------------------------------------------------------------- dalla tela a three

/** Una tela che colora: va detta sRGB, e si ripete se serve. */
export function trama(telaColore, ripeti = null) {
  const t = new THREE.CanvasTexture(telaColore);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (ripeti) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(ripeti[0], ripeti[1]);
  }
  return t;
}

/** Una tela che dà il rilievo: resta lineare. */
export function tramaRilievo(telaGrigia, ripeti = null) {
  const t = new THREE.CanvasTexture(telaGrigia);
  if (ripeti) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(ripeti[0], ripeti[1]);
  }
  return t;
}

/**
 * Le fotografie vere, quando ci sono. `elenco.json` è { "mattoni": "mattoni.jpg", ... }:
 * per ogni voce presente la foto prende il posto della trama disegnata, con la
 * stessa ripetizione. Se il file manca o non si carica, resta la trama disegnata.
 */
export async function caricaFoto(base, materiali) {
  let elenco = null;
  try {
    const risposta = await fetch(`${base}elenco.json`, { cache: 'no-cache' });
    if (risposta.ok) elenco = await risposta.json();
  } catch { /* nessuna foto: va bene così */ }
  if (!elenco) return [];
  const caricatore = new THREE.TextureLoader();
  const messe = [];
  await Promise.all(
    Object.entries(elenco).map(async ([nome, file]) => {
      const mat = materiali[nome];
      if (!mat || typeof file !== 'string') return;
      try {
        const foto = await caricatore.loadAsync(base + file);
        foto.colorSpace = THREE.SRGBColorSpace;
        foto.anisotropy = 4;
        if (mat.map) {
          foto.wrapS = mat.map.wrapS;
          foto.wrapT = mat.map.wrapT;
          foto.repeat.copy(mat.map.repeat);
        }
        mat.map = foto;
        mat.needsUpdate = true;
        messe.push(nome);
      } catch { /* quella foto non c'è: resta la trama disegnata */ }
    }),
  );
  return messe;
}
