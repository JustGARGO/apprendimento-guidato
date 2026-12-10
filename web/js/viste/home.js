import { h, durata, enc } from '../util.js';
import { stato, imp, gen, testoSaluto, secondiTotali, secondiOggi } from '../stato.js';
import { Attivita } from '../attivita.js';
import { statoOggi, serie } from '../ripasso.js';
import { api } from '../api.js';
import * as Palestra from '../palestra.js';

function anello(frazione) {
  const r = 70, c = 2 * Math.PI * r;
  const svg = `<svg class="anello" viewBox="0 0 170 170">
    <circle class="sfondo" cx="85" cy="85" r="${r}" fill="none" stroke-width="16"/>
    <circle class="valore" cx="85" cy="85" r="${r}" fill="none" stroke-width="16" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, frazione))}" transform="rotate(-90 85 85)"/>
    <text x="85" y="92" text-anchor="middle" font-size="30" font-weight="700">${Math.round(Math.min(1, frazione) * 100)}%</text>
  </svg>`;
  return h('div', { html: svg });
}

/** B30: anello con le ore studiate oggi al centro (stile "Bello"). */
function anelloOre(frazione, testo) {
  const r = 78, c = 2 * Math.PI * r;
  const svg = `<svg class="anello anello-bello" viewBox="0 0 190 190">
    <defs><linearGradient id="grad-anello" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FF8FB1"/><stop offset="55%" stop-color="#B57BFF"/><stop offset="100%" stop-color="#6FA8FF"/></linearGradient></defs>
    <circle class="sfondo" cx="95" cy="95" r="${r}" fill="none" stroke-width="18"/>
    <circle cx="95" cy="95" r="${r}" fill="none" stroke="url(#grad-anello)" stroke-width="18" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, frazione))}" transform="rotate(-90 95 95)" style="transition: stroke-dashoffset .8s"/>
    <text x="95" y="92" text-anchor="middle" font-size="27" font-weight="800">${testo}</text>
    <text x="95" y="120" text-anchor="middle" font-size="15" class="sotto">oggi · ${Math.round(Math.min(1, frazione) * 100)}%</text>
  </svg>`;
  return h('div.anello-wrap', { html: svg });
}
const oreBrevi = (sec) => { const m = Math.round(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`; };

// B51: avviso nella home quando c'è una versione nuova dell'app (controllo al massimo ogni 6 ore, lato server)
function bannerAggiornamento() {
  const b = h('div.banner-aggiornamento', { hidden: true });
  api.get('/api/aggiornamenti').then((r) => {
    if (!r.nuova) return;
    b.hidden = false;
    b.append(h('span', `🎉 È uscita una nuova versione dell'app (${r.ultima}).`), h('a.btn.btn-piccolo', { href: '#/impostazioni/aggiornamenti' }, 'Vedi le novità e aggiorna'));
  }).catch(() => {});
  return b;
}

export async function mostra(vista) {
  const p = stato.profilo;
  const bello = (imp().interfaccia?.stileHome || 'bello') !== 'semplice';
  const obiettivo = (imp().studio.oreGiorno || 4) * 3600;
  const oggi = Attivita.oggi();
  const resta = Math.max(0, obiettivo - oggi);
  const rip = statoOggi();
  const ser = serie();

  const ultimo = stato.progresso.ultimo;
  let continua = null;
  if (ultimo && ultimo.corso && ultimo.lezione) {
    continua = h('a.azione-grande', { href: `#/corso/${enc(ultimo.corso)}/lezione/${enc(ultimo.lezione)}` },
      h('span.icona', '📖'), h('strong', 'Riprendi da dove hai lasciato'),
      h('span', ultimo.titolo || ultimo.lezione), h('span.aiuto', ultimo.corsoTitolo || ultimo.corso));
  }

  const ripasso = h(`a.azione-grande${rip.completato ? '.ripasso-fatto' : ''}`, { href: '#/ripasso' },
    h('span.icona', rip.completato ? '✅' : '🔁'),
    h('strong', 'Ripasso di oggi'),
    rip.totale === 0 ? h('span', 'Oggi non c\'è niente da ripassare.')
      : rip.completato ? h('span', `Fatto! ${rip.totale} schede ripassate.`)
        : h('span', `${rip.totale - rip.fatte} schede da ripassare (circa ${rip.minuti} min)`),
    ser > 0 ? h('span.aiuto', `🔥 ${ser} ${ser === 1 ? 'giorno' : 'giorni'} di fila`) : null);

  // B68: Palestra delle parole (minuti a parte rispetto allo studio)
  const palSec = Palestra.secondiOggi(), palOb = Palestra.obiettivoSecondi(), palSerie = Palestra.serie();
  const palFatta = palSec >= palOb;
  const righePalestra = () => [
    h('span', palFatta ? `Fatto! ${Math.floor(palSec / 60)} minuti di parole oggi.` : `Oggi: ${Math.floor(palSec / 60)} di ${Math.round(palOb / 60)} minuti`),
    palSerie > 0 ? h('span.aiuto', `🔥 ${palSerie} ${palSerie === 1 ? 'giorno' : 'giorni'} di fila`) : h('span.aiuto', 'Esercizi sulle parole dei libri')];

  // B32: totale studiato (con i secondi di oggi non ancora salvati)
  const totale = secondiTotali() + Math.max(0, oggi - secondiOggi());

  if (bello) {
    const azione = (href, icona, titolo, ...righe) => h('a.azione-grande.azione-bella', { href },
      h('span.icona-grande', icona), h('strong.tit-centro', titolo), ...righe);
    vista.append(h('div.pagina.home-bella',
      bannerAggiornamento(),
      h('h1.saluto-grande', `${testoSaluto()}${p.nome ? ', ' + p.nome : ''}! `, h('span.saluto-emoji', '🌸')),
      h('div.home-oggi',
        anelloOre(oggi / obiettivo, oreBrevi(oggi)),
        h('div.home-oggi-testo',
          resta > 0
            ? h('div.mancano', h('span.mancano-icona', '⏳'), h('span', 'Ti mancano ', h('strong', durata(resta)), ` per il tuo obiettivo di ${imp().studio.oreGiorno} ore`))
            : h('div.mancano.raggiunto', h('span.mancano-icona', '🏆'), h('span', `Obiettivo di oggi raggiunto! ${gen('Bravissima', 'Bravissimo', 'Ottimo lavoro')}!`)),
          h('div.studiato-oggi', `☀️ Oggi hai studiato ${durata(oggi)}`),
          h('div.pillole',
            h('span.pillola.salvadanaio', { title: 'Tutto il tempo di studio attivo da quando usi l\'app' }, '🐷 ', h('span', 'In totale studiato finora: '), h('strong', durata(totale))),
            ser > 0 ? h('span.pillola.serie', `🔥 ${ser} ${ser === 1 ? 'giorno' : 'giorni'} di ripasso di fila`) : null),
          h('p.aiuto', 'Conta solo il tempo in cui studi davvero (lezioni, domande, ripasso). Se non fai niente per qualche minuto, il conteggio si ferma.'))),
      h('div.home-azioni.azioni-belle',
        azione('#/corsi', '🎓', 'Corsi', h('span', 'Scegli il corso e la lezione')),
        azione('#/ripasso', rip.completato ? '✅' : '🔁', 'Ripasso di oggi',
          rip.totale === 0 ? h('span', 'Oggi non c\'è niente da ripassare.')
            : rip.completato ? h('span', `Fatto! ${rip.totale} schede ripassate.`)
              : h('span', `${rip.totale - rip.fatte} schede da ripassare (circa ${rip.minuti} min)`)),
        ultimo && ultimo.corso && ultimo.lezione ? azione(`#/corso/${enc(ultimo.corso)}/lezione/${enc(ultimo.lezione)}`, '📖', 'Riprendi da dove hai lasciato',
          h('span', ultimo.titolo || ultimo.lezione), h('span.aiuto', ultimo.corsoTitolo || ultimo.corso)) : null,
        h(`a.azione-grande.azione-bella${palFatta ? '.ripasso-fatto' : ''}`, { href: '#/palestra' },
          h('span.icona-grande', palFatta ? '✅' : '🏋️'), h('strong.tit-centro', 'Palestra delle parole'), ...righePalestra()),
        azione('#/vocabolario', '📚', 'Vocabolario', h('span', `${Object.keys(stato.vocabolario.parole || {}).length} parole salvate`)),
        azione('#/stili', '🎨', 'Stili delle lezioni', h('span', stato.stili?.stili?.length ? `${stato.stili.stili.length} ${stato.stili.stili.length === 1 ? 'stile' : 'stili'} · test del livello` : 'Fai il test del livello delle lezioni'))),
      h('div#home-piani', { style: { marginTop: '22px' } })));
  } else vista.append(h('div.pagina',
    h('div.scheda.home-alto',
      anello(oggi / obiettivo),
      h('div',
        h('h1.saluto', `${testoSaluto()}${p.nome ? ', ' + p.nome : ''}!`),
        h('div.tempo-grande', `Oggi hai studiato ${durata(oggi)}`),
        h('p', { style: { fontSize: '19px', margin: '6px 0' } }, resta > 0
          ? `Ti mancano ${durata(resta)} per arrivare al tuo obiettivo di ${imp().studio.oreGiorno} ore.`
          : `Hai raggiunto il tuo obiettivo di oggi. ${gen('Bravissima', 'Bravissimo', 'Ottimo lavoro')}! 🎉`),
        h('p.aiuto', 'Conta solo il tempo in cui studi davvero (lezioni, domande, ripasso). Se non fai niente per qualche minuto, il conteggio si ferma.'))),
    h('div.home-azioni',
      h('a.azione-grande', { href: '#/corsi' }, h('span.icona', '🎓'), h('strong', 'Corsi'), h('span', 'Scegli il corso e la lezione')),
      ripasso,
      continua,
      h(`a.azione-grande${palFatta ? '.ripasso-fatto' : ''}`, { href: '#/palestra' }, h('span.icona', palFatta ? '✅' : '🏋️'), h('strong', 'Palestra delle parole'), ...righePalestra()),
      h('a.azione-grande', { href: '#/vocabolario' }, h('span.icona', '📚'), h('strong', 'Vocabolario'),
        h('span', `${Object.keys(stato.vocabolario.parole || {}).length} parole salvate`)),
      h('a.azione-grande', { href: '#/stili' }, h('span.icona', '🎨'), h('strong', 'Stili delle lezioni'), h('span', 'Test del livello e preset per creare i corsi'))),
    h('div#home-piani', { style: { marginTop: '22px' } })));

  // obiettivi di oggi per ogni corso con un piano
  try {
    const corsi = await api.corsi();
    const box = vista.querySelector('#home-piani');
    const { obiettivoOggi } = await import('../pianificatore.js');
    for (const c of corsi) {
      const pc = stato.progresso.corsi[c.id];
      if (!pc?.piano) continue;
      const ob = obiettivoOggi(c, pc);
      if (!ob) continue;
      box.append(h('a.scheda.carta-corso', { href: `#/corso/${enc(c.id)}`, style: { marginTop: '12px' } },
        h('strong', `📅 ${c.titolo}: `), ob.testo, ' ', h(`span.badge.${ob.classe}`, ob.stato)));
    }
  } catch (e) { console.warn(e); }
}
