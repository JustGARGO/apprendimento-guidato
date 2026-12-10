// Lettura ad alta voce frase per frase.
// Motore 1: audio pre-generato (voce clonata) da audio/<lezione>/manifest.json
// Motore 2: voce del browser (speechSynthesis), sempre disponibile come riserva.

const attesa = (ms, token, lettore) => new Promise((ok) => {
  if (ms <= 0) return ok();
  const t = setTimeout(ok, ms);
  lettore._annulla.push(() => { clearTimeout(t); ok(); });
});

export function vociItaliane() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang && v.lang.toLowerCase().startsWith('it'));
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => {};

function sceltaVoce(nome) {
  const voci = vociItaliane();
  return voci.find((v) => v.name === nome)
    || voci.find((v) => /natural|online/i.test(v.name))
    || voci.find((v) => /google/i.test(v.name))
    || voci[0] || null;
}

/** Normalizzazione per la voce del browser (abbreviazioni comuni). */
export function perVoce(t) {
  return t.replace(/\bes\.\s/g, 'per esempio ').replace(/\becc\.?/g, 'eccetera').replace(/\bcfr\.\s/g, 'confronta ')
    .replace(/\bpag\.\s/g, 'pagina ').replace(/\bcap\.\s/g, 'capitolo ').replace(/→/g, ', quindi, ').replace(/[–—]/g, ', ');
}

/** Velocità reale dell'audio registrato quando il lettore mostra 1× (B23). La voce del computer non cambia. */
export const BASE_AUDIO = 1.3;

export class Lettore {
  /** @param {() => object} impostazioni funzione che restituisce le impostazioni voce correnti */
  constructor(impostazioni) {
    this._imp = impostazioni;
    this.coda = [];
    this.indice = -1;
    this.stato = 'fermo';
    this.segmenti = {};
    this.manifest = null;
    this.baseAudio = '';
    this.audio = new Audio();
    this.audio.preservesPitch = true;
    this._token = 0;
    this._annulla = [];
    this.motore = '';
    this.onCambio = null;
    this.seguiLettura = false;
  }

  get imp() { return this._imp(); }
  /** B23: l'audio registrato è generato lento (0,7×); il "1×" mostrato all'utente corrisponde a 1,3× reale. */
  _rateAudio() { return Math.min(4, Math.max(0.25, this.imp.velocita * (this._molt || 1) * BASE_AUDIO)); }
  set impostazioni(_) { if (this.audio) { this.audio.playbackRate = this._rateAudio(); this.audio.volume = this._volume(); } }
  _volume() { const v = Number(this.imp.volume ?? 1); return Math.min(1, Math.max(0, Number.isFinite(v) ? v : 1)); }

  carica(contenitore, { segmenti = {}, manifest = null, baseAudio = '' } = {}) {
    this.stop();
    this.contenitore = contenitore;
    this.segmenti = segmenti;
    this.manifest = manifest && manifest.segmenti ? manifest : null;
    this.baseAudio = baseAudio;
    this.aggiornaCoda();
  }

  /** TEMPORANEO (beta test): cambia la versione dell'audio registrato (Chatterbox / Qwen / nessuna). */
  cambiaAudio(manifest, baseAudio, etichetta = 'voce registrata') {
    const riprendi = this.stato === 'legge' ? this.indice : -1;
    if (riprendi >= 0) this._interrompi();
    this.manifest = manifest && manifest.segmenti && Object.keys(manifest.segmenti).length ? manifest : null;
    this.baseAudio = baseAudio;
    this.etichettaAudio = etichetta;
    this.motore = '';
    if (riprendi >= 0) this.play(riprendi);
  }

  aggiornaCoda() {
    this.coda = [...this.contenitore.querySelectorAll('.seg')].filter((el) => !el.closest('.non-leggere'));
  }

  indiceDi(el) { return this.coda.indexOf(el); }
  bloccoDi(i) { const el = this.coda[i]; return el ? (el.closest('[data-blocco]')?.dataset.blocco || '') : ''; }

  _cambia() { if (this.onCambio) this.onCambio(this.stato, this.indice, this.coda[this.indice]); }

  _evidenzia(i) {
    this.contenitore?.querySelectorAll('.seg.in-lettura').forEach((e) => e.classList.remove('in-lettura'));
    const el = this.coda[i];
    if (!el) return;
    el.classList.add('in-lettura');
    if (this.seguiLettura) {
      // B44: a un nuovo paragrafo il titolo va in cima; dentro il paragrafo la riga letta va a circa 2/5 dall'alto
      const blocco = el.closest('[data-blocco]');
      const nuovoBlocco = i === 0 || this.bloccoDi(i - 1) !== this.bloccoDi(i);
      if (nuovoBlocco && blocco && el.closest('h1, h2')) {
        blocco.scrollIntoView({ block: 'start', behavior: 'smooth' }); // rispetta scroll-margin-top (barra in alto)
        return;
      }
      const r = el.getBoundingClientRect();
      const h = window.innerHeight;
      const fondo = document.querySelector('.barra-voce')?.getBoundingClientRect().top ?? h - 110;
      if (r.top < 140 || r.bottom > fondo - 16) window.scrollBy({ top: r.top - h * 0.4, behavior: 'smooth' });
    }
  }

  _interrompi() {
    this._token += 1;
    const a = this._annulla; this._annulla = [];
    a.forEach((f) => { try { f(); } catch (_) { /* niente */ } });
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.audio.pause();
  }

  play(da = null) {
    if (da === null) da = this.indice >= 0 ? this.indice : 0;
    if (typeof da !== 'number') da = Math.max(0, this.indiceDi(da));
    this._interrompi();
    this.indice = da;
    this.stato = 'legge';
    this._cambia();
    this._ciclo(this._token);
  }
  pausa() { if (this.stato !== 'legge') return; this._interrompi(); this.stato = 'pausa'; this._cambia(); }
  alterna() { if (this.stato === 'legge') this.pausa(); else this.play(); }
  stop() {
    this._interrompi();
    this.stato = 'fermo';
    this.contenitore?.querySelectorAll('.seg.in-lettura').forEach((e) => e.classList.remove('in-lettura'));
    this._cambia();
  }
  frase(delta) {
    const n = Math.min(this.coda.length - 1, Math.max(0, (this.indice < 0 ? 0 : this.indice) + delta));
    if (this.stato === 'legge') this.play(n); else { this.indice = n; this._evidenzia(n); this._cambia(); }
  }
  paragrafo(delta) {
    let i = this.indice < 0 ? 0 : this.indice;
    const b0 = this.bloccoDi(i);
    if (delta > 0) { while (i < this.coda.length - 1 && this.bloccoDi(i) === b0) i++; }
    else {
      // inizio del blocco corrente; se già all'inizio, inizio del precedente
      let inizio = i; while (inizio > 0 && this.bloccoDi(inizio - 1) === b0) inizio--;
      if (inizio === i && i > 0) { i = inizio - 1; const b1 = this.bloccoDi(i); while (i > 0 && this.bloccoDi(i - 1) === b1) i--; }
      else i = inizio;
    }
    if (this.stato === 'legge') this.play(i); else { this.indice = i; this._evidenzia(i); this._cambia(); }
  }

  async _ciclo(token) {
    while (token === this._token && this.indice < this.coda.length) {
      const i = this.indice;
      this._evidenzia(i);
      this._cambia();
      try { await this._leggi(i, token); } catch (e) { console.warn('Lettura', e); }
      if (token !== this._token) return;
      const prossimo = i + 1;
      if (prossimo >= this.coda.length) break;
      // B7: finite le domande di un paragrafo la voce si ferma, per lasciare il tempo di rispondere.
      // ▶ riparte dalla frase successiva (il paragrafo dopo).
      const box = this.coda[i].closest('.domande-box');
      if (box && this.imp.fermaDopoDomande !== false && !box.contains(this.coda[prossimo])) {
        this.indice = prossimo;
        this.stato = 'pausa';
        this._evidenzia(-1);
        this._cambia();
        if (this.onFermataDomande) this.onFermataDomande(box);
        return;
      }
      const pausa = this.bloccoDi(prossimo) !== this.bloccoDi(i) ? this.imp.pausaParagrafo : this.imp.pausaPunto;
      const extra = this.manifest?.segmenti?.[this.coda[i].dataset.seg]?.pausa_dopo || 0; // regia vocale
      await attesa((pausa + extra) / Math.max(0.5, this.imp.velocita), token, this);
      if (token !== this._token) return;
      this.indice = prossimo;
    }
    if (token === this._token) { this.stato = 'fermo'; this.indice = -1; this._evidenzia(-1); this._cambia(); }
  }

  async _leggi(i, token) {
    const el = this.coda[i];
    const id = el.dataset.seg;
    const info = this.segmenti[id];
    const testo = (info && info.testo) || el.textContent.trim();
    const m = this.manifest?.segmenti?.[id];
    if (m && (!m.hash || !info || m.hash === info.hash) && this.imp.motore !== 'browser') {
      const et = this.etichettaAudio || 'voce registrata';
      if (this.motore !== et) { this.motore = et; this._cambia(); }
      this._molt = m.velocita || 1; // regia vocale: frase importante = un po' più lenta
      const parti = m.parti || [{ file: m.file }];
      for (let k = 0; k < parti.length; k++) {
        if (token !== this._token) return;
        await this._suona(this.baseAudio + parti[k].file, token);
        if (k < parti.length - 1 && this.imp.pausaVirgolaAttiva) await attesa(this.imp.pausaVirgola / this.imp.velocita, token, this);
      }
      return;
    }
    if (this.motore !== 'voce del computer') { this.motore = 'voce del computer'; this._cambia(); }
    // pausa alla virgola disattivata: la frase si legge intera (ogni pezzo separato aggiunge il tempo di avvio della voce)
    const clausole = this.imp.pausaVirgolaAttiva ? perVoce(testo).split(/(?<=[,;:])\s+/).filter((x) => x.trim()) : [perVoce(testo)];
    for (let k = 0; k < clausole.length; k++) {
      if (token !== this._token) return;
      await this._parla(clausole[k], token);
      if (k < clausole.length - 1 && this.imp.pausaVirgolaAttiva) await attesa(this.imp.pausaVirgola / this.imp.velocita, token, this);
    }
  }

  _suona(url, token) {
    return new Promise((ok) => {
      const a = this.audio;
      const fine = () => { a.onended = null; a.onerror = null; ok(); };
      a.onended = fine; a.onerror = fine;
      this._annulla.push(fine);
      a.src = url;
      a.playbackRate = this._rateAudio();
      a.volume = this._volume();
      a.play().catch(fine);
    });
  }

  _parla(testo, token) {
    return new Promise((ok) => {
      if (!('speechSynthesis' in window)) return ok();
      const u = new SpeechSynthesisUtterance(testo);
      u.lang = 'it-IT';
      const v = sceltaVoce(this.imp.voceBrowser);
      if (v) u.voice = v;
      u.rate = Math.min(3, Math.max(0.3, this.imp.velocita));
      u.volume = this._volume();
      let finito = false;
      const fine = () => { if (!finito) { finito = true; ok(); } };
      u.onend = fine; u.onerror = fine;
      this._annulla.push(fine);
      // sicurezza: Chrome a volte non chiama onend
      const stima = 2000 + (testo.length * 90) / u.rate;
      setTimeout(() => { if (!finito && token === this._token && !speechSynthesis.speaking) fine(); }, stima);
      speechSynthesis.speak(u);
    });
  }
}
