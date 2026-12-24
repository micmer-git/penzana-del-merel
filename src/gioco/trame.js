// Mani in pasta — le tele disegnate a macchina: quello che una fotografia non può
// dare perché cambia mentre si gioca (l'impasto che cuoce) o perché è una maschera
// (la farina, la fuliggine, le ombre di contatto, la brace). Le superfici della
// stanza invece sono fotografie vere: stanno in materiali.js.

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
  // oltre le 256 celle la tabella finirebbe: si ripiega (lì il rumore non si ripete più ai bordi, ma c'è)
  const nodo = (i, j, p) => perm[perm[(((i % p) + p) % p) & 255] + ((((j % p) + p) % p) & 255)] / 255;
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

/**
 * L'impasto crudo: crema, con le ombre dove è più spesso, qualche bolla e un velo di
 * farina. Torna il colore e i «dati» che la pizza legge nel suo materiale:
 * rosso = rilievo grosso, verde = ruvido, blu = rilievo fine (la grana).
 */
export function teleImpasto(n = 512) {
  const r = creaRumore(83);
  const dati = tela(n);
  const imgD = dati.getContext('2d').createImageData(n, n);
  let k = 0;
  const colore = dipingi(n, (u, v, px) => {
    const m = r.strati(u, v, 5, 4);
    const grana = r.strati(u + 0.21, v + 0.63, 70, 3);
    const farina = scalino(0.52, 0.78, r.strati(u + 0.7, v + 0.2, 9, 3)) * (0.35 + 0.65 * scalino(0.45, 0.75, grana));
    const bolla = scalino(0.76, 0.84, r(u * 22 + 5.5, v * 22 + 1.5, 22));
    const l = 0.9 + m * 0.13 - bolla * 0.035;
    px[0] = mescola(216 * l, 240, farina * 0.7);
    px[1] = mescola(194 * l, 234, farina * 0.7);
    px[2] = mescola(152 * l, 220, farina * 0.7);
    imgD.data[k] = 122 + (m - 0.5) * 30 + bolla * 12; // rosso: le gobbe, pochi decimi di millimetro
    imgD.data[k + 1] = mescola(196, 245, farina); // verde: opaco, e la farina di più
    imgD.data[k + 2] = 128 + (grana - 0.5) * 190 + farina * 30; // blu: la grana
    imgD.data[k + 3] = 255;
    k += 4;
  });
  dati.getContext('2d').putImageData(imgD, 0, 0);
  return { colore, dati };
}

/**
 * I timbri del pomodoro: macchie dal bordo irregolare, da stampare sulla pizza a ogni
 * mestolata. Ognuno ha il colore e i dati (più alto dell'impasto, e lucido).
 */
export function timbriSugo(n = 128, quanti = 5) {
  const r = creaRumore(131);
  const timbri = [];
  for (let t = 0; t < quanti; t++) {
    const ox = t * 3.37, oy = t * 1.91;
    const maschera = (u, v) => {
      const x = u - 0.5, y = v - 0.5;
      const d = Math.hypot(x, y) * 2;
      const a = Math.atan2(y, x);
      // il bordo non è un cerchio: si allarga e rientra
      const orlo = 0.8 + 0.16 * (r.strati(0.5 + Math.cos(a) * 0.25 + ox, 0.5 + Math.sin(a) * 0.25 + oy, 4, 2) - 0.5) * 2;
      return 1 - scalino(orlo * 0.55, orlo, d);
    };
    const dati = tela(n);
    const imgD = dati.getContext('2d').createImageData(n, n);
    let k = 0;
    const colore = dipingi(n, (u, v, px) => {
      const m = maschera(u, v);
      const polpa = r.strati(u + ox, v + oy, 5, 3);
      const fine = r.strati(u + oy, v + ox, 22, 2);
      const seme = scalino(0.86, 0.9, r(u * 30 + ox * 7, v * 30 + oy * 7, 30)) * scalino(0.5, 0.62, fine);
      const chiaro = scalino(0.38, 0.8, polpa);
      px[0] = mescola(mescola(150, 198, chiaro), 222, seme * 0.6);
      px[1] = mescola(mescola(20, 44, chiaro), 150, seme * 0.6);
      px[2] = mescola(mescola(10, 20, chiaro), 70, seme * 0.6);
      px[3] = 255 * m * 0.8;
      imgD.data[k] = 150 + (polpa - 0.5) * 34 + seme * 12; // un millimetro e mezzo sopra l'impasto
      imgD.data[k + 1] = 70 + fine * 30; // bagnato: lucido
      imgD.data[k + 2] = 128 + (fine - 0.5) * 120;
      imgD.data[k + 3] = 255 * Math.min(1, m * 1.25);
      k += 4;
    });
    dati.getContext('2d').putImageData(imgD, 0, 0);
    timbri.push({ colore, dati });
  }
  return timbri;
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

/** La passata di pomodoro: rossa, con la polpa più chiara e qualche seme. Torna colore e rilievo. */
export function teleSugo(n = 256) {
  const r = creaRumore(71);
  const rilievo = tela(n);
  const imgR = rilievo.getContext('2d').createImageData(n, n);
  let k = 0;
  const colore = dipingi(n, (u, v, px) => {
    const polpa = r.strati(u, v, 6, 4);
    const fine = r.strati(u + 0.37, v + 0.11, 28, 3);
    const seme = scalino(0.86, 0.9, r(u * 38 + 3.1, v * 38 + 7.7, 38)) * scalino(0.56, 0.66, fine);
    const chiaro = scalino(0.4, 0.8, polpa);
    let R = mescola(118, 172, chiaro), G = mescola(12, 30, chiaro), B = mescola(6, 14, chiaro);
    R = mescola(R, 204, seme * 0.6); G = mescola(G, 132, seme * 0.6); B = mescola(B, 60, seme * 0.6);
    px[0] = R; px[1] = G; px[2] = B;
    const alt = 120 + (polpa - 0.5) * 150 + (fine - 0.5) * 70 + seme * 40;
    imgR.data[k] = imgR.data[k + 1] = imgR.data[k + 2] = Math.max(0, Math.min(255, alt));
    imgR.data[k + 3] = 255;
    k += 4;
  });
  rilievo.getContext('2d').putImageData(imgR, 0, 0);
  return { colore, rilievo };
}

/** La brace: vene accese su un fondo spento. È una mappa di luce, non di colore. */
export function telaBrace(n = 256, seme = 3) {
  const r = creaRumore(40 + seme);
  return dipingi(n, (u, v, px) => {
    const grossa = r.strati(u, v, 5, 4);
    const fine = r.strati(u + 0.31, v + 0.17, 14, 3);
    // le vene stanno dove il rumore passa per il mezzo
    const vena = 1 - Math.min(1, Math.abs(fine - 0.5) * 9);
    const caldo = scalino(0.38, 0.72, grossa) * (0.25 + 0.75 * vena * vena) + scalino(0.62, 0.8, grossa) * 0.35;
    const k = Math.min(1, caldo);
    px[0] = 255 * Math.min(1, k * 1.25);
    px[1] = 255 * k * k * 0.62;
    px[2] = 255 * k * k * k * 0.22;
  });
}

/** Spolvero di farina sul banco attorno all'impasto: un velo di polvere, più fitto al centro. */
export function telaFarina(n = 512) {
  const r = creaRumore(101);
  return dipingi(n, (u, v, px) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const nuvola = r.strati(u, v, 6, 4);
    const polvere = r.strati(u + 0.4, v + 0.1, 40, 4);
    // le ditate: dove la mano ha passato, la farina è andata via a strisce
    const striscia = scalino(0.5, 0.8, r.strati(u * 0.5 + v * 0.8, v * 0.25, 18, 3));
    const velo = Math.max(0, 1 - scalino(0.12, 1, d + (nuvola - 0.5) * 0.3));
    px[0] = 248; px[1] = 244; px[2] = 235;
    px[3] = 255 * Math.min(1, velo * (0.3 + 0.75 * polvere) * (1 - 0.4 * striscia));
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
