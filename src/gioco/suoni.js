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

  ferma() {
    if (this.ctx) this.ctx.close().catch(() => {});
    this.acceso = false;
    this.ctx = null;
  }
}
