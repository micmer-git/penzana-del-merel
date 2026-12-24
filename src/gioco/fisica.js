// Mani in pasta — la fisica dei condimenti, senza grafica e senza browser.
// Un pezzo lasciato cade, rimbalza poco, si corica sul fianco giusto, rotola se è
// tondo, si appoggia sugli altri invece di passarci dentro, e si lascia spingere
// dalle dita. Si prova con `node --test` (test/fisica.test.mjs).
//
// Non è un motore generale: i corpi sono poche forme da cucina e il mondo è un
// «suolo» fatto a gradini (banco, impasto, ciotole), descritto da una funzione
// che dà l'altezza in ogni punto. Per questo sta in trecento righe e non trema.
//
// Unità: metri, secondi, chili. Assi come three.js: y in alto.
// I quaternioni sono [x, y, z, w], i vettori [x, y, z].

export const G = 9.81;

const limita = (v, a, b) => Math.min(b, Math.max(a, v));

/** Quanto frena l'aria, per forma (1/s): una foglia plana, un'oliva no. */
const ARIA = { foglia: 5.5, disco: 0.9, filetto: 0.7, grumo: 0.18, sfera: 0.1 };
/** Sopra questo dislivello il suolo è un muro (l'orlo di una ciotola), non una salita. */
const SCALINO = 0.012;
/** Sotto questa velocità d'urto non si rimbalza: ci si ferma. */
const URTO_MOLLE = 0.35;

// ---------------------------------------------------------------- quaternioni

function qPer(a, b, o) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
}

function qNorma(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
  return q;
}

/** Dove guarda l'alto del pezzo (il suo +y), nel mondo. */
export function altoDi(q, o = [0, 0, 0]) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  o[0] = 2 * (x * y - w * z);
  o[1] = 1 - 2 * (x * x + z * z);
  o[2] = 2 * (y * z + w * x);
  return o;
}

/** Dove guarda il lungo del pezzo (il suo +x), nel mondo. */
function lungoDi(q, o) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  o[0] = 1 - 2 * (y * y + z * z);
  o[1] = 2 * (x * y + w * z);
  o[2] = 2 * (x * z - w * y);
  return o;
}

const _dq = [0, 0, 0, 1];
const _qt = [0, 0, 0, 1];

/** Gira q di `angolo` attorno all'asse (ax, ay, az) del mondo; l'asse non serve unitario. */
function gira(q, ax, ay, az, angolo) {
  const l = Math.hypot(ax, ay, az);
  if (l < 1e-12 || angolo === 0) return;
  const s = Math.sin(angolo / 2) / l;
  _dq[0] = ax * s; _dq[1] = ay * s; _dq[2] = az * s; _dq[3] = Math.cos(angolo / 2);
  qPer(_dq, q, _qt);
  q[0] = _qt[0]; q[1] = _qt[1]; q[2] = _qt[2]; q[3] = _qt[3];
  qNorma(q);
}

// ---------------------------------------------------------------- corpi

let _conta = 0;

/**
 * Un corpo. `forma`: 'grumo' (un tocco di mozzarella), 'disco' (una fetta), 'foglia'
 * (leggera, plana), 'sfera' (rotola), 'filetto' (lungo e piatto).
 * `raggio` è l'ingombro in pianta, `mezzoAlto` metà dello spessore, `lungo` metà
 * della lunghezza (per le forme tonde è il raggio).
 */
export function creaCorpo({
  forma = 'grumo', raggio = 0.02, mezzoAlto = 0.01, lungo = 0, massa = 0.01, rimbalzo = 0.15, attrito = 0.8,
  p = [0, 0, 0], v = [0, 0, 0], q = [0, 0, 0, 1], w = [0, 0, 0], dati = null,
} = {}) {
  const h = forma === 'sfera' ? raggio : mezzoAlto;
  return {
    id: ++_conta, forma, r: raggio, h, lungo: Math.max(lungo || 0, raggio), massa, e: rimbalzo, mu: attrito,
    p: [p[0], p[1], p[2]], v: [v[0], v[1], v[2]], q: qNorma([q[0], q[1], q[2], q[3]]), w: [w[0], w[1], w[2]],
    /** Metà dell'ingombro in verticale adesso (dipende da come è girato). */
    ext: h,
    fermo: false, tFermo: 0, tenuto: null, tocca: false, fase: (_conta * 2.399) % 6.283, perso: false, dati,
  };
}

const _alto = [0, 0, 0];
const _lungo = [0, 0, 0];

/** Quanto sporge sotto il suo centro un corpo girato così: `cos` = |alto·normale|. */
function ingombro(c, cos) {
  if (c.forma === 'sfera') return c.h;
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  if (c.forma === 'grumo') return Math.hypot(c.h * cos, c.r * sin);
  return c.h * cos + c.r * sin;
}

/** L'altezza della faccia di sopra del corpo `a` nel punto (x, z); -Infinity se lì non c'è. */
function cima(a, x, z) {
  let dx = x - a.p[0], dz = z - a.p[2];
  let d2;
  if (a.lungo > a.r * 1.2) {
    lungoDi(a.q, _lungo);
    const l = Math.hypot(_lungo[0], _lungo[2]) || 1;
    const u = (dx * _lungo[0] + dz * _lungo[2]) / l, t = (dz * _lungo[0] - dx * _lungo[2]) / l;
    d2 = (u / a.lungo) ** 2 + (t / a.r) ** 2;
  } else d2 = (dx * dx + dz * dz) / (a.r * a.r);
  if (d2 >= 1) return -Infinity;
  if (a.forma === 'grumo' || a.forma === 'sfera') return a.p[1] + a.ext * Math.sqrt(1 - d2);
  // una fetta è piatta, con l'orlo smussato: chi ci sale sopra non trova un gradino
  return a.p[1] + a.ext * (d2 < 0.72 ? 1 : 2 * ((1 - d2) / 0.28) - 1);
}

export class Mondo {
  /**
   * @param suolo  (x, z) → altezza del suolo fermo (banco, impasto, ciotole) in quel punto
   * @param colla  (x, z) → 0..1, quanto il suolo trattiene (il pomodoro è appiccicoso)
   */
  constructor({ suolo = () => 0, colla = () => 0, passo = 1 / 120 } = {}) {
    this.suolo = suolo;
    this.colla = colla;
    this.passo = passo;
    this.corpi = [];
    /** Gli urti dell'ultimo `avanza`: { corpo, forza (m/s), su: 'suolo' | 'pezzo' }. */
    this.urti = [];
    this.t = 0;
  }

  aggiungi(corpo) {
    this.corpi.push(corpo);
    return corpo;
  }

  togli(corpo) {
    const i = this.corpi.indexOf(corpo);
    if (i < 0) return;
    this.corpi.splice(i, 1);
    this.sveglia(corpo.p[0], corpo.p[2], corpo.r * 2.5 + 0.02); // chi ci stava appoggiato cade
  }

  /** Sveglia i corpi fermi attorno a un punto (qualcosa lì sotto è cambiato). */
  sveglia(x, z, raggio = 0.05) {
    for (const c of this.corpi) {
      if (c.fermo && Math.hypot(c.p[0] - x, c.p[2] - z) < raggio + c.r) {
        c.fermo = false;
        c.tFermo = 0;
      }
    }
  }

  svegliaTutti() {
    for (const c of this.corpi) { c.fermo = false; c.tFermo = 0; }
  }

  get tuttiFermi() {
    return this.corpi.every((c) => c.fermo || c.tenuto || c.perso);
  }

  /** L'altezza su cui può appoggiarsi il corpo `c` nel punto (x, z): il suolo o un pezzo più in basso. */
  _sotto(c, x, z) {
    let y = this.suolo(x, z);
    const piatto = c.forma !== 'grumo' && c.forma !== 'sfera';
    for (const a of this.corpi) {
      if (a === c || a.tenuto || a.perso) continue;
      if (piatto && (a.forma === 'grumo' || a.forma === 'sfera')) {
        // Una fetta su un pezzo tozzo gli sta in testa come un cappello, piatta, finché gli sta
        // sopra in pianta; se il suo centro è fuori, intanto scivola via di fianco (vedi _passo).
        // Appoggiarla di sbieco, mezza su e mezza giù, non ha una posa ferma: tremava.
        if (a.p[1] >= c.p[1]) continue;
        if (Math.hypot(c.p[0] - a.p[0], c.p[2] - a.p[2]) >= a.r * 0.9 + c.r * 0.8) continue;
        const t = a.p[1] + a.ext;
        if (t > y) { y = t; this._suPezzo = a; }
        continue;
      }
      // conta solo chi sta chiaramente più in basso: gli altri stanno di fianco
      if (a.p[1] + a.ext * 0.5 >= c.p[1]) continue;
      const dx = x - a.p[0], dz = z - a.p[2];
      const largo = a.lungo + 1e-6;
      if (dx > largo || dx < -largo || dz > largo || dz < -largo) continue;
      const t = cima(a, x, z);
      if (t > y) { y = t; this._suPezzo = a; }
    }
    return y;
  }

  /**
   * Il piano d'appoggio sotto il corpo: cinque prese (il centro e quattro attorno),
   * la pendenza che ne esce, e il piano con quella pendenza che le sta sopra tutte.
   * Torna la quota al centro; la normale resta in this._n.
   */
  _appoggio(c) {
    const x = c.p[0], z = c.p[2];
    const s = (c.forma === 'sfera' ? 0.35 : 0.6) * c.r;
    this._suPezzo = null;
    const h0 = this._sotto(c, x, z);
    const hx1 = this._sotto(c, x + s, z), hx0 = this._sotto(c, x - s, z);
    const hz1 = this._sotto(c, x, z + s), hz0 = this._sotto(c, x, z - s);
    let gx = (hx1 - hx0) / (2 * s), gz = (hz1 - hz0) / (2 * s);
    if (c.tocca && c.gx !== undefined) {
      // In bilico su un altro pezzo le prese cambiano da un passo all'altro (ora lo vedono, ora no),
      // e il pezzo che insegue ogni volta la pendenza nuova non si ferma più: trema. Appoggiato,
      // la pendenza la cambia piano.
      gx = c.gx + (gx - c.gx) * 0.18;
      gz = c.gz + (gz - c.gz) * 0.18;
    }
    c.gx = gx; c.gz = gz;
    const g = Math.hypot(gx, gz);
    const max = c.forma === 'sfera' ? 3 : 1.1; // una fetta non si mette in piedi da sola
    if (g > max) { gx *= max / g; gz *= max / g; }
    let y = h0;
    if (c.forma !== 'sfera') y = Math.max(h0, hx1 - gx * s, hx0 + gx * s, hz1 - gz * s, hz0 + gz * s);
    const l = Math.hypot(gx, 1, gz);
    this._n[0] = -gx / l; this._n[1] = 1 / l; this._n[2] = -gz / l;
    this._h0 = h0;
    return y;
  }

  /**
   * Avanti di dt secondi. `dita`: le sfere delle dita, { x, y, z, r, vx, vy, vz },
   * che spingono i pezzi che non sono tenuti.
   */
  avanza(dt, dita = []) {
    this.urti.length = 0;
    if (!(dt > 0)) return;
    const n = Math.min(10, Math.max(1, Math.ceil(dt / this.passo - 1e-6)));
    const h = Math.min(dt, n * this.passo) / n;
    for (let i = 0; i < n; i++) this._passo(h, dita);
  }

  _passo(dt, dita) {
    this.t += dt;
    this._n = this._n || [0, 1, 0];
    const n = this._n;
    for (const c of this.corpi) {
      if (c.perso) continue;

      // ---- in mano: segue le dita con una molla, così ha un po' di peso
      if (c.tenuto) {
        const K = 55;
        for (let k = 0; k < 3; k++) {
          c.v[k] += (K * K * (c.tenuto[k] - c.p[k]) - 2 * K * c.v[k]) * dt;
          c.p[k] += c.v[k] * dt;
        }
        const giu = this.suolo(c.p[0], c.p[2]) + c.ext;
        if (c.p[1] < giu) { c.p[1] = giu; if (c.v[1] < 0) c.v[1] = 0; }
        c.w[0] *= 0.9; c.w[1] *= 0.9; c.w[2] *= 0.9;
        c.fermo = false; c.tFermo = 0; c.tocca = false;
        continue;
      }

      // ---- le dita spingono
      for (const d of dita) {
        const dx = c.p[0] - d.x, dz = c.p[2] - d.z, dy = (c.p[1] - d.y) * (c.r / Math.max(c.ext, 1e-4));
        const insieme = d.r + c.r;
        const dist = Math.hypot(dx, dy, dz);
        if (dist >= insieme) continue;
        const piano = Math.hypot(dx, dz);
        if (piano < 1e-5) continue; // proprio sopra: preme, non spinge
        const quanto = (insieme - dist) * Math.min(1, piano / (0.5 * insieme));
        const ux = dx / piano, uz = dz / piano;
        c.p[0] += ux * quanto; c.p[2] += uz * quanto;
        const spinta = limita((d.vx || 0) * ux + (d.vz || 0) * uz, 0, 1.5);
        const gia = c.v[0] * ux + c.v[2] * uz;
        if (spinta > gia) { c.v[0] += ux * (spinta - gia); c.v[2] += uz * (spinta - gia); }
        if (c.fermo) this.sveglia(c.p[0], c.p[2], c.r);
        c.fermo = false; c.tFermo = 0;
      }
      if (c.fermo) continue;

      // ---- in volo
      const aria = Math.exp(-(ARIA[c.forma] || 0.2) * dt);
      c.v[1] -= G * dt;
      if (c.forma === 'foglia' && !c.tocca) {
        // una foglia non cade dritta: dondola, e più cade forte più dondola
        c.fase += dt * 13;
        const forza = Math.min(2.5, Math.abs(c.v[1])) * 1.6;
        c.v[0] += Math.sin(c.fase) * forza * dt;
        c.v[2] += Math.cos(c.fase * 0.77) * forza * dt;
        c.w[0] += Math.cos(c.fase) * 30 * dt;
        c.w[2] += Math.sin(c.fase * 0.77) * 30 * dt;
      }
      c.v[0] *= aria; c.v[1] *= aria; c.v[2] *= aria;
      const x0 = c.p[0], z0 = c.p[2], y0 = c.p[1];
      c.p[0] += c.v[0] * dt; c.p[1] += c.v[1] * dt; c.p[2] += c.v[2] * dt;
      const ruota = Math.hypot(c.w[0], c.w[1], c.w[2]);
      if (ruota > 1e-6) gira(c.q, c.w[0], c.w[1], c.w[2], ruota * dt);

      // ---- di fianco a un altro pezzo: ci si scosta, non ci si passa dentro
      if (c.forma === 'grumo' || c.forma === 'sfera') {
        for (const a of this.corpi) {
          if (a === c || a.tenuto || a.perso || (a.forma !== 'grumo' && a.forma !== 'sfera')) continue;
          if (Math.abs(a.p[1] - c.p[1]) > (a.ext + c.ext) * 0.62) continue; // uno sopra l'altro: ci pensa l'appoggio
          let dx = c.p[0] - a.p[0], dz = c.p[2] - a.p[2];
          const vicino = (a.r + c.r) * 0.86;
          let d = Math.hypot(dx, dz);
          if (d >= vicino) continue;
          if (d < 1e-6) { dx = Math.cos(c.id * 2.4); dz = Math.sin(c.id * 2.4); d = 1; }
          const quanto = vicino - d;
          const mio = a.fermo ? 0.8 : a.massa / (a.massa + c.massa);
          c.p[0] += (dx / d) * quanto * mio; c.p[2] += (dz / d) * quanto * mio;
          a.p[0] -= (dx / d) * quanto * (1 - mio); a.p[2] -= (dz / d) * quanto * (1 - mio);
          // lungo la linea che li unisce si fermano l'uno contro l'altro
          const vr = ((c.v[0] - a.v[0]) * dx + (c.v[2] - a.v[2]) * dz) / d;
          if (vr < 0) {
            c.v[0] -= (dx / d) * vr * 0.6; c.v[2] -= (dz / d) * vr * 0.6;
            if (!a.fermo) { a.v[0] += (dx / d) * vr * 0.4; a.v[2] += (dz / d) * vr * 0.4; }
          }
          if (a.fermo && quanto > 0.002) { a.fermo = false; a.tFermo = 0; }
        }
      } else {
        // una fetta a cavallo di un pezzo tozzo, col centro fuori: scivola giù di fianco
        for (const a of this.corpi) {
          if (a === c || a.tenuto || a.perso || (a.forma !== 'grumo' && a.forma !== 'sfera')) continue;
          const dx = c.p[0] - a.p[0], dz = c.p[2] - a.p[2];
          const d = Math.hypot(dx, dz);
          if (d <= a.r * 0.9 || d >= a.r * 0.9 + c.r * 0.8) continue; // in testa, o già di fianco
          if (c.p[1] - c.ext > a.p[1] + a.ext + 0.003) continue; // gli passa sopra, ancora in volo
          if (c.p[1] + c.ext <= a.p[1] - a.ext + 0.002) continue; // gli sta sotto: è lui che ci si è posato
          const quanto = Math.min(a.r * 0.9 + c.r * 0.8 - d, 0.15 * dt);
          c.p[0] += (dx / d) * quanto; c.p[2] += (dz / d) * quanto;
        }
      }

      // ---- contro il suolo e i pezzi di sotto
      altoDi(c.q, _alto);
      let yS = this._appoggio(c);
      let cos = Math.abs(_alto[0] * n[0] + _alto[1] * n[1] + _alto[2] * n[2]);
      c.ext = ingombro(c, cos);
      let dentro = yS + c.ext - c.p[1];
      c.tocca = false;
      if (dentro > 0) {
        // un muro? (l'orlo di una ciotola, il bordo del banco visto da sotto)
        const prima = this.suolo(x0, z0) + c.ext - y0;
        if (dentro > SCALINO && prima < SCALINO * 0.5 && this._h0 + c.ext - c.p[1] > SCALINO) {
          const mx = c.p[0] - x0, mz = c.p[2] - z0;
          c.p[0] = x0; c.p[2] = z0;
          const m = Math.hypot(mx, mz);
          if (m > 1e-9) {
            const vn = (c.v[0] * mx + c.v[2] * mz) / m;
            if (vn > 0) { c.v[0] -= (1 + c.e) * vn * (mx / m); c.v[2] -= (1 + c.e) * vn * (mz / m); }
          }
          yS = this._appoggio(c);
          cos = Math.abs(_alto[0] * n[0] + _alto[1] * n[1] + _alto[2] * n[2]);
          c.ext = ingombro(c, cos);
          dentro = yS + c.ext - c.p[1];
        }
      }
      if (dentro > -0.0004) {
        c.tocca = true;
        if (dentro > 0) c.p[1] += dentro;
        const vn = c.v[0] * n[0] + c.v[1] * n[1] + c.v[2] * n[2];
        let colpo = 0;
        if (vn < 0) {
          colpo = -vn;
          const e = colpo > URTO_MOLLE ? c.e : 0;
          c.v[0] -= (1 + e) * vn * n[0]; c.v[1] -= (1 + e) * vn * n[1]; c.v[2] -= (1 + e) * vn * n[2];
          if (colpo > 0.25) this.urti.push({ corpo: c, forza: colpo, su: this._suPezzo ? 'pezzo' : 'suolo' });
        }
        // l'attrito mangia la velocità lungo il piano
        const dopo = c.v[0] * n[0] + c.v[1] * n[1] + c.v[2] * n[2];
        let tx = c.v[0] - dopo * n[0], ty = c.v[1] - dopo * n[1], tz = c.v[2] - dopo * n[2];
        const vt = Math.hypot(tx, ty, tz);
        const colla = this.colla(c.p[0], c.p[2]);
        if (vt > 1e-9) {
          const tonda = c.forma === 'sfera';
          // una sfera rotola: la frena solo la resistenza al rotolamento (e il pomodoro)
          const mu = tonda ? 0.07 + 0.5 * colla : c.mu;
          let resta = Math.max(0, vt - mu * (colpo * (tonda ? 0.3 : 1.4) + G * n[1] * dt));
          resta *= Math.exp(-colla * (tonda ? 4 : 14) * dt);
          const k = resta / vt;
          c.v[0] -= tx * (1 - k); c.v[1] -= ty * (1 - k); c.v[2] -= tz * (1 - k);
          tx *= k; ty *= k; tz *= k;
          if (tonda) {
            // rotola senza strisciare: gira attorno a normale × velocità
            c.w[0] = (n[1] * tz - n[2] * ty) / c.r;
            c.w[1] = (n[2] * tx - n[0] * tz) / c.r;
            c.w[2] = (n[0] * ty - n[1] * tx) / c.r;
          }
        } else if (c.forma === 'sfera') { c.w[0] = c.w[1] = c.w[2] = 0; }
        if (c.forma !== 'sfera') {
          // si corica: l'alto del pezzo va sulla normale (una fetta anche a faccia in giù)
          let s = _alto[0] * n[0] + _alto[1] * n[1] + _alto[2] * n[2];
          const giu = s < 0 && (c.forma === 'disco' || c.forma === 'filetto');
          const mx = giu ? -n[0] : n[0], my = giu ? -n[1] : n[1], mz = giu ? -n[2] : n[2];
          s = giu ? -s : s;
          let ax = _alto[1] * mz - _alto[2] * my, ay = _alto[2] * mx - _alto[0] * mz, az = _alto[0] * my - _alto[1] * mx;
          let la = Math.hypot(ax, ay, az);
          if (la < 1e-6 && s < 0) { ax = 1; ay = 0; az = 0; la = 1; } // capovolto esatto: un asse qualsiasi
          const angolo = Math.atan2(la, s);
          if (angolo > 1e-5) gira(c.q, ax, ay, az, angolo * (1 - Math.exp(-(c.forma === 'grumo' ? 16 : 22) * dt)));
          const frena = Math.exp(-24 * dt);
          c.w[0] *= frena; c.w[1] *= frena; c.w[2] *= frena;
        }
      }

      // ---- caduto dal banco fino in terra: resta dov'è
      if (c.p[1] < -1) { c.perso = true; continue; }

      // ---- a riposo
      const lento = Math.hypot(c.v[0], c.v[1], c.v[2]) < 0.035;
      const coricato = c.forma === 'sfera' || cos > 0.995;
      if (c.tocca && lento && coricato) c.tFermo += dt;
      else c.tFermo = 0;
      // chi appoggiato non va da nessuna parte è fermo anche se non ha trovato come coricarsi
      // (a cavallo di un altro pezzo): mezzo secondo dentro un millimetro e mezzo
      const qui = c.qui || (c.qui = [c.p[0], c.p[1], c.p[2]]);
      if (!c.tocca || Math.hypot(c.p[0] - qui[0], c.p[1] - qui[1], c.p[2] - qui[2]) > 0.0015) {
        qui[0] = c.p[0]; qui[1] = c.p[1]; qui[2] = c.p[2];
        c.tQui = 0;
      } else c.tQui = (c.tQui || 0) + dt;
      if (c.tFermo > 0.3 || c.tQui > 0.5) {
        c.fermo = true;
        c.v[0] = c.v[1] = c.v[2] = 0;
        c.w[0] = c.w[1] = c.w[2] = 0;
      }
    }
  }
}

/**
 * Riempie una ciotola: i pezzi cadono uno alla volta e si ammucchiano. Torna i corpi,
 * fermi dove sono finiti. `suolo` è l'interno della ciotola; `raggio` il cerchio in
 * cui si lasciano cadere; `caso` una funzione 0..1.
 */
export function ammucchia({ pezzi, suolo, raggio, quota, caso }) {
  const mondo = new Mondo({ suolo });
  for (const dati of pezzi) {
    const a = caso() * Math.PI * 2, d = Math.sqrt(caso()) * raggio;
    const giro = caso() * Math.PI * 2;
    const c = creaCorpo({
      ...dati,
      p: [Math.cos(a) * d, quota + 0.02, Math.sin(a) * d],
      q: [0, Math.sin(giro / 2), 0, Math.cos(giro / 2)],
      w: [(caso() - 0.5) * 6, 0, (caso() - 0.5) * 6],
    });
    mondo.aggiungi(c);
    for (let i = 0; i < 90 && !c.fermo; i++) mondo.avanza(1 / 60);
  }
  for (let i = 0; i < 240 && !mondo.tuttiFermi; i++) mondo.avanza(1 / 60);
  return mondo.corpi;
}
