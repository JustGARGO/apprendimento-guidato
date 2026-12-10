// B34: componenti da scaricare (dizionario, riconoscimento vocale, librerie della scheda video, voce per l'audio).
// Il download va in sottofondo: un riquadro in basso a sinistra mostra l'avanzamento mentre si continua a usare l'app.
import { h, avviso } from './util.js';
import { api } from './api.js';

const num = (x) => String(x).replace('.', ',');
let riquadro = null;
let timer = null;

export const leggi = () => api.get('/api/requisiti');

export async function scarica(ids) {
  const r = await api.post('/api/requisiti/scarica', { ids });
  segui();
  return r;
}

/** Avvia il controllo periodico e mostra il riquadro finché ci sono download in corso. */
export function segui() {
  clearInterval(timer);
  const giro = async () => {
    let r;
    try { r = await leggi(); } catch { return; }
    const attivi = r.componenti.filter((c) => ['attesa', 'scarico', 'errore'].includes(c.stato) || (c.stato === 'fatto' && c.progresso != null));
    if (!attivi.length) { chiudi(); clearInterval(timer); return; }
    disegna(r, attivi);
    if (!r.in_corso) { clearInterval(timer); }
  };
  giro();
  timer = setInterval(giro, 2000);
}

function chiudi() { riquadro?.remove(); riquadro = null; }

function disegna(r, attivi) {
  if (!riquadro) { riquadro = h('div.riquadro-download'); document.body.append(riquadro); }
  const finito = !r.in_corso;
  const errori = attivi.filter((c) => c.stato === 'errore');
  const tot = attivi.reduce((s, c) => s + c.gb, 0) || 1;
  const fatto = attivi.reduce((s, c) => s + c.gb * (c.stato === 'fatto' ? 1 : (c.progresso || 0)), 0);
  riquadro.innerHTML = '';
  riquadro.append(
    h('div.rd-testa', h('strong', finito ? (errori.length ? '⚠️ Download finiti, con qualche problema' : '✅ Fatto, tutto a posto!') : `📦 Scarico i componenti… ${Math.round((fatto / tot) * 100)}%`),
      h('button.rd-chiudi', { title: 'Nascondi (il download continua)', onclick: chiudi }, '✕')),
    h('div.barra', h('div', { style: { width: `${Math.round((fatto / tot) * 100)}%` } })),
    ...attivi.map((c) => h('div.rd-riga', h('span', c.stato === 'fatto' ? '✅' : c.stato === 'errore' ? '⚠️' : c.stato === 'attesa' ? '⏳' : '⬇️'), ' ',
      h('span', c.nome.replace(/^\S+\s/, '')), h('div.aiuto', c.stato === 'scarico' ? `${c.messaggio || ''} ${Math.round((c.progresso || 0) * 100)}%` : c.messaggio || ''))),
    ...(finito ? [] : [h('p.aiuto', 'Puoi continuare a usare l\'app: il download va avanti da solo.')]));
}

/** Blocco riutilizzabile (inizializzazione e Impostazioni): riepilogo, elenco spiegato e "Scarica tutto". */
export function bloccoRequisiti({ compatto = false } = {}) {
  const box = h('div.blocco-requisiti', 'Controllo il computer…');
  const aggiorna = async () => {
    let r;
    try { r = await leggi(); } catch (e) { box.textContent = `Non riesco a controllare: ${e.message}`; return; }
    box.innerHTML = '';
    const gpu = r.scheda_video;
    const consigliati = r.componenti.filter((c) => c.consigliato);
    const mancanti = consigliati.filter((c) => c.stato !== 'fatto');
    const scelti = new Set(mancanti.map((c) => c.id));
    const btnTutto = h('button.btn.btn-grande', { onclick: async () => {
      if (!scelti.size) return;
      await scarica([...scelti]); avviso('Download avviato: va avanti in sottofondo.'); aggiorna();
    } }, mancanti.length ? `⬇️ Scarica tutto (${num(r.da_scaricare_gb)} GB)` : '✅ Tutto a posto');
    btnTutto.disabled = !mancanti.length || r.in_corso;
    if (r.in_corso) btnTutto.textContent = '⏳ Download in corso…';
    const elenco = h('details.elenco-requisiti', h('summary', '📋 Vedi l\'elenco completo e perché servono'),
      ...r.componenti.map((c) => {
        const ck = h('input', { type: 'checkbox', checked: scelti.has(c.id), disabled: c.stato === 'fatto' || c.stato === 'scarico',
          onchange: (e) => { if (e.target.checked) scelti.add(c.id); else scelti.delete(c.id); } });
        return h(`label.requisito${c.stato === 'fatto' ? '.fatto' : ''}`, ck,
          h('div', h('strong', c.nome), ' ', h('span.aiuto', `${num(c.gb)} GB`),
            c.stato === 'fatto' ? h('span.badge.verde', { style: { marginLeft: '6px' } }, 'già presente')
              : c.consigliato ? h('span.badge.blu', { style: { marginLeft: '6px' } }, 'consigliato') : c.facoltativo ? h('span.badge.giallo', { style: { marginLeft: '6px' } }, 'facoltativo') : null,
            h('div.aiuto', c.perche)));
      }),
      h('button.btn', { onclick: async () => { if (!scelti.size) { avviso('Non hai scelto niente da scaricare'); return; } await scarica([...scelti]); aggiorna(); } }, '⬇️ Scarica quelli spuntati'));
    const vram = gpu.trovata
      ? h('p', `🖥️ Scheda video: ${gpu.nome} con ${num(gpu.vram_gb)} GB di memoria. ${gpu.vram_gb >= 4 ? 'Va bene per il riconoscimento vocale veloce.' : 'Poca memoria: uso il modello leggero.'}`)
      : h('div', h('p', '🖥️ Non trovo una scheda video NVIDIA. Se sai che ce l\'hai, dimmi quanta memoria ha (altrimenti salta pure: uso il modello leggero, che va bene lo stesso).'),
        h('select', { onchange: async (e) => { await api.put('/api/requisiti/vram', { vram_gb: e.target.value || null }); aggiorna(); } },
          [['', 'Non lo so / nessuna'], ['2', '2 GB'], ['4', '4 GB'], ['6', '6 GB'], ['8', '8 GB o più']].map(([v, t]) => h('option', { value: v }, t))));
    box.append(
      mancanti.length ? h('p', { style: { fontSize: '19px' } }, `Per far funzionare al meglio questo programma dobbiamo scaricare alcune cose: ${num(r.da_scaricare_gb)} GB in tutto (hai ${num(r.spazio_libero_gb)} GB liberi).`)
        : h('p', { style: { fontSize: '19px' } }, '✅ Ci sono già tutte le cose che servono.'),
      ...(compatto ? [] : [vram]),
      h('div.riga-bottoni', btnTutto), elenco);
  };
  aggiorna();
  return box;
}
