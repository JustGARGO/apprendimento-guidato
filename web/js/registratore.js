// Registrazione della voce: invia l'audio al server a pezzi da 1 secondo, il server trascrive mentre parli.
import { api } from './api.js';

const SR = 16000;
let attive = 0;
export const registrazioneInCorso = () => attive > 0;

export async function avviaRegistrazione({ onTesto = () => {}, onLivello = () => {}, onStato = () => {}, onLimite = () => {}, limiteSec = 180, info = {} } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const host = location.hostname;
    throw new Error(window.isSecureContext ? 'Il browser non permette di usare il microfono.'
      : `Il microfono funziona solo su questo computer (localhost) o con l'indirizzo https. Apri https://${host}:${(Number(location.port) || 47341) + 1} (vedi Impostazioni → Altri dispositivi).`);
  }
  const { id, whisper } = await api.post('/api/stt/nuova', info);
  if (whisper && whisper.stato === 'caricamento') onStato('Sto preparando la trascrizione (solo la prima volta può volerci un po\')… intanto parla pure.');
  if (whisper && (whisper.stato === 'errore' || whisper.stato === 'non installato')) onStato('⚠️ La trascrizione automatica non è disponibile: registro lo stesso, ma dovrai scrivere la risposta. ' + (whisper.dettagli || ''));

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    throw new Error('Non riesco ad usare il microfono: controlla che sia collegato e di aver dato il permesso al browser.');
  }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  await ctx.audioWorklet.addModule('js/pcm-worklet.js');
  const sorgente = ctx.createMediaStreamSource(stream);
  const nodo = new AudioWorkletNode(ctx, 'cattura-pcm');
  sorgente.connect(nodo);
  attive += 1;

  const rapporto = ctx.sampleRate / SR;
  let resto = new Float32Array(0);
  let uscita = [];          // campioni 16 kHz non ancora inviati
  let pos = 0;              // posizione frazionaria per il ricampionamento
  let chiuso = false;
  const inizio = Date.now();

  nodo.port.onmessage = (e) => {
    if (chiuso) return;
    const dati = e.data;
    // livello per l'indicatore
    let s = 0; for (let k = 0; k < dati.length; k++) s += dati[k] * dati[k];
    onLivello(Math.min(1, Math.sqrt(s / dati.length) * 6));
    // ricampionamento a 16 kHz (media sui campioni della finestra)
    const buf = new Float32Array(resto.length + dati.length);
    buf.set(resto); buf.set(dati, resto.length);
    while (pos + rapporto <= buf.length) {
      const a = Math.floor(pos), b = Math.floor(pos + rapporto);
      let somma = 0; for (let k = a; k < b; k++) somma += buf[k];
      uscita.push(somma / Math.max(1, b - a));
      pos += rapporto;
    }
    const consumati = Math.floor(pos);
    resto = buf.slice(consumati); pos -= consumati;
  };

  async function inviaPezzo() {
    if (!uscita.length) return;
    const pcm = new Int16Array(uscita.length);
    for (let k = 0; k < uscita.length; k++) pcm[k] = Math.max(-32768, Math.min(32767, Math.round(uscita[k] * 32767)));
    uscita = [];
    try { await fetch(`/api/stt/${id}/pezzo`, { method: 'POST', body: pcm.buffer }); } catch (e) { console.warn(e); }
  }

  let ultimoTesto = '';
  const intervalloInvio = setInterval(inviaPezzo, 1000);
  const intervalloStato = setInterval(async () => {
    try {
      const st = await api.get(`/api/stt/${id}`);
      const t = [st.testo, st.anteprima].filter(Boolean).join(' ');
      if (t !== ultimoTesto) { ultimoTesto = t; onTesto(t, false); }
    } catch (_) { /* niente */ }
    if ((Date.now() - inizio) / 1000 >= limiteSec) { onLimite(); }
  }, 1000);

  function chiudiAudio() {
    chiuso = true;
    clearInterval(intervalloInvio); clearInterval(intervalloStato);
    try { nodo.disconnect(); sorgente.disconnect(); } catch (_) { /* niente */ }
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
    attive = Math.max(0, attive - 1);
    onLivello(0);
  }

  return {
    id,
    secondi: () => (Date.now() - inizio) / 1000,
    async ferma() {
      if (chiuso) return ultimoTesto;
      chiudiAudio();
      await inviaPezzo();
      await api.post(`/api/stt/${id}/stop`);
      onStato('Sto finendo di trascrivere…');
      for (let k = 0; k < 240; k++) {
        const st = await api.get(`/api/stt/${id}`);
        if (st.finita) {
          onStato(st.errore ? '⚠️ ' + st.errore : '');
          onTesto(st.testo, true);
          return st.testo;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      onStato('La trascrizione sta impiegando troppo tempo.');
      return ultimoTesto;
    },
    annulla() { if (!chiuso) { chiudiAudio(); api.post(`/api/stt/${id}/stop`).catch(() => {}); } },
  };
}
