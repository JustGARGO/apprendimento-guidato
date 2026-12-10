// Vocabolario personale: parole cercate con "Definisci", con ripasso a schede (sistema Leitner).
import { h, oggiISO, aggiungiGiorni, dataLunga, conferma, avviso, esc } from '../util.js';
import { stato, salva, gen } from '../stato.js';
import { mostraDefinizione } from '../definizione.js';

const BOX = [1, 2, 4, 8, 16, 32]; // giorni fino al prossimo ripasso per ogni scatola

export async function mostra(vista) {
  const V = stato.vocabolario.parole;
  let filtro = '';
  let ordine = 'recenti';
  const lista = h('div');
  const contRipasso = h('div');

  const daRipassare = () => Object.values(V).filter((v) => (v.prossimoRipasso || oggiISO()) <= oggiISO());

  const disegnaLista = () => {
    lista.innerHTML = '';
    let voci = Object.entries(V).filter(([k, v]) => !filtro || k.includes(filtro) || (v.definizione || '').toLowerCase().includes(filtro));
    voci.sort(ordine === 'alfabetico' ? ([a], [b]) => a.localeCompare(b, 'it')
      : ordine === 'volte' ? ([, a], [, b]) => b.volte - a.volte
        : ([, a], [, b]) => String(b.ultima || b.aggiunta).localeCompare(String(a.ultima || a.aggiunta)));
    if (!voci.length) {
      lista.append(h('p.vuoto', Object.keys(V).length ? 'Nessuna parola trovata.' : 'Il tuo vocabolario è vuoto. Mentre leggi una lezione, seleziona una parola che non conosci e premi "Definisci" (o il tasto D): finirà qui.'));
      return;
    }
    lista.append(h('div.voci-vocabolario', voci.map(([k, v]) => h('div.scheda.voce-vocab',
      h('div.riga-bottoni', { style: { justifyContent: 'space-between' } },
        h('h3', { style: { margin: 0 } }, v.parola, v.tipo ? h('span.aiuto', { style: { marginLeft: '8px', fontWeight: 400 } }, v.tipo) : null),
        h('div.riga-bottoni',
          h('span.badge', `cercata ${v.volte}×`),
          h('span.badge.verde', `🗃 ${(v.box || 0) + 1}/${BOX.length}`),
          h('button.btn.btn-chiaro.btn-piccolo', { title: 'Cerca di nuovo', onclick: () => mostraDefinizione(v.parola, { frase: v.frase, corso: v.corso, lezione: v.lezione }).then(() => setTimeout(disegnaLista, 500)) }, '🔎'),
          h('button.btn.btn-chiaro.btn-piccolo', { title: 'Elimina', onclick: async () => { if (await conferma(`Togliere "${v.parola}" dal vocabolario?`)) { delete V[k]; salva('vocabolario'); disegna(); } } }, '🗑'))),
      v.definizione ? h('p', { style: { margin: '6px 0' } }, v.definizione) : h('p.aiuto', 'Definizione non trovata nel dizionario.'),
      v.esempio ? h('p.aiuto', `Es.: «${v.esempio}»`) : null,
      v.frase ? h('p.aiuto', `Dove l'hai trovata: «${v.frase}»`) : null,
      h('p.aiuto', `Aggiunta il ${dataLunga(v.aggiunta)}`)))));
  };

  const disegnaRipasso = () => {
    contRipasso.innerHTML = '';
    const n = daRipassare().length;
    contRipasso.append(h('div.scheda',
      h('h2', '🃏 Ripassa le parole'),
      n ? h('p', `Oggi ci sono ${n} ${n === 1 ? 'parola' : 'parole'} da ripassare.`) : h('p', 'Per oggi hai ripassato tutte le parole. 🌟'),
      h('div.riga-bottoni', n ? h('button.btn', { onclick: () => avviaSchede(daRipassare()) }, '▶ Inizia') : null,
        Object.keys(V).length ? h('button.btn.btn-chiaro', { onclick: () => avviaSchede(Object.values(V)) }, 'Ripassa tutte') : null),
      h('p.aiuto', 'Vedi la parola, provi a dire cosa vuol dire, poi giri la scheda. Se la sapevi, la rivedrai tra più giorni; se no, domani.')));
  };

  function avviaSchede(voci) {
    voci = voci.slice().sort(() => Math.random() - 0.5);
    let i = 0;
    const box = h('div');
    contRipasso.innerHTML = '';
    contRipasso.append(box);
    const prossima = () => {
      box.innerHTML = '';
      if (i >= voci.length) {
        box.append(h('div.scheda.vuoto', h('div', { style: { fontSize: '44px' } }, '🎉'), h('p', `Finito! ${gen('Bravissima', 'Bravissimo', 'Ottimo lavoro')}.`), h('button.btn', { onclick: disegna }, 'Torna al vocabolario')));
        return;
      }
      const v = voci[i];
      const retro = h('div.nascosto',
        h('p', { style: { fontSize: '20px' } }, v.definizione || '(nessuna definizione salvata)'),
        v.esempio ? h('p.aiuto', `Es.: «${v.esempio}»`) : null,
        v.frase ? h('p.aiuto', `Nel corso: «${v.frase}»`) : null,
        h('div.esiti',
          h('button.btn.btn-verde', { onclick: () => esito(true) }, '😀 La sapevo'),
          h('button.btn.btn-rosso', { onclick: () => esito(false) }, '😕 Non la sapevo')));
      const gira = h('button.btn.btn-grande', { onclick: () => { retro.classList.remove('nascosto'); gira.remove(); } }, '🔄 Gira la scheda');
      const esito = (ok) => {
        v.box = ok ? Math.min(BOX.length - 1, (v.box || 0) + 1) : 0;
        v.prossimoRipasso = aggiungiGiorni(oggiISO(), BOX[v.box]);
        v.ripassi = (v.ripassi || 0) + 1;
        salva('vocabolario');
        i += 1; prossima();
      };
      box.append(h('div.scheda.carta-ripasso', { style: { textAlign: 'center' } },
        h('p.aiuto', `Parola ${i + 1} di ${voci.length}`),
        h('div', { style: { fontSize: '40px', fontWeight: 700, margin: '20px 0' } }, v.parola),
        h('p.aiuto', 'Cosa vuol dire? Prova a dirlo ad alta voce, con parole tue.'),
        gira, retro,
        h('div', { style: { marginTop: '14px' } }, h('button.btn.btn-chiaro.btn-piccolo', { onclick: disegna }, 'Interrompi'))));
    };
    prossima();
  }

  const esporta = () => {
    const righe = Object.values(V).sort((a, b) => a.parola.localeCompare(b.parola, 'it'))
      .map((v) => `| ${v.parola} | ${(v.definizione || '').replace(/\|/g, '/')} | ${v.volte} |`);
    const testo = `# Il mio vocabolario\n\n| Parola | Significato | Volte cercata |\n|---|---|---|\n${righe.join('\n')}\n`;
    const a = h('a', { href: URL.createObjectURL(new Blob([testo], { type: 'text/markdown' })), download: 'vocabolario.md' });
    document.body.append(a); a.click(); a.remove();
    avviso('Vocabolario esportato');
  };

  const cerca = h('input', { type: 'search', placeholder: '🔎 Cerca una parola…', style: { flex: 1 }, oninput: (e) => { filtro = e.target.value.trim().toLowerCase(); disegnaLista(); } });
  const nuova = h('input', { type: 'text', placeholder: 'Cerca una parola nuova nel dizionario', style: { flex: 1 } });
  const cercaNuova = () => { const p = nuova.value.trim(); if (p) { mostraDefinizione(p).then(() => setTimeout(disegna, 800)); nuova.value = ''; } };
  nuova.addEventListener('keydown', (e) => { if (e.key === 'Enter') cercaNuova(); });

  function disegna() {
    disegnaRipasso();
    disegnaLista();
  }

  vista.append(h('div.pagina-stretta',
    h('div.titolo-pagina', h('a.indietro', { href: '#/' }, h('span.freccia', '←'), 'Home'), h('h1', `📚 Il mio vocabolario (${Object.keys(V).length})`)),
    contRipasso,
    h('div.scheda', h('div.riga-bottoni', nuova, h('button.btn', { onclick: cercaNuova }, 'Definisci'))),
    h('div.riga-bottoni', { style: { margin: '14px 0' } }, cerca,
      h('select', { onchange: (e) => { ordine = e.target.value; disegnaLista(); } },
        h('option', { value: 'recenti' }, 'Più recenti'), h('option', { value: 'alfabetico' }, 'A → Z'), h('option', { value: 'volte' }, 'Più cercate')),
      h('button.btn.btn-chiaro', { onclick: esporta }, '⬇ Esporta')),
    lista));
  disegna();
  void esc;
}
