// Lettore della lezione: testo strutturato, voce, slide e mappa sincronizzate, selezione, domande.
import { h, enc, durata, avviso, modale, num, dataLunga } from '../util.js';
import { selettoreDifficolta } from '../difficolta.js';
import { complimento, stato, imp, salva, progressoLezione, rispostaDi, salvaRisposta, secondiLezione } from '../stato.js';
import { api } from '../api.js';
import { Attivita } from '../attivita.js';
import { Pomodoro } from '../pomodoro.js';
import { Lettore } from '../voce.js';
import { registrazioneInCorso } from '../registratore.js';
import { applicaAspetto } from '../aspetto.js';
import { creaRisposta } from '../risposta.js';
import { mostraDefinizione } from '../definizione.js';
import { generaPrompt, mostraPrompt, contestoLezione, testoDi } from '../prompt.js';
import { aggiungiScheda } from '../ripasso.js';
import { festeggia } from '../main.js';
import { scala } from '../schermo.js';

const ETICHETTE = { domanda: '❓ Domanda', risposta_breve: '💡 Risposta breve', spiegazione: '📖 Spiegazione', esempio: '🔎 Esempio', in_breve: '📌 In breve' };
const ORDINE = ['domanda', 'risposta_breve', 'spiegazione', 'esempio', 'in_breve'];
const VELOCITA = [0.8, 0.9, 1, 1.1, 1.2, 1.4, 2];

/** Visore di un PDF (slide o mappa) come immagini di pagina.
 * B46: lente con ➖/➕ e percentuale; il riquadro resta grande uguale e si ingrandisce il contenuto; da ingranditi si trascina
 * con il mouse (o il dito). "Mantieni lo zoom" (spuntata di partenza): cambiando pagina lo zoom resta, ma la pagina riparte centrata.
 * La risoluzione dell'immagine segue la grandezza reale sullo schermo (anche ingrandita), così resta nitida. */
const ZOOM_PASSI = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
class Visore {
  constructor(cid, file, titolo, larghezza) {
    this.cid = cid; this.file = file; this.titolo = titolo; this.larghezza = larghezza;
    this.pagina = 0; this.pagine = null; this.zoom = 1; this.largCaricata = 0;
    this.img = h('img', { alt: titolo, draggable: false });
    this.etich = h('span.pag', titolo);
    this.perc = h('button.btn.btn-chiaro.btn-piccolo.zoom-perc', { title: 'Torna al 100% (la pagina intera nel riquadro)', onclick: () => this.impostaZoom(1) }, '100%');
    const st = imp().studio;
    const ck = h('input', { type: 'checkbox', checked: st.mantieniZoom !== false, onchange: (e) => { st.mantieniZoom = e.target.checked; salva('impostazioni'); } });
    this.corpo = h('div.pdf-corpo', this.img);
    this.el = h('div.visore',
      h('div.pdf-testa', this.etich,
        h('button.btn.btn-chiaro.btn-piccolo', { title: 'Pagina precedente', onclick: () => this.mostra(this.pagina - 1, true) }, '◀'),
        h('button.btn.btn-chiaro.btn-piccolo', { title: 'Pagina successiva', onclick: () => this.mostra(this.pagina + 1, true) }, '▶'),
        h('a.btn.btn-chiaro.btn-piccolo', { href: api.urlCorso(cid, file), target: '_blank', title: 'Apri il PDF intero' }, '⤢'),
        this.occhio = h('button.btn.btn-chiaro.btn-piccolo.occhio', { title: 'Riduci a icona (l\'altro riquadro si ingrandisce)', onclick: () => this.onOcchio?.() }, '👁')),
      h('div.pdf-zoom', h('span', { 'aria-hidden': 'true' }, '🔍'),
        h('button.btn.btn-chiaro.btn-piccolo', { title: 'Rimpicciolisci', onclick: () => this.passo(-1) }, '➖'), this.perc,
        h('button.btn.btn-chiaro.btn-piccolo', { title: 'Ingrandisci', onclick: () => this.passo(1) }, '➕'),
        h('label.mantieni-zoom', { title: 'Cambiando pagina resta lo stesso ingrandimento (la pagina riparte centrata)' }, ck, ` Mantieni lo zoom tra le ${titolo.includes('Mappa') ? 'pagine' : 'slide'}`)),
      this.corpo);
    this.trascinamento();
    // Ctrl + rotella = zoom (come nei browser)
    this.corpo.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); this.passo(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    this.img.addEventListener('load', () => this.adatta(true));
    this.ro = new ResizeObserver(() => this.adatta(false));
    this.ro.observe(this.corpo);
    api.pdfInfo(cid, file).then((x) => { this.pagine = x.pagine; this.aggEtich(); }).catch(() => {});
    this.bloccoManuale = 0;
  }
  riduci(si) {
    this.el.classList.toggle('ridotto', si);
    this.occhio.classList.toggle('attivo', si);
    this.occhio.title = si ? 'Mostra di nuovo' : 'Riduci a icona (l\'altro riquadro si ingrandisce)';
  }
  aggEtich() { this.etich.textContent = `${this.titolo} · ${this.pagina || '–'}${this.pagine ? ' / ' + this.pagine : ''}`; }
  passo(dir) {
    const i = ZOOM_PASSI.findIndex((z) => z >= this.zoom - 0.001);
    const k = Math.max(0, Math.min(ZOOM_PASSI.length - 1, (i < 0 ? ZOOM_PASSI.length - 1 : i) + dir));
    this.impostaZoom(ZOOM_PASSI[k]);
  }
  impostaZoom(z, centra = false) {
    const c = this.corpo;
    // il punto al centro del riquadro resta al centro dopo lo zoom
    const fx = c.scrollWidth > c.clientWidth ? (c.scrollLeft + c.clientWidth / 2) / c.scrollWidth : 0.5;
    const fy = c.scrollHeight > c.clientHeight ? (c.scrollTop + c.clientHeight / 2) / c.scrollHeight : 0.5;
    this.zoom = z;
    this.perc.textContent = `${Math.round(z * 100)}%`;
    this.adatta(false);
    c.scrollLeft = (centra ? 0.5 : fx) * c.scrollWidth - c.clientWidth / 2;
    c.scrollTop = (centra ? 0.5 : fy) * c.scrollHeight - c.clientHeight / 2;
  }
  /** Grandezza dell'immagine: "contenuta" nel riquadro × zoom. Chiede un'immagine più definita se serve. */
  adatta(caricata) {
    const c = this.corpo, im = this.img;
    const cw = c.clientWidth - 16, ch = c.clientHeight - 16;
    if (cw <= 0 || ch <= 0) return;
    const r = im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 16 / 9;
    const base = Math.min(cw, ch * r);
    const larg = base * this.zoom;
    c.classList.toggle('zoomato', this.zoom !== 1);
    c.classList.toggle('trascinabile', larg > cw + 1 || larg / r > ch + 1);
    im.style.width = `${Math.round(larg)}px`; im.style.height = `${Math.round(larg / r)}px`;
    if (caricata && this.daCentrare) { this.daCentrare = false; c.scrollLeft = (c.scrollWidth - c.clientWidth) / 2; c.scrollTop = (c.scrollHeight - c.clientHeight) / 2; }
    // risoluzione: pixel reali sullo schermo (anche ingrandita) + un margine, a scatti di 400 px
    const serve = Math.min(4000, Math.max(this.larghezza, Math.ceil((larg * (window.devicePixelRatio || 1) * 1.25) / 400) * 400));
    if (this.pagina && serve > this.largCaricata) {
      clearTimeout(this.tRis);
      this.tRis = setTimeout(() => { this.largCaricata = serve; im.src = api.urlPdf(this.cid, this.file, this.pagina, serve); }, caricata ? 0 : 250);
    }
  }
  trascinamento() {
    const c = this.corpo;
    let inizio = null, mosso = false;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      inizio = { x: e.clientX, y: e.clientY, sl: c.scrollLeft, st: c.scrollTop }; mosso = false;
    });
    c.addEventListener('pointermove', (e) => {
      if (!inizio) return;
      const dx = e.clientX - inizio.x, dy = e.clientY - inizio.y;
      if (!mosso && Math.hypot(dx, dy) < 4) return;
      if (!c.classList.contains('trascinabile')) return;
      if (!mosso) { mosso = true; c.setPointerCapture(e.pointerId); c.classList.add('trascina'); }
      c.scrollLeft = inizio.sl - dx; c.scrollTop = inizio.st - dy;
    });
    const fine = () => { inizio = null; c.classList.remove('trascina'); };
    c.addEventListener('pointerup', (e) => {
      // un clic senza trascinare, a zoom 100%, apre la pagina grande come prima
      if (inizio && !mosso && this.zoom === 1 && e.target === this.img) modale(h('img', { src: this.img.src, style: { width: '100%' } }), { larghezza: 1400 });
      fine();
    });
    c.addEventListener('pointercancel', fine);
  }
  mostra(n, manuale = false) {
    if (!n || n < 1 || (this.pagine && n > this.pagine)) return;
    if (manuale) this.bloccoManuale = Date.now();
    if (n === this.pagina) return;
    this.pagina = n;
    // B46: con "Mantieni lo zoom" resta l'ingrandimento ma la pagina riparte centrata; senza, torna al 100%
    if (imp().studio.mantieniZoom === false && this.zoom !== 1) { this.zoom = 1; this.perc.textContent = '100%'; }
    this.daCentrare = true;
    this.largCaricata = 0;
    this.img.src = api.urlPdf(this.cid, this.file, n, this.larghezza);
    this.adatta(false); // chiede subito la risoluzione giusta per lo zoom attuale
    this.aggEtich();
  }
}

export async function mostra(vista, { cid, lid }, query) {
  const [corso, lez, manifest] = await Promise.all([
    api.corso(cid), api.lezione(cid, lid), api.audio(cid, lid).catch(() => ({ segmenti: {} })),
  ]);
  const pl = progressoLezione(cid, lid);
  const etichettaLezione = lez.numero != null ? `Lezione ${lez.numero}` : 'Lezione';
  stato.progresso.ultimo = { corso: cid, lezione: lid, titolo: `${etichettaLezione} – ${lez.titolo}`, corsoTitolo: corso.titolo };
  salva('progresso');
  Attivita.inizia({ corso: cid, lezione: lid });
  Pomodoro.avviaSeServe();
  const ctxPrompt = contestoLezione(corso, lez);
  const pulizie = [];

  const segmenti = {};
  for (const b of lez.blocchi) for (const s of b.segmenti || []) segmenti[s.id] = s;
  const numPar = (b) => (lez.numero != null ? `${lez.numero}.${b.numero}` : `${b.numero}`);

  // ------------------------------------------------------------------ colonna testo
  const col = h('main.lezione-col.testo-lettura');
  if (imp().studio.clicFraseLegge) col.classList.add('clic-legge');

  col.append(h('header.lez-testa',
    h('img', { src: lez.icona ? api.urlCorso(cid, lez.icona) : 'img/lezione.svg', alt: '' }),
    h('div', h('div.num', etichettaLezione, pl.completata ? ' · ✓ completata' : ''), h('h1', lez.titolo),
      h('div.aiuto', [lez.meta.minuti_stimati ? `Tempo di studio stimato: circa ${durata(lez.meta.minuti_stimati * 60)}` : null,
        `${lez.indice.length} paragrafi`, manifest?.segmenti && Object.keys(manifest.segmenti).length ? '🔊 voce registrata' : null].filter(Boolean).join(' · ')))));

  if (lez.avvisi?.length) {
    col.append(h('details.aiuto.non-leggere', { style: { marginBottom: '16px', fontFamily: 'var(--ui-font)', fontSize: '14px' } },
      h('summary', `ℹ️ Note tecniche sul formato del file (${lez.avvisi.length})`), h('ul', lez.avvisi.map((a) => h('li', a)))));
  }

  const indiceLinks = {};
  const blocchiEl = {};
  const vaiA = (id) => { const el = blocchiEl[id]; if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  // B20: dal titolo di un paragrafo si torna all'indice, con il paragrafo di partenza messo in evidenza
  const tornaIndice = (id) => {
    const ind = col.querySelector('.indice');
    if (!ind) return;
    ind.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const a = indiceLinks[id];
    if (a) { a.classList.add('qui'); setTimeout(() => a.classList.remove('qui'), 2500); }
  };

  function creaIndice() {
    if (!lez.indice.length) return null;
    return h('section.blocco.indice.non-leggere', { 'data-blocco': 'indice' },
      h('h2', '🧭 Indice'),
      h('ol', lez.indice.map((p) => {
        const a = h('a', { href: 'javascript:void 0', onclick: () => vaiA(p.id) }, `${lez.numero != null ? lez.numero + '.' : ''}${p.numero} ${p.titolo}`);
        indiceLinks[p.id] = a;
        if ((pl.letti || []).includes(p.id)) a.classList.add('letto');
        return h('li', { style: { listStyle: 'none' } }, a);
      })));
  }

  // --- domande
  const widgetRisposte = [];
  function creaDomande(blocco, domande, { esame = false, sezione } = {}) {
    if (!domande?.length) return null;
    const avvisoNascosto = h('div.avviso-risposta.nascosto',
      h('span', esame ? '🙈 La lezione è nascosta: prova a rispondere con quello che ricordi.' : '🙈 Il testo è nascosto: prova a ricordare senza guardare.'),
      (() => {
        const b = h('button.btn.btn-chiaro.btn-piccolo', '👁 Sbircia (tieni premuto)');
        const target = () => (esame ? col : sezione());
        const on = (e) => { e.preventDefault(); target().classList.add('sbircia'); };
        const off = () => target().classList.remove('sbircia');
        b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off);
        return b;
      })(),
      h('button.btn.btn-piccolo', { onclick: () => fineRisposta() }, '✓ Ho finito di rispondere'));
    const inizioRisposta = () => {
      lettore.stop();
      avvisoNascosto.classList.remove('nascosto');
      if (esame) col.classList.add('nascondi-tutto'); else sezione().classList.add('modalita-risposta');
    };
    const fineRisposta = () => {
      avvisoNascosto.classList.add('nascosto');
      if (esame) col.classList.remove('nascondi-tutto'); else sezione().classList.remove('modalita-risposta');
    };
    const elementi = domande.map((q, k) => {
      const salvata = rispostaDi(cid, lid, q.id);
      const w = creaRisposta({
        valore: salvata?.testo || '',
        info: { corso: cid, lezione: lid, domanda: q.id },
        onInizio: inizioRisposta,
        onSalva: (t) => {
          salvaRisposta(cid, lid, q.id, t);
          if (t.trim()) aggiungiScheda(cid, lid, { id: q.id, tipo: esame ? 'esame' : 'paragrafo', blocco: blocco.id, testo: q.testo });
        },
      });
      widgetRisposte.push(w);
      // B67: domanda d'esame scritta "da esame"; il tasto 💡 la dice in parole semplici
      const aiuto = q.aiuto_html ? h('div.q-aiuto.non-leggere.nascosto', h('strong', '💡 In parole semplici: '), h('span', { html: q.aiuto_html })) : null;
      const btnAiuto = aiuto ? h('button.btn.btn-chiaro.btn-piccolo.non-leggere', { title: 'La stessa domanda detta in modo più semplice', onclick: (e) => {
        aiuto.classList.toggle('nascosto'); e.currentTarget.textContent = aiuto.classList.contains('nascosto') ? '💡 Che cosa mi chiede?' : '🙈 Nascondi l\'aiuto';
      } }, '💡 Che cosa mi chiede?') : null;
      return h(`div.domanda-item${q.vera ? '.domanda-vera' : ''}`, { id: `q-${q.id}`, 'data-q': q.id },
        q.vera ? h('div.etichetta-vera.non-leggere', { title: 'Questa domanda è uscita davvero a un esame' }, '🎓 Domanda vera d’esame') : null,
        h('div.q-testo', h('span', `${k + 1}. `), h('span', { html: q.html })), btnAiuto, aiuto, w.el,
        selettoreDifficolta(cid, lid, q.id));
    });
    const copiaControllo = async () => {
      const dr = domande.map((q, k) => {
        const r = rispostaDi(cid, lid, q.id)?.testo?.trim();
        return `### Domanda ${k + 1}\n${q.testo}\n\n**Risposta data:**\n${r || '(nessuna risposta)'}`;
      }).join('\n\n');
      const testoRif = esame
        ? lez.blocchi.filter((b) => b.tipo === 'riepilogo' || b.tipo === 'paragrafo').map((b) => b.tipo === 'riepilogo' ? `RIEPILOGO DELLA LEZIONE:\n${testoDi(blocchiEl[b.id])}` : `${numPar(b)} ${b.titolo} – In breve: ${testoDi(blocchiEl[b.id]?.querySelector('.parte.in_breve')).replace(/^.*?:\s*/s, '')}`).join('\n')
        : testoDi(blocchiEl[blocco.id]?.querySelector('.par-testo'));
      const testo = await generaPrompt('controllo-risposte', {
        ...ctxPrompt,
        paragrafo_numero: esame ? '' : numPar(blocco),
        paragrafo_titolo: esame ? 'Domande d\'esame (tutta la lezione)' : blocco.titolo,
        paragrafo_testo: testoRif,
        slide: slideTesto(blocco),
        domande_risposte: dr,
      });
      mostraPrompt('Controlla le mie risposte', testo);
    };
    return h('div.domande-box',
      h('div.etichetta', esame ? '🎓 Rispondi come all\'esame' : '✍️ Domande: rispondi con parole tue'),
      avvisoNascosto, elementi,
      h('div.riga-bottoni', h('button.btn.btn-blu', { onclick: copiaControllo }, '📋 Controlla le mie risposte (copia prompt)')));
  }

  // B58: "Controlla tutte le risposte": un solo prompt con tutte le domande della lezione, i testi e le risposte date
  async function controllaTutte() {
    let n = 0, date = 0;
    const parti = [];
    for (const b of lez.blocchi) {
      if (!b.domande?.length) continue;
      const esame = b.tipo === 'esame';
      const righe = b.domande.map((q) => {
        n += 1;
        const r = rispostaDi(cid, lid, q.id)?.testo?.trim();
        if (r) date += 1;
        return { r, t: `**Domanda ${n}.** ${q.testo}\n**Risposta data:** ${r || '(nessuna risposta)'}` };
      });
      const conRisposte = righe.some((x) => x.r);
      const titolo = esame ? 'Domande d\'esame (tutta la lezione)' : `Parte ${numPar(b)} – ${b.titolo}`;
      const rif = !conRisposte ? '' : esame
        ? lez.blocchi.filter((x) => x.tipo === 'riepilogo').map((x) => testoDi(blocchiEl[x.id])).join('\n')
        : testoDi(blocchiEl[b.id]?.querySelector('.par-testo'));
      parti.push(`### ${titolo}${esame ? '' : ` (slide ${slideTesto(b)})`}\n`
        + (rif ? `Testo di riferimento:\n\"\"\"\n${rif}\n\"\"\"\n\n` : '')
        + righe.map((x) => x.t).join('\n\n'));
    }
    if (!n) { avviso('Questa lezione non ha domande.'); return; }
    if (!date) { avviso('Non hai ancora risposto a nessuna domanda di questa lezione.', 4000); return; }
    const testo = await generaPrompt('controllo-tutte-risposte', { ...ctxPrompt, parti: parti.join('\n\n---\n\n') });
    mostraPrompt(`Controlla tutte le risposte (${date} su ${n})`, testo,
      'Un solo prompt con tutte le risposte che hai dato in questa lezione. Incollalo nella chat dell\'intelligenza artificiale: per le risposte giuste ti dirà solo "corretta", per quelle da sistemare ti spiegherà cosa manca.');
  }

  const slideTesto = (b) => {
    const s = b?.slide || [];
    if (!s.length) return 'non indicate';
    return s.map((n) => (lez.numero != null ? `${lez.numero}.${n}` : n)).join(', ');
  };

  // --- blocchi
  function creaParagrafo(b) {
    const testo = h('div.par-testo');
    const semplice = lez.formato === 'semplice';
    for (const k of ORDINE) {
      if (!b.parti[k]) continue;
      testo.append(h(`div.parte.${k}`, !semplice && k !== 'spiegazione' ? h('div.etichetta', ETICHETTE[k]) : null, h('div', { html: b.parti[k] })));
    }
    let corpo;
    if (b.immagini?.length) {
      const media = h('aside.par-media');
      const btn = h('button.btn.btn-chiaro.btn-piccolo.btn-media', { title: 'Riduci o mostra le immagini' }, '🖼 Riduci immagini');
      media.append(btn, ...b.immagini.map((im) => {
        const img = h('img', { src: api.urlCorso(cid, im.src), alt: im.alt, loading: 'lazy' });
        img.onclick = () => modale(h('figure', h('img', { src: img.src, style: { width: '100%' } }), h('figcaption', im.didascalia)), { larghezza: 1200 });
        return h('figure', img, im.didascalia ? h('figcaption', im.didascalia) : null);
      }));
      corpo = h('div.par-corpo.con-media', testo, media);
      btn.onclick = () => {
        const ridotta = corpo.classList.toggle('media-ridotta');
        btn.textContent = ridotta ? '🖼' : '🖼 Riduci immagini';
        btn.title = ridotta ? 'Mostra immagine' : 'Riduci immagini';
      };
    } else corpo = h('div.par-corpo', testo);
    const sez = h('section.blocco.par', { id: `blocco-${b.id}`, 'data-blocco': b.id },
      h('h2.par-titolo', h('span.par-num', numPar(b)), ' ', h('span', { html: b.titolo_html }),
        // B49: le slide del paragrafo si vedono (clic = apri la prima); i minuti della trascrizione no, restano solo nei prompt
        b.fonti?.slide?.da && lez.pdf ? h('button.torna-indice.non-leggere.fonti-slide', { title: 'Le slide di questo paragrafo: clic per aprire la prima', onclick: (e) => { e.stopPropagation(); visoreSlide.mostra(Number(b.fonti.slide.da), true); } },
          `🖼 ${b.fonti.slide.a && b.fonti.slide.a !== b.fonti.slide.da ? `slide ${b.fonti.slide.da}–${b.fonti.slide.a}` : `slide ${b.fonti.slide.da}`}`) : null,
        lez.indice.length ? h('button.torna-indice.non-leggere', { title: 'Torna all\'indice della lezione', onclick: (e) => { e.stopPropagation(); tornaIndice(b.id); } }, '🧭 Indice') : null,
        h('button.torna-indice.non-leggere', { title: 'Crea il prompt per far controllare a NotebookLM se in questo paragrafo manca qualcosa rispetto a trascrizione, slide e libro', onclick: (e) => { e.stopPropagation(); promptNotebook('verifica', b, sez); } }, '🔎 Verifica con NotebookLM'),
        h('button.torna-indice.non-leggere', { title: 'Crea il prompt per approfondire questo paragrafo con NotebookLM', onclick: (e) => { e.stopPropagation(); promptNotebook('approfondisci', b, sez); } }, '🔭 Approfondisci')),
      corpo);
    const dom = creaDomande(b, b.domande, { sezione: () => sez });
    if (dom) sez.append(dom);
    return sez;
  }

  let indiceInserito = false;
  for (const b of lez.blocchi) {
    let el;
    if (b.tipo === 'paragrafo') el = creaParagrafo(b);
    else if (b.tipo === 'glossario') {
      el = h('section.blocco', { 'data-blocco': b.id }, h('h2', '📚 Glossario'),
        b.gruppi.map((g) => h('div.glossario-gruppo', h('h3', { html: g.titolo_html || g.titolo }),
          h('table.glossario-tab', h('tbody', g.voci.map((v) => h('tr', h('td', { html: v.html_termine }), h('td', { html: v.html_definizione }))))))));
    } else if (b.tipo === 'esame') {
      el = h('section.blocco.blocco-esame', { 'data-blocco': b.id }, h('h2', '🎓 Domande d\'esame'),
        h('p.aiuto.non-leggere', { style: { fontFamily: 'var(--ui-font)' } }, 'Domande ampie, come quelle che possono uscire all\'esame. Se sai rispondere bene a queste, la lezione è tua!'));
      el.append(creaDomande(b, b.domande, { esame: true }));
    } else {
      const titoli = { introduzione: '👋 Introduzione', riepilogo: '🧩 Riepilogo della lezione' };
      el = h('section.blocco', { 'data-blocco': b.id }, b.titolo_html ? h('h2', titoli[b.tipo] ? titoli[b.tipo].split(' ')[0] + ' ' : '', h('span', { html: b.titolo_html })) : null, h('div', { html: b.html }));
    }
    blocchiEl[b.id] = el;
    if (!indiceInserito && b.tipo !== 'introduzione' && b.tipo !== 'testo') { const ind = creaIndice(); if (ind) col.append(ind); indiceInserito = true; }
    col.append(el);
    if (!indiceInserito && b.tipo === 'introduzione') { const ind = creaIndice(); if (ind) col.append(ind); indiceInserito = true; }
  }
  // immagini dentro il testo: percorsi relativi al corso
  col.querySelectorAll('.parte img, section > div img').forEach((img) => {
    const src = img.getAttribute('src');
    if (src && !/^(https?:|\/|data:)/.test(src)) img.src = api.urlCorso(cid, src);
  });

  // fine lezione
  const fine = h('div.fine-lezione.non-leggere');
  const disegnaFine = () => {
    fine.innerHTML = '';
    if (pl.completata) {
      fine.append(h('p', { style: { fontSize: '20px' } }, `✅ Lezione completata il ${dataLunga(pl.completataIl)}.`),
        h('div.riga-bottoni', { style: { justifyContent: 'center' } }, prossimaLink(),
          h('button.btn.btn-chiaro', { onclick: controllaTutte }, '📋 Controlla tutte le risposte'),
          h('button.btn.btn-chiaro', { onclick: () => { pl.completata = false; salva('progresso'); disegnaFine(); } }, 'Segna come non completata')));
    } else {
      fine.append(h('p', { style: { fontSize: '19px' } }, 'Hai letto tutto, risposto alle domande e ripassato il glossario?'),
        h('div.riga-bottoni', { style: { justifyContent: 'center' } },
          h('button.btn.btn-blu.btn-grande', { onclick: controllaTutte }, '📋 Controlla tutte le risposte'),
          h('button.btn.btn-grande', { onclick: completa }, '✅ Ho finito la lezione')));
    }
  };
  const prossima = (() => { const i = corso.lezioni.findIndex((l) => l.id === lid); return corso.lezioni[i + 1]; })();
  const prossimaLink = () => (prossima ? h('a.btn', { href: `#/corso/${enc(cid)}/lezione/${enc(prossima.id)}` }, `Lezione successiva: ${prossima.numero ?? ''} ${prossima.titolo} →`) : h('a.btn', { href: `#/corso/${enc(cid)}` }, 'Torna al corso'));
  async function completa() {
    await Attivita.invia();
    Object.assign(pl, { completata: true, completataIl: new Date().toISOString().slice(0, 10), minutiStimati: lez.meta.minuti_stimati || 180, secondiReali: secondiLezione(cid, lid) });
    for (const b of lez.blocchi) for (const q of b.domande || []) aggiungiScheda(cid, lid, { id: q.id, tipo: b.tipo === 'esame' ? 'esame' : 'paragrafo', blocco: b.id, testo: q.testo });
    salva('progresso', true);
    disegnaFine();
    const p = stato.profilo;
    festeggia(complimento(p.nome), `Hai completato la ${etichettaLezione.toLowerCase()} "${lez.titolo}" in ${durata(pl.secondiReali)} di studio attivo. Le sue domande torneranno nel ripasso: domani, tra 3 giorni, tra una settimana…`);
  }
  disegnaFine();
  col.append(fine);

  // ------------------------------------------------------------------ pannello destro (slide + mappa)
  const visoreSlide = lez.pdf ? new Visore(cid, lez.pdf, '🖼 Slide', 1000) : null;
  const visoreMappa = lez.mappa ? new Visore(cid, lez.mappa, '🗺 Mappa', 1400) : null;
  if (visoreMappa) visoreMappa.el.classList.add('mappa');
  const divisore = visoreSlide && visoreMappa ? h('div.divisore', { title: 'Trascina per dare più spazio alle slide o alla mappa (doppio clic: metà e metà)' }, h('span')) : null;
  const destra = h('aside.pannello-destro', visoreSlide?.el, divisore, visoreMappa?.el);
  const applicaRapporto = () => {
    if (!visoreSlide || !visoreMappa) return;
    // se uno dei due è ridotto a icona, l'altro prende tutto lo spazio (flex-grow < 1 lascerebbe spazio vuoto)
    const r = visoreMappa.el.classList.contains('ridotto') ? 1 : visoreSlide.el.classList.contains('ridotto') ? 0
      : imp().studio.rapportoSlide ?? 0.54;
    visoreSlide.el.style.flexGrow = String(r);
    visoreMappa.el.style.flexGrow = String(1 - r);
  };
  if (divisore) {
    divisore.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      divisore.setPointerCapture(e.pointerId);
      divisore.classList.add('trascina');
      const muovi = (ev) => {
        const a = visoreSlide.el.getBoundingClientRect(), b = visoreMappa.el.getBoundingClientRect();
        const r = (ev.clientY - a.top) / Math.max(1, b.bottom - a.top);
        imp().studio.rapportoSlide = Math.round(Math.min(0.85, Math.max(0.15, r)) * 100) / 100;
        applicaRapporto();
      };
      const fine = () => {
        divisore.classList.remove('trascina');
        divisore.removeEventListener('pointermove', muovi);
        divisore.removeEventListener('pointerup', fine);
        divisore.removeEventListener('pointercancel', fine);
        salva('profilo');
      };
      divisore.addEventListener('pointermove', muovi);
      divisore.addEventListener('pointerup', fine);
      divisore.addEventListener('pointercancel', fine);
    });
    divisore.addEventListener('dblclick', () => { imp().studio.rapportoSlide = 0.5; applicaRapporto(); salva('profilo'); });
  }
  for (const [v, chiave] of [[visoreSlide, 'slideRidotta'], [visoreMappa, 'mappaRidotta']]) {
    if (!v) continue;
    v.onOcchio = () => { imp().studio[chiave] = !imp().studio[chiave]; salva('profilo'); aggiornaPannelli(); };
  }
  const layout = h('div.lezione-layout', col, destra);
  const aggiornaPannelli = () => {
    const s = imp().studio;
    const mostraS = !!visoreSlide && s.pdfSincronizzato;
    const mostraM = !!visoreMappa && s.mappaSincronizzata;
    visoreSlide?.el.classList.toggle('nascosto', !mostraS);
    visoreMappa?.el.classList.toggle('nascosto', !mostraM);
    // occhio: un riquadro ridotto a icona lascia tutto lo spazio all'altro
    visoreSlide?.riduci(mostraS && mostraM && !!s.slideRidotta);
    visoreMappa?.riduci(mostraS && mostraM && !!s.mappaRidotta);
    divisore?.classList.toggle('nascosto', !(mostraS && mostraM) || !!s.slideRidotta || !!s.mappaRidotta);
    applicaRapporto();
    destra.classList.toggle('nascosto', !mostraS && !mostraM);
    // slide e mappa entrambe ridotte a icona: il testo prende tutta la larghezza, i riquadri diventano una striscia in alto a destra
    const tuttoRidotto = mostraS && mostraM && !!s.slideRidotta && !!s.mappaRidotta;
    destra.classList.toggle('pannello-ridotto', tuttoRidotto);
    riapri.classList.toggle('nascosto', !tuttoRidotto);
    layout.classList.toggle('con-pdf', (mostraS || mostraM) && !tuttoRidotto);
    colonne.applica();
  };

  // ------------------------------------------------------------------ B25: bordi trascinabili di testo e slide
  // imp().studio.colonne = {sx, dx, p}: bordo sinistro e destro del testo e bordo sinistro del pannello,
  // in % della larghezza disponibile. Finché non si trascina nulla vale la disposizione di sempre.
  const colonne = (() => {
    const maniglie = {
      sx: h('div.maniglia-col', { title: 'Trascina: bordo sinistro del testo (doppio clic: come all\'inizio)' }, h('span')),
      dx: h('div.maniglia-col', { title: 'Trascina: bordo destro del testo (doppio clic: come all\'inizio)' }, h('span')),
      p: h('div.maniglia-col.pannello', { title: 'Trascina: larghezza di slide e mappa (doppio clic: come all\'inizio)' }, h('span')),
    };
    layout.append(maniglie.sx, maniglie.dx, maniglie.p);
    const conPannello = () => layout.classList.contains('con-pdf');
    const area = () => {  // spazio orizzontale a disposizione (contenuto di #vista)
      const par = layout.parentElement; const r = par.getBoundingClientRect(); const cs = getComputedStyle(par);
      const sx = r.left + parseFloat(cs.paddingLeft); return { sx, w: r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) };
    };
    const misura = () => {  // dalla disposizione attuale (automatica) ai tre bordi in %
      const a = area(); const pc = (x) => Math.round(((x - a.sx) / a.w) * 1000) / 10;
      const cr = col.getBoundingClientRect(); const p1 = col.querySelector('.blocco p');
      const sinistra = cr.left + parseFloat(getComputedStyle(col).paddingLeft);
      const destraTesto = p1 ? p1.getBoundingClientRect().right : cr.right;
      return { sx: pc(sinistra), dx: pc(destraTesto), p: conPannello() ? pc(destra.getBoundingClientRect().left) : 100 };
    };
    const limita = (c, chi) => {
      const fineTesto = conPannello() ? Math.min(c.p, 97) : 100;
      if (chi === 'sx') c.sx = Math.max(0, Math.min(c.sx, c.dx - 20));
      if (chi === 'dx') c.dx = Math.max(c.sx + 20, Math.min(c.dx, fineTesto));
      if (chi === 'p') c.p = Math.max(c.dx, Math.min(c.p, 85));  // il pannello non supera il bordo destro del testo
      return c;
    };
    const posiziona = () => {
      const stretto = window.innerWidth <= 1000;
      const a = area();
      for (const [k, el] of Object.entries(maniglie)) {
        let x;
        if (k === 'p') { el.classList.toggle('nascosto', stretto || !conPannello()); x = destra.getBoundingClientRect().left - 9; }
        else {
          el.classList.toggle('nascosto', stretto);
          const cr = col.getBoundingClientRect(); const p1 = col.querySelector('.blocco p');
          x = k === 'sx' ? cr.left + parseFloat(getComputedStyle(col).paddingLeft) - 16 : (p1 ? p1.getBoundingClientRect().right : cr.right) + 2;
        }
        el.style.left = `${Math.max(a.sx - 8, x) / scala()}px`;
      }
    };
    const applica = () => {
      const c = imp().studio.colonne;
      layout.classList.toggle('colonne-libere', !!c);
      if (c) {
        const p = conPannello() ? c.p : 100;
        // senza slide/mappa il bordo destro del testo è un altro (dxSolo): di base arriva fino in fondo, niente banda vuota
        const dx = conPannello() ? c.dx : Math.max(c.sx + 20, Math.min(100, c.dxSolo ?? 100));
        layout.style.setProperty('--c-sx', `${c.sx}%`);
        layout.style.setProperty('--c-testo', `${dx - c.sx}%`);
        layout.style.setProperty('--c-vuoto', `${Math.max(0, p - dx)}%`);
        layout.style.setProperty('--c-pannello', `${100 - p}%`);
      }
      requestAnimationFrame(posiziona);
    };
    for (const [chi, el] of Object.entries(maniglie)) {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!imp().studio.colonne) imp().studio.colonne = misura();
        el.setPointerCapture(e.pointerId); el.classList.add('trascina'); document.body.classList.add('trascina-colonne');
        const muovi = (ev) => {
          const a = area(); const c = imp().studio.colonne;
          const v = Math.round(((ev.clientX - a.sx) / a.w) * 1000) / 10;
          if (chi === 'dx' && !conPannello()) c.dxSolo = Math.max(c.sx + 20, Math.min(100, v));
          else { c[chi] = v; limita(c, chi); }
          applica();
        };
        const fine = () => {
          el.classList.remove('trascina'); document.body.classList.remove('trascina-colonne');
          el.removeEventListener('pointermove', muovi); el.removeEventListener('pointerup', fine); el.removeEventListener('pointercancel', fine);
          salva('profilo');
        };
        el.addEventListener('pointermove', muovi); el.addEventListener('pointerup', fine); el.addEventListener('pointercancel', fine);
      });
      el.addEventListener('dblclick', () => { delete imp().studio.colonne; salva('profilo'); applica(); avviso('Colonne come all\'inizio'); });
    }
    window.addEventListener('resize', posiziona);
    pulizie.push(() => window.removeEventListener('resize', posiziona));
    return { applica, posiziona };
  })();

  // ------------------------------------------------------------------ barra in alto
  // slide e mappa ridotte entrambe: due tasti per riaprirle (al posto della colonna vuota)
  const riapri = h('span.riapri-pannelli.nascosto',
    h('button.btn.btn-chiaro.btn-piccolo', { title: 'Mostra di nuovo le slide', onclick: () => { imp().studio.slideRidotta = false; salva('profilo'); aggiornaPannelli(); } }, '🖼↗'),
    h('button.btn.btn-chiaro.btn-piccolo', { title: 'Mostra di nuovo la mappa', onclick: () => { imp().studio.mappaRidotta = false; salva('profilo'); aggiornaPannelli(); } }, '🗺↗'));
  const casella = (etich, chiave, visibile) => (visibile ? h('label.riga', { style: { margin: 0, fontSize: '15px' } },
    h('input', { type: 'checkbox', checked: imp().studio[chiave], onchange: (e) => { imp().studio[chiave] = e.target.checked; salva('profilo'); aggiornaPannelli(); sincronizza(); } }), etich) : null);
  const barraTop = h('div.barra-lezione',
    h('a.indietro', { href: `#/corso/${enc(cid)}`, title: 'Torna al corso' }, h('span.freccia', '←'), 'Corso'),
    h('span.tit', `${etichettaLezione} · ${lez.titolo}`),
    lez.indice.length ? h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => blocchiEl.indice?.scrollIntoView({ behavior: 'smooth' }) || col.querySelector('.indice')?.scrollIntoView({ behavior: 'smooth' }) }, '🧭 Indice') : null,
    h('button.btn.btn-chiaro.btn-piccolo', { onclick: pannelloAa }, 'Aa'),
    h('button.btn.btn-chiaro.btn-piccolo', { title: 'Controlla tutte le risposte della lezione con un solo prompt', onclick: controllaTutte }, '✅ Risposte'),
    casella('Slide', 'pdfSincronizzato', !!visoreSlide),
    casella('Mappa', 'mappaSincronizzata', !!visoreMappa),
    riapri);

  function pannelloAa() {
    const l = imp().lettura;
    const riga = (etich, chiave, passo, min, max, fmt) => {
      const v = h('strong', fmt(l[chiave]));
      const cambia = (d) => { l[chiave] = Math.round(Math.min(max, Math.max(min, l[chiave] + d)) * 100) / 100; v.textContent = fmt(l[chiave]); applicaAspetto(l); salva('profilo'); colonne.posiziona(); };
      return h('div.riga-bottoni', { style: { justifyContent: 'space-between', margin: '8px 0' } }, h('span', etich), h('div.riga-bottoni',
        h('button.btn.btn-chiaro', { onclick: () => cambia(-passo) }, '−'), v, h('button.btn.btn-chiaro', { onclick: () => cambia(passo) }, '+')));
    };
    modale([h('h2', 'Aspetto del testo'),
      riga('Grandezza', 'dimensione', 1, 12, 44, (x) => `${x}px`),
      riga('Spazio tra le righe', 'interlinea', 0.1, 1, 3, (x) => num(x, 2)),
      riga('Spazio tra le lettere', 'spazioLettere', 0.01, 0, 0.3, (x) => num(x, 2)),
      riga('Spazio tra le parole', 'spazioParole', 0.02, 0, 0.8, (x) => num(x, 2)),
      riga('Lunghezza riga', 'larghezzaRiga', 4, 25, 120, (x) => `${x} car.`),
      h('p.aiuto', 'Queste modifiche cambiano le impostazioni attuali (non il preset). Le trovi anche in Impostazioni → Lettura.')], { larghezza: 480 });
  }

  // ------------------------------------------------------------------ voce
  const lettore = new Lettore(() => imp().voce);
  lettore.seguiLettura = imp().studio.seguiLettura;
  const NOMI_MOTORI = { '': 'Voce registrata', chatterbox: 'Chatterbox', qwen: 'Qwen3-TTS', elevenlabs: 'ElevenLabs', 'chatterbox-voci': 'Chatterbox – voci caratterizzanti', 'chatterbox-mezza': 'Chatterbox – mezza precisione' };
  const nomeMotore = (m) => NOMI_MOTORI[m] || m;
  const baseDi = (m) => api.urlCorso(cid, m?.cartella || `audio/${lid}`) + '/';
  // B24: si sceglie solo tra la voce registrata (Chatterbox, consigliata) e la voce del computer
  const haAudio = Object.keys(manifest?.segmenti || {}).length > 0;
  const scegliBrowser = !haAudio || imp().voce.motoreAudio === '__browser';
  lettore.carica(col, { segmenti, manifest: scegliBrowser ? null : manifest, baseAudio: baseDi(manifest) });
  lettore.etichettaAudio = nomeMotore(manifest?.motore || '');
  const selMotore = haAudio ? h('select.sel-motore', {
    title: 'Quale voce usa la lettura',
    onchange: (e) => {
      const v = e.target.value;
      imp().voce.motoreAudio = v; salva('profilo');
      if (v === '__browser') lettore.cambiaAudio(null, baseDi(manifest), '');
      else if (v.startsWith('versione:')) {
        // B47: un'altra versione dell'audio (per confrontare); le frasi che non ha restano con la voce del computer
        api.audio(cid, lid, v.slice(9)).then((m2) => lettore.cambiaAudio(m2, baseDi(m2), nomeMotore(m2.motore || ''))).catch((err) => avviso(err.message));
      } else lettore.cambiaAudio(manifest, baseDi(manifest), nomeMotore(manifest?.motore || ''));
    },
  }, h('option', { value: '', selected: !scegliBrowser, title: 'Voce registrata (consigliata)', dataset: { icona: '🔊', testo: `🔊 ${nomeMotore(manifest.motore || '')}` } }, `🔊 ${nomeMotore(manifest.motore || '')}`),
    ...(manifest.motori || []).filter((m) => m !== manifest.motore).map((m) => h('option', { value: `versione:${m}`, dataset: { icona: '🧪', testo: `🧪 ${nomeMotore(m)} (prova)` } }, `🧪 ${nomeMotore(m)} (prova)`)),
    h('option', { value: '__browser', selected: scegliBrowser, dataset: { icona: '💻', testo: '💻 Computer' } }, '💻 Computer'))
    : h('span.manca-audio', { title: 'Questa lezione non ha ancora l\'audio registrato (Chatterbox): legge la voce del computer.' }, '⚠️ 💻');
  pulizie.push(Attivita.aggiungiFonte(() => lettore.stato === 'legge'));
  pulizie.push(Attivita.aggiungiFonte(registrazioneInCorso));

  const btnPlay = h('button.btn.play', { title: 'Leggi / pausa (barra spaziatrice)', onclick: () => { if (lettore.stato === 'fermo' && lettore.indice < 0) lettore.play(primaVisibile()); else lettore.alterna(); } }, '▶');
  const stVoce = h('span.motore');
  const velBtns = VELOCITA.map((v) => h('button.btn.btn-chiaro.scelta-vel', { onclick: () => impostaVel(v) }, `${num(v)}×`));
  const velNum = h('input', { type: 'number', min: 0.5, max: 2.5, step: 0.05, value: imp().voce.velocita, title: 'Velocità precisa', onchange: (e) => impostaVel(Number(e.target.value)) });
  function impostaVel(v) {
    v = Math.round(Math.min(2.5, Math.max(0.5, v || 1)) * 100) / 100;
    imp().voce.velocita = v; salva('profilo');
    velNum.value = v;
    velBtns.forEach((b, k) => b.classList.toggle('attivo', VELOCITA[k] === v));
    lettore.impostazioni = v;
  }
  impostaVel(imp().voce.velocita);
  // B43: volume
  if (imp().voce.volume == null) imp().voce.volume = 1;
  let volumePrima = imp().voce.volume || 1;
  const iconaVol = (v) => (v <= 0 ? '🔇' : v < 0.4 ? '🔈' : v < 0.75 ? '🔉' : '🔊');
  const volNum = h('span.vol-num');
  const btnMuto = h('button.btn.btn-chiaro.btn-muto', { title: 'Togli / rimetti l\'audio', onclick: () => {
    if (imp().voce.volume > 0) { volumePrima = imp().voce.volume; impostaVol(0); } else impostaVol(volumePrima || 1);
  } });
  const volRange = h('input.vol-range', { type: 'range', min: 0, max: 1, step: 0.05, value: imp().voce.volume, title: 'Volume', oninput: (e) => impostaVol(Number(e.target.value)) });
  function impostaVol(v) {
    v = Math.min(1, Math.max(0, v));
    imp().voce.volume = v; salva('profilo');
    volRange.value = v; volNum.textContent = `${Math.round(v * 100)}%`; btnMuto.textContent = iconaVol(v);
    volRange.style.setProperty('--riempi', `${v * 100}%`);
    lettore.impostazioni = imp().voce.velocita;
  }
  impostaVol(imp().voce.volume);
  const gruppo = (etichetta, ...figli) => h('div.gruppo-barra', h('span.etichetta-gruppo', etichetta), h('div.gruppo-corpo', ...figli));
  const barraVoce = h('div.barra-voce',
    gruppo('Lettura',
      h('button.btn.btn-chiaro', { title: 'Paragrafo precedente', onclick: () => lettore.paragrafo(-1) }, '⏮'),
      h('button.btn.btn-chiaro', { title: 'Frase precedente', onclick: () => lettore.frase(-1) }, '◀'),
      btnPlay,
      h('button.btn.btn-chiaro', { title: 'Stop', onclick: () => lettore.stop() }, '⏹'),
      h('button.btn.btn-chiaro', { title: 'Frase successiva', onclick: () => lettore.frase(1) }, '▶'),
      h('button.btn.btn-chiaro', { title: 'Paragrafo successivo', onclick: () => lettore.paragrafo(1) }, '⏭')),
    gruppo('Velocità', h('div.vel',
      h('button.btn.btn-chiaro.passo-vel', { title: 'Più lento', onclick: () => impostaVel(imp().voce.velocita - 0.1) }, '🐢'),
      velBtns, velNum,
      h('button.btn.btn-chiaro.passo-vel', { title: 'Più veloce', onclick: () => impostaVel(imp().voce.velocita + 0.1) }, '🐇'))),
    gruppo('Volume', btnMuto, volRange, volNum),
    gruppo('Voce', selMotore, stVoce));
  lettore.onFermataDomande = () => avviso('⏸ La voce si è fermata: rispondi alle domande, poi premi ▶ per continuare.', 6000);
  lettore.onCambio = (st) => {
    btnPlay.textContent = st === 'legge' ? '⏸' : '▶';
    stVoce.textContent = st === 'legge' ? lettore.motore : '';
  };
  function primaVisibile() {
    const segs = lettore.coda;
    for (let k = 0; k < segs.length; k++) { const r = segs[k].getBoundingClientRect(); if (r.top > 110 && r.bottom > 0) return k; }
    return 0;
  }

  // ------------------------------------------------------------------ montaggio
  vista.append(barraTop, layout, barraVoce);
  // B43: il testo non deve finire sotto la barra (che su schermi stretti va su due righe)
  let adattando = false;
  function adattaBarra() {
    if (adattando) return;
    adattando = true;
    const troppo = () => barraVoce.scrollWidth > barraVoce.clientWidth + 2 || barraVoce.getBoundingClientRect().height > window.innerHeight * 0.12;
    barraVoce.classList.remove('stretta', 'strettissima');
    if (troppo()) barraVoce.classList.add('stretta');
    if (troppo()) barraVoce.classList.add('strettissima');
    // menu della voce: solo l'icona quando la barra è stretta
    if (selMotore?.options) for (const o of selMotore.options) o.textContent = barraVoce.classList.contains('stretta') ? o.dataset.icona : o.dataset.testo;
    const alt = Math.ceil(barraVoce.getBoundingClientRect().height / scala());
    vista.style.paddingBottom = `${alt + 24}px`;
    document.documentElement.style.setProperty('--alt-barra-voce', `${alt}px`);
    requestAnimationFrame(() => { adattando = false; });
  }
  const osservaBarra = new ResizeObserver(adattaBarra);
  osservaBarra.observe(barraVoce);
  window.addEventListener('resize', adattaBarra);
  pulizie.push(() => { window.removeEventListener('resize', adattaBarra); document.documentElement.style.removeProperty('--alt-barra-voce'); });
  pulizie.push(() => { osservaBarra.disconnect(); vista.style.paddingBottom = ''; });
  aggiornaPannelli();

  // ------------------------------------------------------------------ B57: cursore per scorrere il testo
  const maniglia = h('div.maniglia', '⇕');
  const dove = h('div.dove.nascosto');
  const cursore = h('div.cursore-testo', { title: 'Trascina per scorrere la lezione (o clicca un punto)' }, maniglia, dove);
  document.body.append(cursore);
  vista.classList.add('con-cursore');
  pulizie.push(() => { cursore.remove(); vista.classList.remove('con-cursore'); });
  const corsa = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  function aggiornaCursore() {
    cursore.style.top = `${Math.round(Math.max(56, barraTop.getBoundingClientRect().bottom) / scala()) + 6}px`;
    const alt = cursore.clientHeight;
    const hm = Math.max(46, alt * Math.min(1, window.innerHeight / document.documentElement.scrollHeight));
    maniglia.style.height = `${hm}px`;
    maniglia.style.top = `${(alt - hm) * (window.scrollY / corsa())}px`;
    cursore.classList.toggle('nascosto', document.documentElement.scrollHeight <= window.innerHeight + 4);
  }
  const titoloA = (y) => { // il titolo del paragrafo che si trova a quell'altezza della pagina
    let t = '';
    for (const b of lez.blocchi) { const el = blocchiEl[b.id]; if (!el) continue; if (el.getBoundingClientRect().top + window.scrollY <= y + 10) t = b.titolo || t; else break; }
    return t;
  };
  let presa = null;
  const scorriA = (clientY) => {
    const r = cursore.getBoundingClientRect(); const hm = maniglia.getBoundingClientRect().height;
    const f = Math.min(1, Math.max(0, (clientY - r.top - (presa ?? hm / 2)) / Math.max(1, r.height - hm)));
    window.scrollTo(0, f * corsa());
    const t = titoloA(f * corsa() + window.innerHeight * 0.3);
    dove.textContent = `${Math.round(f * 100)}%${t ? ` · ${t}` : ''}`;
    dove.style.top = `${(clientY - r.top) / scala()}px`;
  };
  cursore.addEventListener('pointerdown', (e) => {
    const m = maniglia.getBoundingClientRect();
    presa = e.target === maniglia ? e.clientY - m.top : m.height / 2;
    cursore.setPointerCapture(e.pointerId); cursore.classList.add('trascina'); dove.classList.remove('nascosto');
    scorriA(e.clientY); e.preventDefault();
  });
  cursore.addEventListener('pointermove', (e) => { if (presa !== null) scorriA(e.clientY); });
  const lascia = () => { presa = null; cursore.classList.remove('trascina'); dove.classList.add('nascosto'); };
  cursore.addEventListener('pointerup', lascia);
  cursore.addEventListener('pointercancel', lascia);
  window.addEventListener('scroll', aggiornaCursore, { passive: true });
  window.addEventListener('resize', aggiornaCursore);
  const osservaTesto = new ResizeObserver(aggiornaCursore); osservaTesto.observe(col);
  pulizie.push(() => { window.removeEventListener('scroll', aggiornaCursore); window.removeEventListener('resize', aggiornaCursore); osservaTesto.disconnect(); });
  aggiornaCursore();

  // ------------------------------------------------------------------ sincronizzazione e paragrafi letti
  const marcaLetto = (id) => {
    pl.letti = pl.letti || [];
    if (!pl.letti.includes(id)) { pl.letti.push(id); indiceLinks[id]?.classList.add('letto'); salva('progresso'); }
  };
  function sincronizza() {
    const lim = window.innerHeight * 0.5;
    const ultimoSopra = (sel, attr) => {
      let v = null;
      for (const el of col.querySelectorAll(sel)) { if (el.getBoundingClientRect().top < lim) v = Number(el.dataset[attr]); else break; }
      if (v === null) { const p = col.querySelector(sel); if (p) v = Number(p.dataset[attr]); }
      return v;
    };
    if (visoreSlide && imp().studio.pdfSincronizzato && Date.now() - visoreSlide.bloccoManuale > 8000) { const s = ultimoSopra('sup.slide', 'slide'); if (s) visoreSlide.mostra(s); }
    if (visoreMappa && imp().studio.mappaSincronizzata && Date.now() - visoreMappa.bloccoManuale > 8000) { const m = ultimoSopra('sup.mappa', 'mappa'); if (m) visoreMappa.mostra(m); }
    // paragrafi letti e posizione
    let corrente = null;
    for (const b of lez.blocchi) {
      const el = blocchiEl[b.id]; if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.4) corrente = b.id;
      if (b.tipo === 'paragrafo' && r.bottom < window.innerHeight * 0.35) marcaLetto(b.id);
    }
    if (corrente && corrente !== pl.ultimoBlocco) { pl.ultimoBlocco = corrente; salva('progresso'); }
  }
  let attesaScroll = null;
  const onScroll = () => { if (attesaScroll) return; attesaScroll = setTimeout(() => { attesaScroll = null; sincronizza(); }, 150); nascondiMenu(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  pulizie.push(() => window.removeEventListener('scroll', onScroll));
  setTimeout(sincronizza, 300);

  // ------------------------------------------------------------------ clic: frasi, termini, apici
  const ATTESA_DOPPIO_CLIC = 300; // ms
  let timerClic = null;
  col.addEventListener('click', (e) => {
    const t = e.target;
    const sup = t.closest('sup.slide, sup.mappa');
    if (sup) {
      if (sup.classList.contains('slide') && visoreSlide) { imp().studio.pdfSincronizzato || (imp().studio.pdfSincronizzato = true); aggiornaPannelli(); visoreSlide.mostra(Number(sup.dataset.slide), true); }
      if (sup.classList.contains('mappa') && visoreMappa) { imp().studio.mappaSincronizzata || (imp().studio.mappaSincronizzata = true); aggiornaPannelli(); visoreMappa.mostra(Number(sup.dataset.mappa), true); }
      return;
    }
    const term = t.closest('.term');
    if (term) { definisci(term.dataset.term, term, term.dataset.def); return; }
    if (t.closest('a, button, textarea, input, select, img, summary')) return;
    // B8: un clic = la voce legge da quella frase; doppio clic = seleziona la parola e apre solo le opzioni.
    // Il clic singolo aspetta un attimo: se arriva il secondo clic (o c'è una selezione) la voce non parte.
    clearTimeout(timerClic);
    if (e.detail > 1 || String(window.getSelection()).trim()) return;
    const seg = t.closest('.seg');
    if (!seg || !imp().studio.clicFraseLegge || seg.closest('.modalita-risposta, .nascondi-tutto')) return;
    timerClic = setTimeout(() => { if (!String(window.getSelection()).trim()) lettore.play(seg); }, ATTESA_DOPPIO_CLIC);
  });
  col.addEventListener('dblclick', () => clearTimeout(timerClic));
  pulizie.push(() => clearTimeout(timerClic));

  // ------------------------------------------------------------------ menu sulla selezione
  const menu = h('div.menu-selezione.nascosto');
  document.body.append(menu);
  pulizie.push(() => menu.remove());
  function nascondiMenu() { menu.classList.add('nascosto'); }
  function selezioneNelTesto() {
    const sel = window.getSelection();
    const testo = String(sel).trim();
    if (!testo || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    const nodo = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement;
    if (!col.contains(nodo) || nodo.closest('textarea, input')) return null;
    return { testo, range: r, nodo };
  }
  function mostraMenu() {
    const s = selezioneNelTesto();
    if (!s) { nascondiMenu(); return; }
    const parole = s.testo.split(/\s+/).filter(Boolean);
    menu.innerHTML = '';
    if (parole.length <= 3) menu.append(h('button', { onclick: () => { nascondiMenu(); definisci(s.testo, s.nodo); } }, '📖 Definisci'));
    menu.append(
      h('button', { onclick: () => { nascondiMenu(); spiegazione(s); } }, '💬 Chiedi spiegazione'),
      h('button', { onclick: () => { nascondiMenu(); const seg = s.nodo.closest('.seg') || s.range.startContainer.parentElement?.closest('.seg'); if (seg) lettore.play(seg); } }, '🔊 Leggi da qui'));
    const rect = s.range.getBoundingClientRect();
    menu.classList.remove('nascosto');
    const w = menu.offsetWidth;
    const z = scala();
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w * z - 8, rect.left + rect.width / 2 - (w * z) / 2 + window.scrollX)) / z}px`;
    menu.style.top = `${Math.max(60, rect.top + window.scrollY - menu.offsetHeight * z - 10) / z}px`;
  }
  const dopoSelezione = () => setTimeout(mostraMenu, 10);
  col.addEventListener('mouseup', dopoSelezione);
  col.addEventListener('touchend', dopoSelezione);
  col.addEventListener('keyup', dopoSelezione);
  const giu = (e) => { if (!menu.contains(e.target)) nascondiMenu(); };
  document.addEventListener('mousedown', giu);
  pulizie.push(() => document.removeEventListener('mousedown', giu));

  function definisci(parola, nodo, definizioneLocale) {
    const seg = nodo?.closest?.('.seg');
    mostraDefinizione(parola, {
      corso: cid, corsoTitolo: corso.titolo, lezione: lid, lezioneNumero: lez.numero, lezioneTitolo: lez.titolo,
      frase: seg ? seg.textContent.trim() : '', definizioneLocale,
    });
  }

  // B39: prompt per NotebookLM sul paragrafo intero (verifica e approfondimento)
  async function promptNotebook(tipo, b, sez) {
    const f = b.fonti || {};
    const slide = f.slide ? `${f.slide.da}–${f.slide.a}` : slideTesto(b);
    const altre = (f.testo || '').split(';').map((x) => x.trim()).filter((x) => x && !/^(trascrizione|slide)\b/i.test(x)).join('; ');
    const testo = await generaPrompt(tipo === 'verifica' ? 'verifica-paragrafo' : 'approfondisci-paragrafo', {
      ...ctxPrompt,
      paragrafo_numero: numPar(b),
      paragrafo_titolo: b.titolo,
      paragrafo_testo: testoDi(sez.querySelector('.par-testo') || sez),
      trascrizione: f.trascrizione ? `dal minuto ${f.trascrizione.da} al minuto ${f.trascrizione.a}` : 'non indicata: cerca tu la parte su questo argomento',
      slide: slide || 'non indicate',
      altre_fonti: altre || 'nessuna indicata',
    });
    mostraPrompt(tipo === 'verifica' ? '🔎 Verifica il paragrafo con NotebookLM' : '🔭 Approfondisci con NotebookLM', testo,
      tipo === 'verifica'
        ? 'Apri il notebook del corso in NotebookLM (con trascrizioni, slide e libro caricati), incolla questo testo e invia. Ti dirà cosa manca o cosa non torna in questo paragrafo, con il minuto e la slide dove trovarlo.'
        : 'Apri il notebook del corso in NotebookLM, incolla questo testo e invia. Ti proporrà approfondimenti, collegamenti e possibili domande d\'esame su questo paragrafo.');
  }

  async function spiegazione(s) {
    const blocco = s.nodo.closest('[data-blocco]');
    const b = lez.blocchi.find((x) => x.id === blocco?.dataset.blocco);
    const testoPar = b?.tipo === 'paragrafo' ? testoDi(blocco.querySelector('.par-testo')) : testoDi(blocco);
    const testo = await generaPrompt('spiegazione', {
      ...ctxPrompt,
      paragrafo_numero: b?.tipo === 'paragrafo' ? numPar(b) : '',
      paragrafo_titolo: b ? (b.titolo || b.tipo) : '',
      paragrafo_testo: testoPar,
      slide: slideTesto(b),
      selezione: s.testo,
    });
    mostraPrompt('Chiedi una spiegazione', testo);
  }

  // ------------------------------------------------------------------ tastiera
  const tasti = (e) => {
    const inCampo = e.target.closest?.('textarea, input, select, [contenteditable]');
    if (inCampo || document.querySelector('.velo')) return;
    if ((e.key === 'd' || e.key === 'D') && !e.ctrlKey && !e.metaKey) {
      const s = selezioneNelTesto();
      if (s && s.testo.split(/\s+/).length <= 3) { e.preventDefault(); nascondiMenu(); definisci(s.testo, s.nodo); }
      return;
    }
    if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); btnPlay.click(); }
    else if (e.key === 'ArrowRight' && !e.shiftKey && lettore.stato !== 'fermo') { e.preventDefault(); lettore.frase(1); }
    else if (e.key === 'ArrowLeft' && !e.shiftKey && lettore.stato !== 'fermo') { e.preventDefault(); lettore.frase(-1); }
    else if (e.key === 'ArrowRight' && e.shiftKey) { e.preventDefault(); lettore.paragrafo(1); }
    else if (e.key === 'ArrowLeft' && e.shiftKey) { e.preventDefault(); lettore.paragrafo(-1); }
  };
  document.addEventListener('keydown', tasti);
  pulizie.push(() => document.removeEventListener('keydown', tasti));

  // ------------------------------------------------------------------ dove andare all'apertura
  setTimeout(() => {
    if (query.q) {
      const el = document.getElementById(`q-${query.q}`);
      if (el) { el.scrollIntoView({ block: 'center' }); el.querySelector('textarea')?.focus({ preventScroll: true }); return; }
    }
    if (query.blocco && blocchiEl[query.blocco]) { blocchiEl[query.blocco].scrollIntoView(); return; }
    const ultimo = pl.ultimoBlocco;
    if (ultimo && blocchiEl[ultimo] && ultimo !== lez.blocchi[0]?.id) {
      const b = lez.blocchi.find((x) => x.id === ultimo);
      const banner = h('div.avviso-risposta.non-leggere', { style: { position: 'fixed', top: '110px', left: '50%', transform: 'translateX(-50%)', zIndex: 70, boxShadow: 'var(--ombra)' } },
        h('span', '📍 L\'ultima volta hai letto fino a: ', h('strong', b?.titolo || ultimo)),
        h('button.btn.btn-piccolo', { onclick: () => { banner.remove(); blocchiEl[ultimo].scrollIntoView({ behavior: 'smooth' }); } }, 'Riprendi da lì'),
        h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => banner.remove() }, '✕'));
      document.body.append(banner);
      setTimeout(() => banner.remove(), 15000);
      pulizie.push(() => banner.remove());
    }
  }, 100);

  return () => {
    lettore.stop();
    widgetRisposte.forEach((w) => w.annulla());
    pulizie.forEach((f) => { try { f(); } catch (_) { /* niente */ } });
  };
}
