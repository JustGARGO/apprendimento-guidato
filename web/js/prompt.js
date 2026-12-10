// Generazione dei prompt da copiare in un LLM (modelli nella cartella prompts/).
import { api } from './api.js';
import { h, copia, modale, avviso } from './util.js';

const cache = {};

export async function generaPrompt(nome, valori) {
  if (!cache[nome]) cache[nome] = await api.prompt(nome);
  setTimeout(() => { delete cache[nome]; }, 30000); // i file possono essere modificati: li rileggo ogni tanto
  return cache[nome].replace(/\{\{(\w+)\}\}/g, (_, k) => {
    const v = valori[k];
    return v === undefined || v === null || v === '' ? '(non disponibile)' : String(v);
  }).trim();
}

/** Contesto comune (corso, lezione, indice) per i prompt. */
export function contestoLezione(corso, lezione) {
  return {
    corso: corso.titolo,
    universita: corso.meta?.universita || 'università italiana',
    corso_di_laurea: corso.meta?.corso_di_laurea || 'corso di laurea non indicato',
    lezione_numero: lezione.numero ?? '',
    lezione_titolo: lezione.titolo,
    indice: (lezione.indice || []).map((p) => `${lezione.numero != null ? lezione.numero + '.' : ''}${p.numero}. ${p.titolo}`).join('\n'),
  };
}

/** Testo leggibile di un elemento (senza pulsanti e campi). */
export function testoDi(el) {
  if (!el) return '';
  const c = el.cloneNode(true);
  c.querySelectorAll('button, textarea, input, .q-azioni, .q-live, .avviso-risposta, .domande-box, sup.slide, sup.mappa, .non-prompt').forEach((x) => x.remove());
  c.querySelectorAll('.etichetta').forEach((x) => { x.textContent = `\n${x.textContent.toUpperCase()}: `; });
  c.querySelectorAll('figure').forEach((f) => { const cap = f.querySelector('figcaption'); f.replaceWith(`[Immagine: ${cap ? cap.textContent : f.querySelector('img')?.alt || ''}]`); });
  c.querySelectorAll('li').forEach((li) => li.prepend('- '));
  c.querySelectorAll('p, li, h1, h2, h3, h4, div, tr').forEach((x) => x.append('\n'));
  return c.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').replace(/\n /g, '\n').trim();
}

/** Finestra con il prompt in un riquadro piccolo e il pulsante Copia. */
export function mostraPrompt(titolo, testo, spiegazione) {
  const ta = h('textarea.prompt-box', { readOnly: true });
  ta.value = testo;
  const ok = h('span.aiuto');
  const btn = h('button.btn.btn-grande', {
    onclick: async () => {
      const riuscito = await copia(testo);
      ok.textContent = riuscito ? '✅ Copiato! Ora incollalo nella chat dell\'intelligenza artificiale (Ctrl+V).' : 'Non riesco a copiare: seleziona il testo nel riquadro e copialo a mano.';
      if (riuscito) { btn.textContent = '✓ Copiato'; avviso('Prompt copiato ✓'); }
    },
  }, '📋 Copia');
  modale([
    h('h2', titolo),
    h('p.aiuto', spiegazione || 'Copia il testo e incollalo in un\'intelligenza artificiale (ChatGPT, Claude, Gemini, NotebookLM…).'),
    ta,
    h('div.riga-bottoni', { style: { marginTop: '12px' } }, btn, ok),
    h('div.riga-bottoni', { style: { marginTop: '10px' } },
      ['https://claude.ai/new', 'https://chatgpt.com/', 'https://gemini.google.com/app', 'https://notebooklm.google.com/'].map((u) =>
        h('a.btn.btn-chiaro.btn-piccolo', { href: u, target: '_blank', rel: 'noopener' }, new URL(u).hostname.replace('www.', '')))),
  ]);
  btn.focus();
}
