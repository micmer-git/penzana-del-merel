// Mani in pasta — i rumori, fatti sul momento (niente file audio): il fuoco che
// scoppietta, il tocco di un pezzo sulla pizza, lo sfrigolio in forno, il campanello.

export class Suoni {
  constructor() {
    this.ctx = null;
    this.acceso = false;
  }

  /** Va chiamato dentro un tocco: prima il browser non fa suonare niente. */
  avvia() {
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      this.ctx = new C();
      const ctx = this.ctx;
      const n = ctx.sampleRate * 2;
      this.rumore = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = this.rumore.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;

      this.uscita = ctx.createGain();
      this.uscita.gain.value = 0.7;
      this.uscita.connect(ctx.destination);

      // il fuoco: un soffio basso continuo
      const soffio = this._sorgente();
      const basso = ctx.createBiquadFilter();
      basso.type = 'lowpass';
      basso.frequency.value = 320;
      const volume = ctx.createGain();
      volume.gain.value = 0.16;
      soffio.connect(basso).connect(volume).connect(this.uscita);
      soffio.start();

      // lo sfrigolio: acuto, muto finché la pizza non è in forno
      const frigge = this._sorgente();
      const alto = ctx.createBiquadFilter();
      alto.type = 'highpass';
      alto.frequency.value = 3800;
      this.volumeFrigge = ctx.createGain();
      this.volumeFrigge.gain.value = 0;
      frigge.connect(alto).connect(this.volumeFrigge).connect(this.uscita);
      frigge.start();

      // il pomodoro che cola dal mestolo: un fruscio basso e bagnato, muto finché non si versa
      const cola = this._sorgente();
      const bagnato = ctx.createBiquadFilter();
      bagnato.type = 'bandpass';
      bagnato.frequency.value = 520;
      bagnato.Q.value = 0.7;
      this.volumeCola = ctx.createGain();
      this.volumeCola.gain.value = 0;
      cola.connect(bagnato).connect(this.volumeCola).connect(this.uscita);
      cola.start();

      this.acceso = true;
      this._prossimoScoppio = ctx.currentTime + 0.5;
    } catch {
      this.acceso = false;
    }
  }

  _sorgente() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.rumore;
    s.loop = true;
    return s;
  }

  /** Uno schiocco di rumore filtrato: la legna, o un pezzo che si posa. */
  _schiocco(freq, durata, forza, quando = 0) {
    if (!this.acceso) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + quando;
    const s = ctx.createBufferSource();
    s.buffer = this.rumore;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(forza, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durata);
    s.connect(f).connect(g).connect(this.uscita);
    s.start(t, Math.random() * 1.5, durata + 0.02);
  }

  /** Ogni fotogramma: fa scoppiettare la legna a caso. */
  aggiorna() {
    if (!this.acceso) return;
    const t = this.ctx.currentTime;
    if (t >= this._prossimoScoppio) {
      this._schiocco(900 + Math.random() * 2600, 0.03 + Math.random() * 0.05, 0.12 + Math.random() * 0.25);
      this._prossimoScoppio = t + 0.08 + Math.random() * Math.random() * 1.3;
    }
  }

  tocco() {
    this._schiocco(240, 0.09, 0.5);
  }

  impasto() {
    this._schiocco(140, 0.12, 0.25);
  }

  /** Un pezzo che cade: più forte se cade da alto, sordo e molle se finisce nel pomodoro. */
  tonfo(forza = 0.5, bagnato = false) {
    const f = Math.min(1, Math.max(0.08, forza));
    if (bagnato) this._schiocco(170, 0.1, 0.34 * f);
    else this._schiocco(300 + 380 * f, 0.05, 0.3 * f);
  }

  /** Il mestolo che entra nella pentola. */
  tuffo() {
    this._schiocco(210, 0.16, 0.42);
    this._schiocco(520, 0.1, 0.16, 0.05);
  }

  /** Quanto pomodoro sta colando adesso (0 = niente). */
  cola(quanto) {
    if (!this.acceso) return;
    this.volumeCola.gain.setTargetAtTime(0.09 * Math.min(1, Math.max(0, quanto)), this.ctx.currentTime, 0.06);
  }

  sfrigolio(quanto) {
    if (!this.acceso) return;
    this.volumeFrigge.gain.setTargetAtTime(0.05 * quanto, this.ctx.currentTime, 0.25);
  }

  _nota(freq, durata, forza, quando = 0) {
    if (!this.acceso) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + quando;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(forza, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durata);
    o.connect(g).connect(this.uscita);
    o.start(t);
    o.stop(t + durata + 0.05);
  }

  /** Passo fatto: due note brevi. */
  passo() {
    this._nota(660, 0.18, 0.12);
    this._nota(880, 0.25, 0.12, 0.09);
  }

  campanello() {
    this._nota(2093, 1.4, 0.22);
    this._nota(4186, 0.7, 0.06);
    this._nota(3136, 0.9, 0.05);
  }

  /** Arriva una comanda: il campanello del passe, due colpi. */
  comanda() {
    this._nota(1760, 0.5, 0.16);
    this._nota(1760, 0.7, 0.16, 0.16);
    this._nota(3520, 0.4, 0.04, 0.16);
    this.vibra(40);
  }

  /** La pizza posata sul cotto: un tonfo sordo e il primo sfrigolio. */
  posa() {
    this._schiocco(190, 0.12, 0.5);
    this._schiocco(5200, 0.35, 0.1, 0.03);
    this.vibra(25);
  }

  /** Il forno chiama: 'gira' due note che salgono, 'pronta' tre, 'brucia' due basse che insistono. */
  avviso(tipo) {
    if (tipo === 'gira') {
      this._nota(784, 0.16, 0.13);
      this._nota(988, 0.22, 0.13, 0.12);
      this.vibra([30, 60, 30]);
    } else if (tipo === 'pronta') {
      this._nota(784, 0.14, 0.14);
      this._nota(988, 0.14, 0.14, 0.11);
      this._nota(1319, 0.34, 0.14, 0.22);
      this.vibra([40, 50, 40, 50, 80]);
    } else if (tipo === 'brucia') {
      for (let i = 0; i < 3; i++) this._nota(330, 0.2, 0.2, i * 0.24);
      this.vibra([120, 80, 120, 80, 120]);
    }
  }

  /** La pizza è uscita: il campanello di sala. */
  sfornata() {
    this.campanello();
    this.vibra(60);
  }

  /** Il telefono che vibra, dove si può (Android): nel visore è l'unico tatto che c'è. */
  vibra(come) {
    try {
      if (this.acceso && navigator.vibrate) navigator.vibrate(come);
    } catch { /* niente vibrazione: pazienza */ }
  }

  ferma() {
    if (this.ctx) this.ctx.close().catch(() => {});
    this.acceso = false;
    this.ctx = null;
  }
}
