// B27–B29: procedura guidata per aggiungere un corso (nome → file delle lezioni) o solo delle lezioni a un corso.
import { h, enc, avviso } from '../util.js';
import { api } from '../api.js';

const FORMATI = 'PDF delle slide, mappe concettuali, trascrizioni (zip, txt, docx), audio o video della lezione. '
  + 'Gli archivi .zip (e .rar/.7z, se c\'è 7-Zip) vengono estratti da soli.';

const mb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/** Numero della lezione dal nome del file o della cartella: "Lezione 3", "lez_03", "L3", "03 - ...". */
export function numeroDaNome(percorso) {
  const t = percorso.replace(/\.[a-z0-9]{1,5}$/i, '');
  const m = t.match(/(?:lezione|lez|lesson|^l|[\s_/-]l)[\s._-]*0*(\d{1,3})(?!\d)/i) || t.match(/(?:^|[\s_/(-])0*(\d{1,3})(?=[\s_.)-]|$)/);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 300 ? n : 0;
}

/** Legge i file trascinati, anche dentro le cartelle. */
async function fileDaTrascinamento(dt) {
  const out = [];
  const leggi = (entry, base) => new Promise((ok) => {
    if (entry.isFile) entry.file((f) => { out.push({ file: f, percorso: base + f.name }); ok(); }, () => ok());
    else if (entry.isDirectory) {
      const r = entry.createReader(); const tutte = [];
      const giro = () => r.readEntries(async (es) => {
        if (!es.length) { for (const e of tutte) await leggi(e, `${base}${entry.name}/`); ok(); } else { tutte.push(...es); giro(); }
      }, () => ok());
      giro();
    } else ok();
  });
  const entries = [...(dt.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length) { for (const e of entries) await leggi(e, ''); } else for (const f of dt.files || []) out.push({ file: f, percorso: f.name });
  return out;
}

function carica(cid, lezione, voce, onProgresso, pronta = false) {
  return new Promise((ok, ko) => {
    const x = new XMLHttpRequest();
    x.open('PUT', `/api/corsi/${enc(cid)}/materiali?lezione=${lezione}&nome=${enc(voce.percorso)}${pronta ? '&pronta=1' : ''}`);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgresso(e.loaded / e.total); };
    x.onload = () => (x.status < 300 ? ok(JSON.parse(x.responseText)) : ko(new Error(x.responseText || x.status)));
    x.onerror = () => ko(new Error('connessione'));
    x.send(voce.file);
  });
}

export async function mostra(vista, { cid } = {}) {
  let idCorso = cid ? decodeURIComponent(cid) : null;
  let corso = idCorso ? await api.corso(idCorso) : null;
  const box = h('div.wizard');
  vista.append(h('div.titolo-pagina',
    h('a.indietro', { href: idCorso ? `#/corso/${enc(idCorso)}` : '#/corsi' }, h('span.freccia', '←'), idCorso ? 'Corso' : 'Corsi'),
    h('h1', idCorso ? `Aggiungi lezioni: ${corso.titolo}` : 'Aggiungi un corso')), box);

  const passi = idCorso ? ['tipo', 'file', 'fatto'] : ['nome', 'tipo', 'file', 'fatto'];
  let passo = 0;
  let tipo = 'grezzi'; // B42: 'pronte' | 'grezzi' | 'vuoto'
  let caricati = 0;
  const vai = (n) => { passo = n; disegna(); window.scrollTo(0, 0); };
  const testa = (titolo, sotto) => [h('div.passi', passi.map((_, k) => h(`span${k <= passo ? '.fatto' : ''}`))), h('h2', titolo), sotto ? h('p', { style: { fontSize: '19px' } }, sotto) : null];

  function passoNome() {
    const inp = h('input', { type: 'text', placeholder: 'Per esempio: Psicologia dello sviluppo', style: { width: '100%', fontSize: '20px' } });
    const crea = async () => {
      const titolo = inp.value.trim();
      if (!titolo) { avviso('Scrivi il nome del corso'); inp.focus(); return; }
      try {
        const r = await api.post('/api/corsi', { titolo });
        idCorso = r.id; corso = await api.corso(idCorso);
        vai(1);
      } catch (e) { avviso(`Non riesco a creare il corso: ${e.message}`); }
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') crea(); });
    setTimeout(() => inp.focus(), 50);
    return [...testa('Come si chiama il corso?', 'Lo puoi cambiare anche dopo, dalla pagina del corso.'),
      h('div.scheda', inp),
      h('div.riga-bottoni', { style: { justifyContent: 'flex-end', marginTop: '20px' } }, h('button.btn.btn-grande', { onclick: crea }, 'Crea il corso →'))];
  }

  function passoTipo() {
    const opz = [
      ['grezzi', '📦 Ho i materiali del corso', 'Slide, trascrizioni, audio, video, libri… Li copio nel corso; poi l\'app crea il prompt per far scrivere le lezioni da un\'intelligenza artificiale, con lo stile scelto per te.'],
      ['pronte', '📗 Ho le lezioni già pronte', 'File di lezione già scritti nel formato dell\'app (.md). Diventano subito lezioni da studiare.'],
      ...(cid ? [] : [['vuoto', '🗂 Per ora creo il corso vuoto', 'Lo riempi dopo, quando hai i materiali: dalla pagina del corso c\'è "Aggiungi lezione".']]),
    ];
    return [...testa(cid ? 'Che cosa vuoi aggiungere?' : 'Come vuoi riempire il corso?'),
      h('div.scenari', opz.map(([v, nome, nota]) => h('div.scenario', { style: { cursor: 'pointer' }, onclick: () => { tipo = v; vai(v === 'vuoto' ? passi.indexOf('fatto') : passi.indexOf('file')); } },
        h('h3', nome), h('p', nota), h('button.btn', 'Scegli'))))];
  }

  function passoFile() {
    const scelti = [];   // {file, percorso, lezione}
    const elenco = h('div.elenco-file');
    const giaPresenti = h('p.aiuto');
    let prossimo = 1;
    api.get(`/api/corsi/${enc(idCorso)}/materiali`).then((m) => {
      if (m.lezioni.length) giaPresenti.textContent = `Già nel corso: materiali di ${m.lezioni.length} ${m.lezioni.length === 1 ? 'lezione' : 'lezioni'} (${m.lezioni.map((l) => l.numero).join(', ')}).`;
      prossimo = Math.max(0, ...m.lezioni.map((l) => l.numero)) + 1;
    }).catch(() => {});
    const btnCopia = h('button.btn.btn-grande', { disabled: true, onclick: () => copia() }, 'Copia nel corso');
    const aggiungiFile = (lista) => {
      for (const v of lista) {
        if (scelti.some((x) => x.percorso === v.percorso && x.file.size === v.file.size)) continue;
        scelti.push({ ...v, lezione: numeroDaNome(v.percorso) || prossimo });
      }
      disegnaElenco();
    };
    const disegnaElenco = () => {
      elenco.innerHTML = '';
      btnCopia.disabled = !scelti.length;
      if (!scelti.length) return;
      const tot = scelti.reduce((s, x) => s + x.file.size, 0);
      elenco.append(h('p', h('strong', `${scelti.length} file scelti`), ` (${mb(tot)}). Controlla il numero della lezione di ogni file: l'ho letto dal nome, se è sbagliato correggilo.`),
        h('table.tabella-file', h('tr', h('th', 'Lezione'), h('th', 'File'), h('th', 'Grandezza'), h('th', '')),
          scelti.map((x, i) => h('tr',
            h('td', h('input', { type: 'number', min: 1, max: 300, value: x.lezione, style: { width: '72px' }, onchange: (e) => { x.lezione = Math.max(1, Number(e.target.value) || 1); } })),
            h('td', x.percorso), h('td', mb(x.file.size)),
            h('td', h('button.btn.btn-chiaro.btn-piccolo', { title: 'Togli', onclick: () => { scelti.splice(i, 1); disegnaElenco(); } }, '✕'))))));
    };
    const input = h('input', { type: 'file', multiple: true, style: { display: 'none' }, onchange: (e) => { aggiungiFile([...e.target.files].map((f) => ({ file: f, percorso: f.name }))); e.target.value = ''; } });
    const zona = h('div.zona-file', { onclick: () => input.click() },
      h('div', { style: { fontSize: '54px' } }, '📥'),
      h('p', { style: { fontSize: '20px', margin: '6px 0' } }, h('strong', 'Trascina qui i file delle lezioni')),
      h('p', 'oppure clicca per sceglierli con Esplora file (puoi sceglierne tanti insieme, anche intere cartelle trascinandole).'));
    zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('sopra'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('sopra'));
    zona.addEventListener('drop', async (e) => { e.preventDefault(); zona.classList.remove('sopra'); aggiungiFile(await fileDaTrascinamento(e.dataTransfer)); });

    const stato = h('div');
    async function copia() {
      btnCopia.disabled = true;
      const totByte = scelti.reduce((s, x) => s + x.file.size, 0) || 1;
      let fatti = 0;
      const barra = h('div', { style: { width: '0%' } });
      const riga = h('p.aiuto');
      stato.innerHTML = '';
      stato.append(h('div.barra', barra), riga);
      const problemi = [];
      for (const x of scelti) {
        riga.textContent = `Copio ${x.percorso}…`;
        try {
          const r = await carica(idCorso, x.lezione, x, (q) => { barra.style.width = `${Math.round(((fatti + q * x.file.size) / totByte) * 100)}%`; }, tipo === 'pronte');
          if (r.esito.startsWith('non estratto')) problemi.push(`${x.percorso}: ${r.esito}`);
          caricati += 1;
        } catch (e) { problemi.push(`${x.percorso}: non copiato (${e.message})`); }
        fatti += x.file.size;
        barra.style.width = `${Math.round((fatti / totByte) * 100)}%`;
      }
      scelti.length = 0; disegnaElenco();
      stato.innerHTML = '';
      stato.append(h('div.scheda', { style: { borderColor: problemi.length ? '#E8A5A5' : '#9BD2AE' } },
        h('h3', problemi.length ? '⚠️ Copia finita, con qualche problema' : '✅ File copiati nel corso'),
        problemi.length ? h('ul', problemi.map((p) => h('li', p))) : null,
        h('p', { style: { fontSize: '19px' } }, 'Hai aggiunto tutte le lezioni o manca ancora qualcosa?'),
        h('div.riga-bottoni',
          h('button.btn.btn-chiaro', { onclick: () => { stato.innerHTML = ''; input.click(); } }, '➕ Manca qualcosa: aggiungo altri file'),
          h('button.btn', { onclick: () => vai(passi.indexOf('fatto')) }, 'Ho finito ✓'))));
      api.get(`/api/corsi/${enc(idCorso)}/materiali`).then((m) => {
        giaPresenti.textContent = `Già nel corso: materiali di ${m.lezioni.length} ${m.lezioni.length === 1 ? 'lezione' : 'lezioni'} (${m.lezioni.map((l) => l.numero).join(', ')}).`;
        prossimo = Math.max(0, ...m.lezioni.map((l) => l.numero)) + 1;
      }).catch(() => {});
    }
    return [...testa(tipo === 'pronte' ? 'Aggiungi le lezioni già pronte' : 'Aggiungi i materiali delle lezioni',
      tipo === 'pronte' ? 'I file .md diventano lezioni (lezione-01.md, lezione-02.md…); gli altri file (PDF delle slide, mappe) finiscono tra i materiali della lezione.'
        : 'L\'app li copia in ordine nella cartella dei materiali del corso: non devi spostare niente a mano.'),
      h('div.scheda', zona, input, giaPresenti, h('p.aiuto', `Vanno bene: ${FORMATI}`)),
      elenco, stato,
      h('div.riga-bottoni', { style: { justifyContent: 'space-between', marginTop: '20px' } },
        h('a.btn.btn-chiaro', { href: `#/corso/${enc(idCorso)}` }, 'Lo faccio dopo'), btnCopia)];
  }

  function passoFatto() {
    return [...testa('Fatto!'),
      h('div.scheda',
        h('p', { style: { fontSize: '19px' } }, caricati ? `Ho copiato ${caricati} file nel corso "${corso.titolo}".` : `Il corso "${corso.titolo}" è pronto.`),
        tipo === 'grezzi' ? h('p', 'Ora i materiali vanno trasformati in lezioni da studiare (testo semplice, domande, audio). Crea il prompt: lo incolli nella chat di un\'intelligenza artificiale che lavora sul computer (per esempio Claude Code) e lei scrive le lezioni da sola, con lo stile scelto per te.')
          : tipo === 'pronte' ? h('p', 'Le lezioni sono già nel corso: puoi cominciare a studiare.')
            : h('p', 'Quando avrai i materiali, aggiungili dalla pagina del corso con "Aggiungi lezione".'),
        h('div.riga-bottoni',
          tipo === 'grezzi' ? h('button.btn.btn-grande', { onclick: async () => { const { apriPromptAvvio } = await import('./stili.js'); apriPromptAvvio({ ...corso, id: idCorso }); } }, '🤖 Crea il prompt per le lezioni') : null,
          h(`a.btn${tipo === 'grezzi' ? '.btn-chiaro' : '.btn-grande'}`, { href: `#/corso/${enc(idCorso)}` }, 'Vai al corso →')))];
  }

  function disegna() {
    box.innerHTML = '';
    const p = passi[passo];
    box.append(...(p === 'nome' ? passoNome() : p === 'tipo' ? passoTipo() : p === 'file' ? passoFile() : passoFatto()).filter((x) => x != null));
  }
  disegna();
}
