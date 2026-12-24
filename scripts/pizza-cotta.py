#!/usr/bin/env python3
"""
pizza-cotta.py — i materiali fotografici della pizza cotta di «Mani in pasta».

Fonte: ambientCG «Pizza002», scansione fotogrammetrica di una pizza vera,
licenza CC0 — https://ambientcg.com/a/Pizza002
(archivio: https://ambientcg.com/get?file=Pizza002_2K-JPG.zip)

Uso:
    python -I scripts/pizza-cotta.py <cartella Pizza002_2K-JPG> <cartella di uscita> [--prove <cartella>]

Che cosa fa, nell'ordine:

 A. Normalizzazione polare. Dal canale Opacity ricava il contorno vero della
    pizza R(θ), lo liscia, e ricampiona TUTTE le mappe in modo che la pizza
    sia centrata in (0.5, 0.5) e perfettamente circolare, con il bordo a
    raggio 0.47 del lato. Il rilievo della scansione è storto (la pizza è
    imbarcata e inclinata): si toglie il «tavolo» — l'estensione armonica
    della quota del bordo — sia dal rilievo sia dalle pendenze della normale.

 B. Base cotta (1024²). Il cornicione resta quello della scansione. Le foglie
    appoggiate sul cornicione si tolgono copiando lo stesso cornicione da
    qualche grado più in là (la pizza normalizzata è un cerchio: ruotare è
    lecito). L'interno — mozzarella e foglie comprese — viene sostituito da
    una superficie di salsa cotta sintetizzata per toppe (image quilting con
    taglio a costo minimo) prese dall'anello di salsa e formaggio bruniti
    della scansione stessa. Ogni toppa porta con sé colore, pendenze,
    rilievo, ruvidità e occlusione: le mappe restano coerenti fra loro.

 C. Mozzarelle. Otto fiocchi di mozzarella fusa ritagliati dalla scansione
    con una maschera morbida che segue il contorno vero, impaginati in un
    atlante 4×2 di celle da 256 px, tutti alla stessa scala.

 D. pizza.json con le misure che servono a chi li monta.

 E. Con --prove: le immagini di controllo (base, mappe, atlante, una
    margherita composta, la tegola con lo zoom 3×).

Convenzioni: normale OpenGL (verde = su), come la NormalGL di partenza;
cotta-arm = R occlusione, G ruvidità, B zero; nei rilievi 0 è il piano del
tavolo e 255 il punto più alto del cornicione.

Dipendenze: numpy, Pillow, scipy, opencv (cv2). Nient'altro.
"""
import argparse
import json
import os
import sys
import time

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import breadth_first_order, maximum_flow

LATO = 1024          # lato delle mappe della base
RAGGIO = 0.47        # raggio del bordo della pizza, in frazione del lato
N2 = 2048            # lato dello spazio normalizzato «grande» (ritagli delle mozzarelle)
NT = 2048            # campioni angolari del contorno
RHO_BUCO = 0.77      # fin qui l'interno si rifà comunque
RHO_LIMITE = 0.87    # oltre, quel che è sporco si ripara per rotazione
CORNICIONE = 0.80    # da qui in fuori la scansione è intatta (dove non c'erano foglie)
RHO_BORDO = 0.985    # oltre, il colore è l'estensione radiale (la scansione lì sfuma nel beige)
DIAMETRO_MM = 330.0
RILIEVO_MM = 20.0    # convenzione chiesta: 255 = cornicione più alto ≈ 20 mm
TOPPA = 32           # lato della toppa (px a 1024)
ORLO = 12            # sovrapposizione fra toppe
SEME = 20260
CELLA = 256
COLONNE, RIGHE = 4, 2

# Semi delle otto mozzarelle, in frazioni del lato dello spazio normalizzato.
# Scelti a occhio fra i fiocchi bianchi più isolati; il contorno lo trova il codice.
SEMI = [
    (0.4605, 0.8223),   # in basso, il più grande
    (0.7441, 0.3657),   # in alto a destra
    (0.8120, 0.5947),   # a destra, sulla salsa
    (0.6421, 0.4995),   # centro destra
    (0.2373, 0.4585),   # a sinistra
    (0.6709, 0.7754),   # in basso a destra
    (0.5225, 0.6597),   # centro, frastagliato
    (0.4883, 0.3975),   # centro alto
]


def log(*a):
    print(*a, flush=True)


# ───────────────────────────── utilità ─────────────────────────────

def apri(cartella, nome, modo):
    p = os.path.join(cartella, f"Pizza002_2K-JPG_{nome}.jpg")
    return np.asarray(Image.open(p).convert(modo)).astype(np.float32)


def polari(n):
    """ρ (1 = bordo della pizza) e θ (y verso il basso) per una griglia n×n normalizzata."""
    v, u = np.mgrid[0:n, 0:n].astype(np.float32)
    px = (u + 0.5) / n - 0.5
    py = (v + 0.5) / n - 0.5
    return np.hypot(px, py) / RAGGIO, np.arctan2(py, px)


def srgb_lin(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def lin_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055).astype(np.float32)


def scalino(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def disco(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def dilata(m, r):
    return cv2.dilate(m.astype(np.uint8), disco(r)) > 0


def erodi(m, r):
    return cv2.erode(m.astype(np.uint8), disco(r)) > 0


def sfoca(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def lab(rgb01):
    return cv2.cvtColor(np.clip(rgb01, 0, 1).astype(np.float32), cv2.COLOR_RGB2LAB)


def riempi_liscio(val, buco, giri=80):
    """Riempie `buco` con la membrana (Laplace) che continua i valori attorno. Piramide + Jacobi."""
    v0 = val.astype(np.float32)
    piatto = v0.ndim == 2
    if piatto:
        v0 = v0[..., None]
    livelli = [(v0, buco.astype(bool))]
    while min(livelli[-1][0].shape[:2]) > 64:
        v, b = livelli[-1]
        w = (~b).astype(np.float32)
        h2, w2 = v.shape[0] // 2, v.shape[1] // 2
        ws = cv2.resize(w, (w2, h2), interpolation=cv2.INTER_AREA)
        vs = cv2.resize(v * w[..., None], (w2, h2), interpolation=cv2.INTER_AREA)
        if vs.ndim == 2:
            vs = vs[..., None]
        vs = vs / np.maximum(ws, 1e-6)[..., None]
        livelli.append((vs, ws < 0.5))
    x = None
    for li in range(len(livelli) - 1, -1, -1):
        v, b = livelli[li]
        if x is None:
            x = v.copy()
            if (~b).any():
                x[b] = v[~b].mean(0)
            n = 3000
        else:
            su = cv2.resize(x, (v.shape[1], v.shape[0]), interpolation=cv2.INTER_LINEAR)
            if su.ndim == 2:
                su = su[..., None]
            x = v.copy()
            x[b] = su[b]
            n = giri
        if not b.any():
            continue
        for _ in range(n):
            p = np.pad(x, ((1, 1), (1, 1), (0, 0)), mode="edge")
            m = 0.25 * (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:])
            x[b] = m[b]
    return x[..., 0] if piatto else x


# ───────────────────── A. contorno e normalizzazione ─────────────────────

def contorno(op):
    """Centro e raggio R(θ) del contorno vero, dal canale Opacity."""
    h, w = op.shape
    ys, xs = np.nonzero(op > 127)
    cx, cy = float(xs.mean()), float(ys.mean())
    th = np.arange(NT) * 2 * np.pi / NT
    rr = np.arange(0.25 * w, 0.72 * w, 0.5)
    mx = (cx + np.outer(np.cos(th), rr)).astype(np.float32)
    my = (cy + np.outer(np.sin(th), rr)).astype(np.float32)
    o = cv2.remap(op, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    dentro = o >= 127.5
    ultimo = dentro.shape[1] - 1 - np.argmax(dentro[:, ::-1], axis=1)
    r = ndi.gaussian_filter1d(rr[ultimo], NT * 1.5 / 360, mode="wrap")
    return cx, cy, th, r


def tavolo(dis, cx, cy, th, r, ordine=3):
    """La scansione non ha un piano d'appoggio: fuori dal contorno il rilievo è la quota
    del bordo trascinata in fuori. Quella quota b(θ), in serie di Fourier bassa, estesa
    armonicamente dentro il cerchio (ρ^k), è il «tavolo» da sottrarre."""
    rho = np.linspace(1.04, 1.10, 7)
    mx = (cx + np.cos(th)[:, None] * r[:, None] * rho[None, :]).astype(np.float32)
    my = (cy + np.sin(th)[:, None] * r[:, None] * rho[None, :]).astype(np.float32)
    b = cv2.remap(dis, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).mean(1)
    a = [np.ones(NT)]
    for k in range(1, ordine + 1):
        a += [np.cos(k * th), np.sin(k * th)]
    coef = np.linalg.lstsq(np.stack(a, 1), b, rcond=None)[0]

    def valuta(rho_n, th_n):
        t = np.full(rho_n.shape, coef[0], np.float32)
        rc = np.minimum(rho_n, 1.0)
        for k in range(1, ordine + 1):
            t += rc ** k * (coef[2 * k - 1] * np.cos(k * th_n) + coef[2 * k] * np.sin(k * th_n))
        return t
    return valuta


def pendenza_per_unita(dis, nor, op):
    """Quanto vale, in pendenza, un'unità di Displacement per pixel: regressione fra il
    gradiente del rilievo e le pendenze scritte nella normale (entrambi lisciati)."""
    n = nor / 127.5 - 1.0
    nz = np.maximum(n[..., 2], 0.05)
    sx = -n[..., 0] / nz
    sy = n[..., 1] / nz           # y immagine (verso il basso): la GL ha il verde in su
    s = 20
    d = sfoca(dis, s)
    gx = (np.roll(d, -1, 1) - np.roll(d, 1, 1)) / 2
    gy = (np.roll(d, -1, 0) - np.roll(d, 1, 0)) / 2
    dentro = cv2.erode((op > 127).astype(np.uint8), np.ones((61, 61), np.uint8)) > 0
    a = np.concatenate([gx[dentro], gy[dentro]])
    b = np.concatenate([sfoca(sx, s)[dentro], sfoca(sy, s)[dentro]])
    return float((a * b).sum() / (a * a).sum()), float(np.corrcoef(a, b)[0, 1])


def normalizza(src):
    """Tutte le mappe nello spazio normalizzato N2×N2: pizza circolare, bordo a RAGGIO."""
    col, nor, rou, dis, ao, op = (src[k] for k in ("col", "nor", "rou", "dis", "ao", "op"))
    cx, cy, th, r = contorno(op)
    rmedio = float(r.mean())
    k_src, corr = pendenza_per_unita(dis, nor, op)
    log(f"  centro {cx / op.shape[1]:.4f},{cy / op.shape[0]:.4f}  R medio {rmedio / op.shape[1]:.4f} "
        f"(min {r.min() / op.shape[1]:.4f}, max {r.max() / op.shape[1]:.4f})")
    log(f"  pendenza per unità di rilievo e pixel: {k_src:.4f} (corr. {corr:.3f})")
    rho, t = polari(N2)
    ti = (t % (2 * np.pi)) / (2 * np.pi) * NT
    rt = np.interp(ti.ravel(), np.arange(NT + 1), np.r_[r, r[0]]).reshape(N2, N2).astype(np.float32)
    mx = (cx + rho * rt * np.cos(t)).astype(np.float32)
    my = (cy + rho * rt * np.sin(t)).astype(np.float32)

    def camp(a):
        return cv2.remap(a, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    out = {}
    out["col"] = np.clip(camp(col), 0, 255) / 255.0
    out["rou"] = np.clip(camp(rou), 0, 255) / 255.0
    out["ao"] = np.clip(camp(ao), 0, 255) / 255.0
    # Normale: si ricampiona e si rinormalizza soltanto. Lo stiramento radiale R(θ)/R̄ è di
    # pochi centesimi, quindi né la rotazione né la riscalatura delle pendenze vengono
    # corrette: è un'approssimazione dichiarata.
    n = camp(nor) / 127.5 - 1.0
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)
    nz = np.maximum(n[..., 2], 0.05)
    gx = -n[..., 0] / nz          # dz/dx
    gy = n[..., 1] / nz           # dz/dy con y verso il basso
    tv = tavolo(dis, cx, cy, th, r)(rho, t)
    scala = RAGGIO * N2 / rmedio  # pixel normalizzati per pixel di scansione
    ty, tx = np.gradient(tv)
    out["gx"] = (gx - k_src * scala * tx).astype(np.float32)
    out["gy"] = (gy - k_src * scala * ty).astype(np.float32)
    out["h"] = (camp(dis) - tv).astype(np.float32)   # unità di Displacement sopra il tavolo
    info = {"k_src": k_src, "rmedio": rmedio, "lato_src": op.shape[1]}
    return out, info


def dimezza(m):
    """Da N2 a LATO con media d'area (il colore in luce lineare)."""
    f = {}
    for k, a in m.items():
        if k == "col":
            f[k] = lin_srgb(cv2.resize(srgb_lin(a), (LATO, LATO), interpolation=cv2.INTER_AREA))
        else:
            f[k] = cv2.resize(a, (LATO, LATO), interpolation=cv2.INTER_AREA)
    return f


# ───────────────────────── B. classi di colore ─────────────────────────

def classi(col, rho):
    """Classi di colore in Lab. L'angolo di tinta atan2(b, a) separa bene quel che è del
    cornicione (salsa e formaggio bruniti ≈ 50-60°, crosta ≈ 70°) da quel che non lo è
    (mozzarella e crema ≥ 90°, foglie ≥ 105°)."""
    l = lab(col)
    L, a, b = l[..., 0], l[..., 1], l[..., 2]
    tinta = np.degrees(np.arctan2(b, a))
    croma = np.hypot(a, b)
    estraneo = (tinta > np.where(rho < 0.88, 78, 92)) & (croma > 8) & (rho < 1.0)
    # foglia: verde franco, oppure quasi nera ma senza il rosso del bruciato
    verde = (((tinta > 95) & (croma > 10) & (L < 75)) | ((L < 34) & (a < 4) & (tinta > 75))) & (rho < 1.0)
    bruciato = (L < 26) & (a > 10)
    salsa = (a >= 24) & (L >= 27) & (L <= 62) & (rho < 0.97)
    crosta = (L > 64) & (a < 22) & ~estraneo
    return {"L": L, "a": a, "b": b, "estraneo": estraneo, "verde": verde, "bruciato": bruciato,
            "salsa": salsa, "crosta": crosta}


def togli_briciole(m, area):
    n, lb, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    tieni = np.zeros(n, bool)
    tieni[1:] = st[1:, cv2.CC_STAT_AREA] >= area
    return tieni[lb]


def buco_e_difetti(cl, rho):
    """Che cosa si rifà per sintesi (il buco) e che cosa si ripara per rotazione (le foglie
    rimaste sul cornicione)."""
    estraneo = togli_briciole(cl["estraneo"], 8)
    verde = togli_briciole(cl["verde"], 8)
    sporco = dilata(estraneo, 5)
    zona = ((rho < RHO_BUCO) | sporco) & (rho < RHO_LIMITE)
    n, lb = cv2.connectedComponents(zona.astype(np.uint8), connectivity=8)
    buco = lb == lb[LATO // 2, LATO // 2]
    # contorno liscio, senza isole di «noto» chiuse dentro
    buco = (sfoca(buco.astype(np.float32), 4) > 0.5) | buco
    n, lb = cv2.connectedComponents((~buco).astype(np.uint8), connectivity=4)
    buco = lb != lb[0, 0]
    difetti = dilata(verde & ~buco, 5) & ~buco & (rho < 1.02)
    return buco, difetti, estraneo, verde


def ripara_per_rotazione(pila, difetti, vietato):
    """Ogni difetto del cornicione viene coperto dallo stesso cornicione preso Δ gradi più in
    là, dove è pulito. Le pendenze (canali 3 e 4) ruotano insieme all'immagine."""
    n, lb = cv2.connectedComponents(dilata(difetti, 4).astype(np.uint8), connectivity=8)
    c = (LATO / 2 - 0.5, LATO / 2 - 0.5)
    fatti = []
    for i in range(1, n):
        m = lb == i
        zona = dilata(m, 3)
        anello = dilata(m, 8) & ~m & ~vietato
        ys, xs = np.nonzero(zona)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        zc = zona[y0:y1, x0:x1]
        meglio = None
        for passo in range(8, 71):
            for segno in (1, -1):
                d = segno * passo * 0.5
                am = cv2.getRotationMatrix2D(c, d, 1.0)
                v = cv2.warpAffine(vietato.astype(np.uint8) * 255, am, (LATO, LATO), flags=cv2.INTER_NEAREST,
                                   borderMode=cv2.BORDER_CONSTANT, borderValue=255)
                sporchi = int((v[y0:y1, x0:x1][zc] > 0).sum())
                r3 = cv2.warpAffine(pila[..., :3], am, (LATO, LATO), flags=cv2.INTER_LINEAR)
                e = float(((r3 - pila[..., :3])[anello] ** 2).mean()) if anello.any() else 0.0
                e += 2e-5 * abs(d) + 10.0 * sporchi / zc.sum()
                if meglio is None or e < meglio[0]:
                    meglio = (e, d, am, sporchi)
        _, d, am, sporchi = meglio
        rot = np.dstack([cv2.warpAffine(pila[..., k], am, (LATO, LATO), flags=cv2.INTER_CUBIC,
                                        borderMode=cv2.BORDER_REPLICATE) for k in range(pila.shape[2])])
        gx, gy = rot[..., 3].copy(), rot[..., 4].copy()
        rot[..., 3] = am[0, 0] * gx + am[0, 1] * gy
        rot[..., 4] = am[1, 0] * gx + am[1, 1] * gy
        f = scalino(sfoca(m.astype(np.float32), 2.0) * 1.5)[..., None]
        pila[:] = pila * (1 - f) + rot * f
        fatti.append((int(m.sum()), d, sporchi))
    return fatti


# ───────────────────────── B. sintesi per toppe ─────────────────────────

SIMMETRIE = [(tr, fh, fv) for tr in (0, 1) for fh in (0, 1) for fv in (0, 1)]


def applica(p, g):
    """La simmetria g su una toppa (H,W,C): trasposta, poi specchio orizzontale, poi verticale.
    Se C > 4 i canali 3 e 4 sono pendenze e si trasformano come un gradiente."""
    tr, fh, fv = g
    p = p.copy()
    pend = p.ndim == 3 and p.shape[2] > 4
    if tr:
        p = p.transpose(1, 0, 2) if p.ndim == 3 else p.T
        if pend:
            p[..., [3, 4]] = p[..., [4, 3]]
    if fh:
        p = p[:, ::-1]
        if pend:
            p[..., 3] *= -1
    if fv:
        p = p[::-1]
        if pend:
            p[..., 4] *= -1
    return np.ascontiguousarray(p)


def inversa(p, g):
    """g⁻¹ su colore o maschera (niente pendenze): specchio verticale, orizzontale, trasposta."""
    tr, fh, fv = g
    if fv:
        p = p[::-1]
    if fh:
        p = p[:, ::-1]
    if tr:
        p = p.transpose(1, 0, 2) if p.ndim == 3 else p.T
    return np.ascontiguousarray(p)


def taglio(dif, noto, fisso):
    """Taglio a costo minimo fra il vecchio (dove `noto`) e la toppa nuova. Rende la maschera
    booleana dei pixel che diventano nuovi."""
    p = dif.shape[0]
    nuovo_obbl = ~noto
    cornice = np.zeros_like(noto)
    cornice[0, :] = cornice[-1, :] = cornice[:, 0] = cornice[:, -1] = True
    vecchio_obbl = (cornice & noto) | (fisso & noto)
    if not vecchio_obbl.any():
        return np.ones_like(noto)
    if not nuovo_obbl.any():
        return np.zeros_like(noto)
    n = p * p
    s, t = n, n + 1
    idx = np.arange(n).reshape(p, p)
    d = np.where(noto, dif, 0).astype(np.float32)

    def pesi(da, db, ka, kb):
        # fra due pixel noti il costo è la somma degli scarti; se uno dei due è da riempire
        # conta doppio lo scarto dell'altro, così il taglio non si incolla al bordo del vuoto
        return np.where(ka & kb, da + db, np.where(ka, 2 * da, np.where(kb, 2 * db, 0.0)))
    a1, b1 = idx[:, :-1].ravel(), idx[:, 1:].ravel()
    a2, b2 = idx[:-1, :].ravel(), idx[1:, :].ravel()
    w = np.concatenate([pesi(d[:, :-1], d[:, 1:], noto[:, :-1], noto[:, 1:]).ravel(),
                        pesi(d[:-1, :], d[1:, :], noto[:-1, :], noto[1:, :]).ravel()])
    cap = (w * 2000).astype(np.int32) + 1
    vo, no = idx[vecchio_obbl], idx[nuovo_obbl]
    inf = np.int32(10 ** 8)
    righe = np.concatenate([a1, a2, b1, b2, np.full(len(vo), s), no])
    colon = np.concatenate([b1, b2, a1, a2, vo, np.full(len(no), t)])
    capi = np.concatenate([cap, cap, np.full(len(vo), inf), np.full(len(no), inf)]).astype(np.int32)
    g = csr_matrix((capi, (righe, colon)), shape=(n + 2, n + 2), dtype=np.int32)
    res = maximum_flow(g, s, t)
    resid = (g - res.flow).tocsr()
    resid.data[resid.data < 0] = 0
    resid.eliminate_zeros()
    ragg = breadth_first_order(resid, s, directed=True, return_predecessors=False)
    vecchio = np.zeros(n + 2, bool)
    vecchio[ragg] = True
    return ~vecchio[:n].reshape(p, p)


def cuci(pila, buco, morbido, duro, proteggi, salsosita, profondita, rng, p=TOPPA, orlo=ORLO,
         peso_salsa=0.0, peso_uso=0.004, ripassi=0):
    """Riempie `buco` con toppe prese dalla parte valida di `pila` (canali 0-2 = colore, usati
    per il confronto). Ordine a cipolla: prima le toppe con più vicinato già noto. Il confronto
    si fa a metà risoluzione contro TUTTE le toppe valide e le otto simmetrie, poi si rifinisce
    a piena risoluzione sulle migliori."""
    h, w, _ = pila.shape
    ph = p // 2
    orig = pila.copy()
    tela = pila.copy()
    pieno = ~buco

    def somma(m, k):
        return cv2.boxFilter(m.astype(np.float32), -1, (k, k), anchor=(0, 0), normalize=False,
                             borderType=cv2.BORDER_CONSTANT)

    val = (somma(duro, p) < 0.5) & (somma(morbido, p) >= 0.90 * p * p)
    val[h - p + 1:, :] = False
    val[:, w - p + 1:] = False
    qpos = somma(salsosita, p) / (p * p)
    colh = cv2.resize(orig[..., :3], (w // 2, h // 2), interpolation=cv2.INTER_AREA)
    hh, wh = colh.shape[:2]
    valh = np.zeros((hh, wh), bool)
    valh[:, :] = (val[0::2, 0::2] | val[1::2, 0::2] | val[0::2, 1::2] | val[1::2, 1::2])
    valh[hh - ph + 1:, :] = False
    valh[:, wh - ph + 1:] = False
    py, px = np.nonzero(valh)
    fin = np.lib.stride_tricks.sliding_window_view(colh, (ph, ph), axis=(0, 1))   # (y, x, 3, ph, ph)
    xm = np.ascontiguousarray(fin[py, px].transpose(0, 2, 3, 1)).reshape(len(py), -1)  # (n, ph*ph*3)
    xm2 = xm * xm
    qh = np.maximum.reduce([qpos[np.minimum(py * 2 + dy, h - 1), np.minimum(px * 2 + dx, w - 1)]
                            for dy in (0, 1) for dx in (0, 1)])
    log(f"  posizioni di sorgente valide: {int(val.sum())} (a metà risoluzione {len(py)})")
    uso = np.zeros((h, w), np.float32)

    ys, xs = np.nonzero(buco)
    passo = p - orlo
    gy = [int(np.clip(y, 0, h - p)) // 2 * 2 for y in range(ys.min() - orlo, ys.max() + 1, passo)]
    gx = [int(np.clip(x, 0, w - p)) // 2 * 2 for x in range(xs.min() - orlo, xs.max() + 1, passo)]
    griglia = np.array(sorted({(y, x) for y in gy for x in gx}))

    def posa(ty, tx, forza_centro=False):
        t = tela[ty:ty + p, tx:tx + p]
        k = pieno[ty:ty + p, tx:tx + p].copy()
        fisso = proteggi[ty:ty + p, tx:tx + p]
        kf = k.astype(np.float32)
        prof = float(profondita[ty + p // 2, tx + p // 2])
        cand = []
        if kf.sum() < 4:
            j = rng.integers(len(py), size=24)
            cand = [(0.0, SIMMETRIE[rng.integers(8)], int(py[i]) * 2, int(px[i]) * 2) for i in j]
        else:
            kh = cv2.resize(kf, (ph, ph), interpolation=cv2.INTER_AREA)
            th = cv2.resize(t[..., :3] * kf[..., None], (ph, ph), interpolation=cv2.INTER_AREA)
            th = th / np.maximum(kh, 1e-4)[..., None]
            k3 = np.empty((ph * ph * 3, 8), np.float32)
            kt = np.empty((ph * ph * 3, 8), np.float32)
            cost = np.empty(8, np.float32)
            for gi, g in enumerate(SIMMETRIE):
                tg, kg = inversa(th, g), inversa(kh, g)
                kk3 = np.repeat(kg[..., None], 3, 2)
                k3[:, gi] = kk3.ravel()
                kt[:, gi] = (kk3 * tg).ravel()
                cost[gi] = (kk3 * tg * tg).sum()
            r = (xm2 @ k3 - 2 * (xm @ kt) + cost[None, :]) / (3 * kh.sum())
            r += (peso_salsa * prof) * (1 - qh)[:, None]
            piatto = r.ravel()
            m = min(24, piatto.size - 1)
            for i in np.argpartition(piatto, m)[:m]:
                cand.append((float(piatto[i]), SIMMETRIE[i % 8], int(py[i // 8]) * 2, int(px[i // 8]) * 2))
        scelte = []
        for _, g, y2, x2 in cand:
            for dy in (0, 1):
                for dx in (0, 1):
                    sy, sx = y2 + dy, x2 + dx
                    if sy > h - p or sx > w - p or not val[sy, sx]:
                        continue
                    n3 = applica(orig[sy:sy + p, sx:sx + p, :3], g)
                    if k.any():
                        e = float((((n3 - t[..., :3]) ** 2).sum(-1) * kf).sum() / (3 * kf.sum()))
                    else:
                        e = 0.0
                    e += peso_uso * float(uso[sy:sy + p, sx:sx + p].mean())
                    e += peso_salsa * prof * (1 - float(qpos[sy, sx]))
                    scelte.append((e, g, sy, sx))
        if not scelte:
            return False
        scelte.sort(key=lambda c: c[0])
        e0 = scelte[0][0]
        vicine = [c for c in scelte if c[0] <= e0 * 1.10 + 1e-5][:5]
        _, g, sy, sx = vicine[rng.integers(len(vicine))]
        nuova = applica(orig[sy:sy + p, sx:sx + p], g)
        if kf.sum() >= 4:
            # la toppa prende, in bassa frequenza, la tinta dei vicini già posati: toglie lo
            # scalino di colore fra toppe senza toccare il dettaglio
            peso = sfoca(kf, 5.0)
            scarto = sfoca((t - nuova) * kf[..., None], 5.0) / np.maximum(peso, 1e-3)[..., None]
            scarto[..., :3] = np.clip(scarto[..., :3], -0.10, 0.10)
            nuova = nuova + scarto * (np.clip(peso * 2.0, 0, 1) * 0.85)[..., None]
        dif = np.sqrt(((nuova[..., :3] - t[..., :3]) ** 2).sum(-1))
        kk = k.copy()
        if forza_centro:
            yy, xx = np.mgrid[0:p, 0:p]
            kk &= ~(np.hypot(yy - p / 2 + 0.5, xx - p / 2 + 0.5) < p * 0.22)
            kk |= fisso & k
        nuovi = taglio(dif, kk, fisso)
        m = sfoca(nuovi.astype(np.float32), 0.8)
        m[~k] = 1.0
        m[fisso & k] = 0.0
        t[:] = t * (1 - m[..., None]) + nuova * m[..., None]
        pieno[ty:ty + p, tx:tx + p] = True
        uso[sy:sy + p, sx:sx + p] += inversa(m, g) > 0.5
        return True

    t0 = time.time()
    fatte = 0
    restanti = np.ones(len(griglia), bool)
    while True:
        vuoti = somma(~pieno, p)
        nv = vuoti[griglia[:, 0], griglia[:, 1]]
        cand = restanti & (nv > 0)
        if not cand.any():
            break
        i = int(np.argmax(np.where(cand, p * p - nv, -1)))
        posa(int(griglia[i, 0]), int(griglia[i, 1]))
        restanti[i] = False
        fatte += 1
        if fatte % 400 == 0:
            log(f"    {fatte} toppe, {time.time() - t0:.0f} s")
    log(f"  toppe posate: {fatte} in {time.time() - t0:.0f} s; pixel ancora vuoti: {int((~pieno).sum())}")
    # ripassi: toppe intere a cavallo delle cuciture, sfalsate di mezza maglia
    interno = erodi(buco, p // 2)
    for giro in range(ripassi):
        sf = passo // 2 if giro % 2 == 0 else passo // 4
        n = 0
        for (ty, tx) in rng.permutation(griglia):
            ty, tx = int(ty) + sf, int(tx) + sf
            if ty > h - p or tx > w - p or not interno[ty + p // 2, tx + p // 2]:
                continue
            n += posa(ty // 2 * 2, tx // 2 * 2, forza_centro=True)
        log(f"  ripasso {giro + 1}: {n} toppe, {time.time() - t0:.0f} s")
    return tela, uso


# ─────────────────────────── C. mozzarelle ───────────────────────────

def ritaglia_mozzarella(m2, seme, hmax, margine=20, sfuma_verde=8, meta=280):
    """Maschera morbida, colore esteso, rilievo sopra il fondo, AO e ruvidità di un fiocco."""
    cx, cy = int(round(seme[0] * N2)), int(round(seme[1] * N2))
    x0, y0 = cx - meta, cy - meta
    sl = (slice(y0, y0 + 2 * meta), slice(x0, x0 + 2 * meta))
    col = m2["col"][sl].copy()
    l = lab(col)
    L, a, b = l[..., 0], l[..., 1], l[..., 2]
    nucleo = (L > 80) & (b < 27) & (a > -6) & (a < 8)
    nucleo = cv2.morphologyEx(nucleo.astype(np.uint8), cv2.MORPH_OPEN, disco(3))
    n, lb, st, cen = cv2.connectedComponentsWithStats(nucleo, connectivity=8)
    if n < 2:
        raise RuntimeError("nessun nucleo bianco attorno al seme")
    d = np.hypot(cen[1:, 0] - meta, cen[1:, 1] - meta) - np.sqrt(st[1:, cv2.CC_STAT_AREA] / np.pi)
    i = 1 + int(np.argmin(d))
    m0 = (lb == i).astype(np.uint8)
    m0 = cv2.morphologyEx(m0, cv2.MORPH_CLOSE, disco(7))
    m0 = ndi.binary_fill_holes(m0 > 0)
    m0 = sfoca(m0.astype(np.float32), 2.5) > 0.5
    verde = ((a < -6.5) & (L < 70)) | ((a < 3) & (L < 50))
    verde = dilata(togli_briciole(verde, 10), 2)
    d_fuori = ndi.distance_transform_edt(~m0)
    d_verde = ndi.distance_transform_edt(~verde)
    alfa = scalino(1 - d_fuori / margine) * scalino((d_verde - 1) / sfuma_verde)
    n, lb = cv2.connectedComponents((alfa > 0.02).astype(np.uint8), connectivity=8)
    conta = np.bincount(lb[m0 & (alfa > 0.02)], minlength=n)
    conta[0] = 0
    alfa = np.where(lb == int(np.argmax(conta)), alfa, 0).astype(np.float32)
    alfa = sfoca(alfa, 1.0)
    alfa[alfa < 0.004] = 0
    # colore: sotto la sfumatura, vicino al verde e fuori dalla maschera si estende quello buono
    buono = (alfa > 0.03) & (d_verde > 4)
    _, ind = ndi.distance_transform_edt(~buono, return_indices=True)
    esteso = col[ind[0], ind[1]]
    esteso = np.where(buono[..., None], col, sfoca(esteso, 3.0))

    def estendi(x):
        e = x[ind[0], ind[1]]
        return np.where(buono, x, sfoca(e, 3.0))
    # rilievo sopra il fondo: il fondo è la membrana tesa sul contorno della maschera
    h = m2["h"][sl]
    zona = dilata(alfa > 0.01, 3)
    fondo = riempi_liscio(cv2.medianBlur(h, 5), zona, giri=120)
    su = np.clip(h - fondo, 0, None) * scalino(alfa * 1.5)
    ys, xs = np.nonzero(alfa > 0.05)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    return {"col": esteso, "alfa": alfa, "h": su / hmax, "ao": estendi(m2["ao"][sl]),
            "rou": estendi(m2["rou"][sl]), "box": box, "area": float((alfa > 0.5).sum())}


def atlante(pezzi):
    """Tutti alla stessa scala; il più grande riempie il 90% della cella."""
    est = [max(p["box"][2] - p["box"][0], p["box"][3] - p["box"][1]) for p in pezzi]
    s = 0.9 * CELLA / max(est)
    w, h = COLONNE * CELLA, RIGHE * CELLA
    col = np.zeros((h, w, 4), np.float32)
    ril = np.zeros((h, w, 4), np.float32)
    arm = np.zeros((h, w, 4), np.float32)
    voci = []
    for i, p in enumerate(pezzi):
        bx = (p["box"][0] + p["box"][2]) / 2
        by = (p["box"][1] + p["box"][3]) / 2
        am = np.array([[s, 0, CELLA / 2 - s * bx], [0, s, CELLA / 2 - s * by]], np.float32)

        def cella(a, bordo=cv2.BORDER_REPLICATE):
            return cv2.warpAffine(a, am, (CELLA, CELLA), flags=cv2.INTER_AREA if s < 0.7 else cv2.INTER_CUBIC,
                                  borderMode=bordo)
        al = np.clip(cella(p["alfa"], cv2.BORDER_CONSTANT), 0, 1)
        # la cella deve chiudersi a zero sul proprio bordo
        yy, xx = np.mgrid[0:CELLA, 0:CELLA]
        orlo = np.minimum(np.minimum(xx, yy), np.minimum(CELLA - 1 - xx, CELLA - 1 - yy))
        al = al * scalino(orlo / 4.0)
        oy, ox = (i // COLONNE) * CELLA, (i % COLONNE) * CELLA
        sl = (slice(oy, oy + CELLA), slice(ox, ox + CELLA))
        col[sl] = np.dstack([np.clip(cella(p["col"]), 0, 1), al])
        hh = np.clip(cella(p["h"]), 0, 1) * (al > 0)
        ril[sl] = np.dstack([hh, hh, hh, al])
        arm[sl] = np.dstack([np.clip(cella(p["ao"]), 0, 1), np.clip(cella(p["rou"]), 0, 1), np.zeros_like(al), al])
        voci.append({"i": i, "diametro": round(est[i] / (2 * RAGGIO * N2), 4),
                     "riempimento": round(est[i] * s / CELLA, 4)})
    lato_cella = CELLA / s / (2 * RAGGIO * N2)   # lato della cella in diametri di pizza
    return col, ril, arm, voci, lato_cella


# ───────────────────────────── uscita ─────────────────────────────

def a8(x):
    return np.clip(np.round(x * 255), 0, 255).astype(np.uint8)


def salva_webp(a, percorso, **kw):
    Image.fromarray(a).save(percorso, "WEBP", method=6, **kw)
    return os.path.getsize(percorso)


def estendi_fuori(img, rho, th, da=RHO_BORDO):
    """Oltre `da` ogni pixel prende il valore che la mappa ha su ρ = da alla stessa θ: così il
    mipmap non pesca il beige dello sfondo. Lontano dal bordo il tutto si ammorbidisce."""
    n = img.shape[0]
    rc = np.minimum(rho, da) * RAGGIO
    mx = ((0.5 + rc * np.cos(th)) * n - 0.5).astype(np.float32)
    my = ((0.5 + rc * np.sin(th)) * n - 0.5).astype(np.float32)
    e = cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    liscio = sfoca(e, 6)
    w = scalino((rho - da) / 0.06)
    if img.ndim == 3:
        w = w[..., None]
    return e * (1 - w) + liscio * w


def normale_da_pendenze(gx, gy):
    n = np.dstack([-gx, gy, np.ones_like(gx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n


def timbra(base, cella, cx, cy, lato, gradi):
    """Compone una cella RGBA (float 0-1) sulla base, centrata in (cx, cy) px e larga `lato` px."""
    n = base.shape[0]
    l = max(2, int(round(lato)))
    c = cv2.resize(cella, (l, l), interpolation=cv2.INTER_AREA)
    pm = np.dstack([c[..., :3] * c[..., 3:4], c[..., 3]])
    am = cv2.getRotationMatrix2D((l / 2 - 0.5, l / 2 - 0.5), gradi, 1.0)
    am[0, 2] += cx - (l / 2 - 0.5)
    am[1, 2] += cy - (l / 2 - 0.5)
    w = cv2.warpAffine(pm, am, (n, n), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    return base * (1 - w[..., 3:4]) + w[..., :3]


def scacchiera(h, w, q=16):
    yy, xx = np.mgrid[0:h, 0:w]
    return np.where(((yy // q + xx // q) % 2 == 0)[..., None], 0.56, 0.44).astype(np.float32) * np.ones(3, np.float32)


def illumina(col, nrm, rou, luce=(-0.55, 0.55, 0.63)):
    """Una luce radente, per vedere se la normale ha cuciture. Solo per le prove."""
    l = np.array(luce, np.float32)
    l /= np.linalg.norm(l)
    nl = np.clip((nrm * l).sum(-1), 0, 1)
    hv = l + np.array([0, 0, 1], np.float32)
    hv /= np.linalg.norm(hv)
    nh = np.clip((nrm * hv).sum(-1), 0, 1)
    lucido = (1 - rou) ** 2
    spec = nh ** (8 + 120 * lucido) * (0.05 + 0.5 * lucido)
    lin = srgb_lin(col) * (0.18 + 1.05 * nl[..., None]) + spec[..., None]
    return lin_srgb(lin)


# ───────────────────────────── principale ─────────────────────────────

def main():
    ap = argparse.ArgumentParser(description="Materiali della pizza cotta da ambientCG Pizza002 (CC0).")
    ap.add_argument("ingresso", help="cartella con i JPG Pizza002_2K-JPG_*")
    ap.add_argument("uscita", help="cartella dove scrivere webp e pizza.json")
    ap.add_argument("--prove", help="cartella per le immagini di controllo")
    ap.add_argument("--scavo", help="cartella per gli intermedi (solo per chi mette mano allo script)")
    arg = ap.parse_args()
    os.makedirs(arg.uscita, exist_ok=True)
    for d in (arg.prove, arg.scavo):
        if d:
            os.makedirs(d, exist_ok=True)
    rng = np.random.default_rng(SEME)

    def scavo(nome, a):
        if arg.scavo:
            Image.fromarray(a8(a) if a.dtype != np.uint8 else a).save(os.path.join(arg.scavo, nome), quality=90)

    log("A. normalizzazione polare")
    src = {"col": apri(arg.ingresso, "Color", "RGB"), "nor": apri(arg.ingresso, "NormalGL", "RGB"),
           "rou": apri(arg.ingresso, "Roughness", "L"), "dis": apri(arg.ingresso, "Displacement", "L"),
           "ao": apri(arg.ingresso, "AmbientOcclusion", "L"), "op": apri(arg.ingresso, "Opacity", "L")}
    m2, info = normalizza(src)
    del src
    m1 = dimezza(m2)
    rho, th = polari(LATO)
    k1 = info["k_src"] * RAGGIO * LATO / info["rmedio"]   # pendenza per unità di rilievo e pixel a 1024

    log("B. base cotta")
    cl = classi(m1["col"], rho)
    buco, difetti, estraneo, verde = buco_e_difetti(cl, rho)
    pila = np.dstack([m1["col"], m1["gx"], m1["gy"], m1["h"], m1["rou"], m1["ao"]]).astype(np.float32)
    fatti = ripara_per_rotazione(pila, difetti, dilata(verde, 3) | buco)
    log("  foglie sul cornicione riparate per rotazione (px, gradi, px sporchi nel donatore): "
        + ", ".join(f"({a}, {d:+.1f}°, {z})" for a, d, z in fatti))
    scavo("b1-buco.jpg", np.where(buco[..., None], m1["col"] * 0.35,
                                  np.where(difetti[..., None], (1, 0, 1), pila[..., :3])))

    # rilievo e pendenze: parte lenta (che dentro il buco si ritende) + dettaglio (che viaggia con le toppe)
    noto = (~buco).astype(np.float32)
    sig = 12
    den = np.maximum(sfoca(noto, sig), 1e-4)
    lenta = np.dstack([sfoca(pila[..., k] * noto, sig) / den for k in (3, 4, 5)])
    lenta = riempi_liscio(lenta, buco)
    for j, k in enumerate((3, 4, 5)):
        pila[..., k] -= lenta[..., j]

    # sorgente: l'anello di salsa e formaggio bruniti, senza bianco, verde, bruciato, crosta
    cl2 = classi(pila[..., :3], rho)
    morbido = cl2["salsa"] & ~buco
    crosta = cv2.morphologyEx(cl2["crosta"].astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) > 0
    duro = (buco | dilata(togli_briciole(cl2["estraneo"], 6), 3) | dilata(togli_briciole(cl2["bruciato"], 40), 3)
            | dilata(cl2["verde"], 2) | dilata(crosta, 1) | dilata(difetti, 6) | (rho > 0.97))
    proteggi = ~dilata(buco, int(round((CORNICIONE - RHO_BUCO) * RAGGIO * LATO)))
    salsosita = np.exp(-((cl2["a"] - 42) ** 2 / (2 * 9 ** 2) + (cl2["L"] - 46) ** 2 / (2 * 9 ** 2))).astype(np.float32)
    dist = ndi.distance_transform_edt(buco).astype(np.float32)
    profondita = scalino(dist / (0.20 * RAGGIO * LATO))
    scavo("b2-sorgente.jpg", np.where(duro[..., None], pila[..., :3] * 0.25,
                                      np.where(morbido[..., None], pila[..., :3], pila[..., :3] * 0.6)))
    cache = os.environ.get("PIZZA_TELA")
    if cache and os.path.exists(cache):
        tela = np.load(cache)
    else:
        tela, uso = cuci(pila, buco, morbido, duro, proteggi, salsosita, profondita, rng,
                         p=int(os.environ.get("PIZZA_TOPPA", TOPPA)), orlo=int(os.environ.get("PIZZA_ORLO", ORLO)),
                         peso_salsa=float(os.environ.get("PIZZA_PESO_SALSA", "0.006")),
                         ripassi=int(os.environ.get("PIZZA_RIPASSI", "0")))
        scavo("b3-uso.jpg", np.clip(uso / 4, 0, 1))
        if cache:
            np.save(cache, tela)
    scavo("b4-cucito.jpg", tela[..., :3])
    if arg.scavo:
        z = a8(tela[380:680, 380:680, :3])
        Image.fromarray(z).resize((900, 900), Image.NEAREST).save(os.path.join(arg.scavo, "b4-zoom.png"))

    # ricomposizione: dettaglio delle toppe + parte lenta; l'interno scende un poco sotto l'anello
    lenta_h = lenta[..., 2].copy()
    pavimento = float(np.percentile(m1["h"][rho < 0.6], 25))
    quota_orlo = float(np.median(lenta_h[dilata(buco, 2) & ~buco]))
    lenta_h -= max(0.0, quota_orlo - pavimento) * 0.8 * profondita
    h = tela[..., 5] + lenta_h
    col = np.clip(tela[..., :3], 0, 1).astype(np.float32)
    rou = np.clip(tela[..., 6], 0, 1)
    ao = np.clip(tela[..., 7], 0, 1)
    # l'anello è più bruno-arancio di una salsa sola: l'interno gira di poco verso il rosso pomodoro
    peso = scalino(dist / (0.08 * RAGGIO * LATO))
    hsv = cv2.cvtColor(col, cv2.COLOR_RGB2HSV)
    hsv[..., 0] = (hsv[..., 0] - 6.0 * peso) % 360
    hsv[..., 1] = np.clip(hsv[..., 1] * (1 + 0.05 * peso), 0, 1)
    hsv[..., 2] = hsv[..., 2] * (1 - 0.04 * peso)
    col = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    ruv_media = float(rou[buco].mean())
    if not 0.35 <= ruv_media <= 0.50:
        rou = rou * (1 + (np.clip(0.43 / ruv_media, 0.8, 1.25) - 1) * peso)
    log(f"  ruvidità media dell'interno: {ruv_media:.3f} -> {float(rou[buco].mean()):.3f}")
    hm = cv2.medianBlur(h.astype(np.float32), 3)
    hmax = float(hm[(rho >= CORNICIONE) & (rho <= 1.0)].max())
    ril = np.clip(h / hmax, 0, 1) * scalino((1.0 - rho) / 0.012)
    mm_scansione = hmax * info["k_src"] * DIAMETRO_MM / (2 * info["rmedio"])
    log(f"  255 = {hmax:.1f} unità di Displacement; secondo la normale della scansione sarebbero {mm_scansione:.1f} mm, "
        f"fuori dai 18-22 attesi: nel json va {RILIEVO_MM:.0f}")
    colore = np.clip(estendi_fuori(col, rho, th), 0, 1)
    arm = np.clip(estendi_fuori(np.dstack([ao, rou, np.zeros_like(ao)]), rho, th), 0, 1)
    pesi_file = {}
    pesi_file["cotta-colore.webp"] = salva_webp(a8(colore), os.path.join(arg.uscita, "cotta-colore.webp"), quality=90)
    pesi_file["cotta-arm.webp"] = salva_webp(a8(arm), os.path.join(arg.uscita, "cotta-arm.webp"), quality=93)
    pesi_file["cotta-rilievo.webp"] = salva_webp(a8(np.dstack([ril] * 3)), os.path.join(arg.uscita, "cotta-rilievo.webp"), quality=93)

    log("C. mozzarelle")
    pezzi = [ritaglia_mozzarella(m2, sm, hmax) for sm in SEMI]
    acol, aril, aarm, voci, lato_cella = atlante(pezzi)
    for nome, a in (("mozzarelle-colore.webp", acol), ("mozzarelle-rilievo.webp", aril), ("mozzarelle-arm.webp", aarm)):
        pesi_file[nome] = salva_webp(a8(a), os.path.join(arg.uscita, nome), quality=92, alpha_quality=100, exact=True)
    log("  diametri: " + ", ".join(f"{v['diametro']:.3f}" for v in voci) + f"; rilievo massimo {float(aril[..., 0].max()) * 255:.0f}/255")

    log("D. pizza.json")
    scheda = {"fonte": "ambientCG Pizza002 (CC0)", "url": "https://ambientcg.com/a/Pizza002", "lato": LATO,
              "raggio": RAGGIO, "cornicione": CORNICIONE, "rilievoMm": RILIEVO_MM,
              "rilievoMmScansione": round(mm_scansione, 1),
              "mozzarelle": {"colonne": COLONNE, "righe": RIGHE, "cella": CELLA,
                             "cellaDiametro": round(lato_cella, 4), "pezzi": voci}}
    with open(os.path.join(arg.uscita, "pizza.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(scheda, f, ensure_ascii=False, indent=2)
        f.write("\n")
    pesi_file["pizza.json"] = os.path.getsize(os.path.join(arg.uscita, "pizza.json"))
    for k, v in pesi_file.items():
        log(f"  {k}: {v / 1024:.0f} KB")

    if arg.prove:
        log("E. prove")
        def jpg(nome, a):
            Image.fromarray(a8(a)).save(os.path.join(arg.prove, nome), quality=90)
        jpg("base.jpg", colore)
        jpg("mappe.jpg", np.concatenate([np.dstack([x] * 3) for x in (arm[..., 0], arm[..., 1], ril)], 1))
        sc = scacchiera(acol.shape[0], acol.shape[1])
        jpg("atlante.jpg", acol[..., :3] * acol[..., 3:4] + sc * (1 - acol[..., 3:4]))
        marg = colore.copy()
        posti = [(0.15, 20), (0.45, 80), (0.5, 150), (0.42, 215), (0.5, 285), (0.38, 340)]
        lato_px = lato_cella * 2 * RAGGIO * LATO
        for j, (r, g) in enumerate(posti):
            i = [2, 0, 4, 1, 5, 3][j]
            oy, ox = (i // COLONNE) * CELLA, (i % COLONNE) * CELLA
            cx = (0.5 + r * RAGGIO * np.cos(np.radians(g))) * LATO - 0.5
            cy = (0.5 - r * RAGGIO * np.sin(np.radians(g))) * LATO - 0.5
            marg = timbra(marg, acol[oy:oy + CELLA, ox:ox + CELLA], cx, cy, lato_px, float(rng.uniform(0, 360)))
        jpg("margherita.jpg", marg)
        z = cv2.resize(colore[300:641, 330:671], (LATO, LATO), interpolation=cv2.INTER_CUBIC)
        jpg("tegola.jpg", np.concatenate([colore, z], 1))
    log("fatto")


if __name__ == "__main__":
    sys.exit(main())
