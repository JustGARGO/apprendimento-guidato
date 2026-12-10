// Chiamate al server locale.
import { enc } from './util.js';

async function richiesta(metodo, url, corpo, tipo = 'json') {
  const opz = { method: metodo, headers: {} };
  if (corpo !== undefined) {
    if (corpo instanceof ArrayBuffer || ArrayBuffer.isView(corpo) || corpo instanceof Blob) opz.body = corpo;
    else { opz.body = JSON.stringify(corpo); opz.headers['Content-Type'] = 'application/json'; }
  }
  const r = await fetch(url, opz);
  if (!r.ok) {
    let msg = `${r.status}`;
    try { const j = await r.json(); msg = j.detail || msg; } catch (_) { /* niente */ }
    throw new Error(msg);
  }
  if (tipo === 'testo') return r.text();
  return r.json();
}

export const api = {
  get: (u) => richiesta('GET', u),
  testo: (u) => richiesta('GET', u, undefined, 'testo'),
  post: (u, c) => richiesta('POST', u, c ?? {}),
  put: (u, c) => richiesta('PUT', u, c),
  corsi: () => richiesta('GET', '/api/corsi'),
  corso: (cid) => richiesta('GET', `/api/corsi/${enc(cid)}`),
  lezione: (cid, lid) => richiesta('GET', `/api/corsi/${enc(cid)}/lezioni/${enc(lid)}`),
  audio: (cid, lid, motore = '') => richiesta('GET', `/api/corsi/${enc(cid)}/lezioni/${enc(lid)}/audio${motore ? `?motore=${enc(motore)}` : ''}`),
  domande: (cid) => richiesta('GET', `/api/corsi/${enc(cid)}/domande`),
  dizionario: (parola, corso) => richiesta('GET', `/api/dizionario?parola=${enc(parola)}${corso ? `&corso=${enc(corso)}` : ''}`),
  prompt: (nome) => richiesta('GET', `/api/prompts/${enc(nome)}`, undefined, 'testo'),
  sistema: () => richiesta('GET', '/api/sistema'),
  urlCorso: (cid, percorso) => `/corsi/${enc(cid)}/${percorso.split('/').map(enc).join('/')}`,
  urlPdf: (cid, file, pagina, larghezza = 1000) => `/api/corsi/${enc(cid)}/pdf-pagina?file=${enc(file)}&pagina=${pagina}&larghezza=${larghezza}`,
  pdfInfo: (cid, file) => richiesta('GET', `/api/corsi/${enc(cid)}/pdf-info?file=${enc(file)}`),
};
