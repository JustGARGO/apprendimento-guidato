// Finestra "Definisci": cerca la parola e la salva nel vocabolario personale.
import { api } from './api.js';
import { h, modale, oggiISO } from './util.js';
import { stato, salva } from './stato.js';
import { generaPrompt, mostraPrompt } from './prompt.js';

export function salvaNelVocabolario(parola, ris, contesto = {}) {
  const chiave = (ris?.parola || parola).toLowerCase();
  const v = stato.vocabolario.parole;
  const def = ris?.trovata ? ris.definizioni?.[0] : null;
  const voce = v[chiave] || { parola: ris?.parola || parola, aggiunta: oggiISO(), volte: 0, box: 0, prossimoRipasso: oggiISO() };
  voce.volte += 1;
  voce.ultima = oggiISO();
  if (def) {
    voce.definizione = def.testo;
    voce.tipo = def.tipo || ris.tipo || null;
    voce.esempio = def.esempi?.[0] || voce.esempio || null;
    voce.sinonimi = ris.sinonimi || [];
    voce.fonte = ris.fonte;
  }
  if (contesto.frase) voce.frase = contesto.frase;
  if (contesto.corso) { voce.corso = contesto.corso; voce.lezione = contesto.lezione; }
  v[chiave] = voce;
  salva('vocabolario');
  return voce;
}

export async function mostraDefinizione(parola, contesto = {}) {
  parola = parola.trim().replace(/^[^\wÀ-ÿ]+|[^\wÀ-ÿ']+$/g, '');
  if (!parola) return;
  const corpo = h('div', h('p', 'Cerco…'));
  const m = modale([h('p.def-parola', parola), corpo], { larghezza: 620 });
  let ris = null;
  try {
    ris = contesto.definizioneLocale
      ? { trovata: true, parola, fonte: 'Spiegazione nel testo', definizioni: [{ testo: contesto.definizioneLocale }] }
      : await api.dizionario(parola, contesto.corso);
  } catch (e) { ris = { trovata: false }; }
  const voce = salvaNelVocabolario(parola, ris, contesto);
  corpo.innerHTML = '';
  if (ris.trovata) {
    if (ris.forma_di && ris.forma_di.toLowerCase() !== parola.toLowerCase()) corpo.append(h('p.aiuto', `Forma base: `, h('strong', ris.forma_di), ris.nota_forma ? ` (${ris.nota_forma})` : ''));
    if (ris.tipo) corpo.append(h('p.def-tipo', ris.tipo));
    corpo.append(h('ol.def-lista', ris.definizioni.slice(0, 4).map((d) => h('li', d.testo, (d.esempi || []).slice(0, 1).map((e) => h('div.def-esempio', `Es.: «${e}»`))))));
    if (ris.sinonimi?.length) corpo.append(h('p', h('strong', 'Parole simili: '), ris.sinonimi.slice(0, 6).join(', ')));
    if (ris.contrari?.length) corpo.append(h('p', h('strong', 'Contrario: '), ris.contrari.slice(0, 4).join(', ')));
    corpo.append(h('p.aiuto', `Fonte: ${ris.fonte}`));
  } else {
    corpo.append(h('p', 'Non ho trovato la definizione nel dizionario.'));
  }
  if (contesto.frase) corpo.append(h('p.aiuto', 'Nella frase: «', contesto.frase, '»'));
  corpo.append(h('p.aiuto', `📚 Salvata nel tuo vocabolario (cercata ${voce.volte} ${voce.volte === 1 ? 'volta' : 'volte'}).`));
  corpo.append(h('div.riga-bottoni',
    h('button.btn.btn-chiaro', {
      onclick: () => {
        if (!('speechSynthesis' in window)) return;
        speechSynthesis.cancel();
        const testo = `${parola}. ${ris.trovata ? ris.definizioni[0].testo : ''}`;
        const u = new SpeechSynthesisUtterance(testo); u.lang = 'it-IT'; speechSynthesis.speak(u);
      },
    }, '🔊 Ascolta'),
    h('button.btn', {
      onclick: async () => {
        const testo = await generaPrompt('definizione-parola', {
          parola, frase_contesto: contesto.frase || '', corso: contesto.corsoTitolo || '', lezione_numero: contesto.lezioneNumero ?? '',
          lezione_titolo: contesto.lezioneTitolo || '', definizione_trovata: ris.trovata ? ris.definizioni[0].testo : '',
        });
        m.chiudi();
        mostraPrompt(`Spiegami la parola «${parola}»`, testo);
      },
    }, '💬 Non è chiara? Copia prompt')));
}
