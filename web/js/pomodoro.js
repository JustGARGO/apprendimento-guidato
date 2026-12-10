// Timer pomodoro: la fase di studio avanza solo con il tempo di studio ATTIVO; le pause con l'orologio.
import { imp } from './stato.js';
import { Attivita } from './attivita.js';
import { h, conferma } from './util.js';

let fase = 'fermo';   // 'fermo' | 'studio' | 'pausa'
let restante = 0;     // secondi (nel Flowtime, durante lo studio: secondi studiati, contati in avanti)
let promemoriaDato = false;
let studiatiFlow = 0;  // secondi studiati prima della pausa Flowtime
let ciclo = 0;        // cicli di studio completati
let tipoPausa = 'breve';
let overlay = null;
let timer = null;

const flow = () => imp().pomodoro.modalita === 'flowtime';
/** B37: minuti di pausa Flowtime per un certo tempo di studio (in secondi). */
export function pausaFlowtime(secondi, p = imp().pomodoro) {
  const min = Math.round(secondi / 60 / Math.max(2, p.flowFrazione || 5));
  return Math.min(p.flowPausaMax || 30, Math.max(p.flowPausaMin || 3, min));
}

export const Pomodoro = {
  get fase() { return fase; },
  /** Flowtime: la pausa la decidi tu quando senti di aver bisogno. */
  pausaOra() { if (fase === 'studio' && flow()) iniziaPausa(); },
  inPausa: () => fase === 'pausa',
  avvia() {
    const p = imp().pomodoro;
    if (!p.attivo) return;
    fase = 'studio'; restante = flow() ? 0 : p.studio * 60; promemoriaDato = false; aggiorna();
  },
  avviaSeServe() { if (fase === 'fermo' && imp().pomodoro.attivo && imp().pomodoro.avviaInLezione) Pomodoro.avvia(); },
  ferma() { fase = 'fermo'; chiudiOverlay(); aggiorna(); },
  saltaPausa() { iniziaStudio(); },
};
Attivita.impostaPausa(() => fase === 'pausa');

function iniziaStudio() {
  chiudiOverlay();
  fase = 'studio'; restante = flow() ? 0 : imp().pomodoro.studio * 60; promemoriaDato = false; aggiorna();
}

function iniziaPausa() {
  const p = imp().pomodoro;
  ciclo += 1;
  fase = 'pausa';
  if (flow()) {
    studiatiFlow = restante;
    tipoPausa = studiatiFlow >= 60 * 60 ? 'lunga' : 'breve';
    restante = pausaFlowtime(studiatiFlow, p) * 60;
  } else {
    tipoPausa = ciclo % Math.max(1, p.cicliPrimaDellaLunga) === 0 ? 'lunga' : 'breve';
    restante = (tipoPausa === 'lunga' ? p.pausaLunga : p.pausaBreve) * 60;
  }
  if (p.suono) suono();
  mostraOverlay();
  aggiorna();
}

function tickPomodoro() {
  if (fase === 'studio' && flow()) {
    if (Attivita.contesto && Attivita.attivoOra()) restante += 1;
    const p = imp().pomodoro;
    if (!promemoriaDato && p.flowPromemoria && restante >= p.flowPromemoria * 60) {
      promemoriaDato = true;
      if (p.suono) suono();
      mostraPromemoria();
    }
  } else if (fase === 'studio') {
    if (Attivita.contesto && Attivita.attivoOra()) restante -= 1;
    if (restante <= 0) iniziaPausa();
  } else if (fase === 'pausa') {
    restante -= 1;
    if (restante <= 0) {
      if (imp().pomodoro.suono) suono(2);
      iniziaStudio();
    }
  }
  aggiorna();
}

const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

function aggiorna() {
  const chip = document.getElementById('pomodoro-chip');
  if (!chip) return;
  if (fase === 'fermo' || !imp().pomodoro.attivo) { chip.classList.add('nascosto'); return; }
  chip.classList.remove('nascosto');
  chip.classList.toggle('pausa', fase === 'pausa');
  const attivo = fase === 'pausa' || (Attivita.contesto && Attivita.attivoOra());
  chip.classList.toggle('inattivo', !attivo);
  chip.textContent = fase === 'studio' ? (flow() ? `🌊 ${mmss(restante)} · pausa` : `🍅 ${mmss(restante)}`) : `☕ Pausa ${mmss(restante)}`;
  chip.title = fase === 'studio' && flow() ? `Flowtime: hai studiato ${mmss(restante)}. Clicca quando vuoi fare la pausa (${pausaFlowtime(restante)} min).` : '';
  if (overlay) overlay.querySelector('.grande').textContent = mmss(restante);
}

function mostraOverlay() {
  chiudiOverlay();
  const lunga = tipoPausa === 'lunga';
  overlay = h('div.pausa-pomodoro',
    h('div',
      h('div', { style: { fontSize: '56px' } }, lunga ? '🌿' : '☕'),
      h('h1', lunga ? 'Pausa lunga!' : 'Pausa!'),
      flow() ? h('p', { style: { fontSize: '19px' } }, `Hai studiato ${Math.round(studiatiFlow / 60)} minuti di fila: ti meriti ${Math.round(restante / 60)} minuti di pausa.`) : null,
      h('p', { style: { fontSize: '22px', maxWidth: '520px' } },
        lunga ? 'Hai studiato bene. Alzati, fai due passi, mangia qualcosa. Il cervello intanto sistema quello che hai letto.'
          : 'Alzati, bevi un po\' d\'acqua, guarda lontano dallo schermo.'),
      h('div.grande', mmss(restante)),
      h('p', { style: { opacity: 0.8 } }, 'Durante la pausa il tempo di studio non viene contato.'),
      h('div.riga-bottoni', { style: { justifyContent: 'center', marginTop: '20px' } },
        h('button.btn.btn-chiaro', { onclick: async () => { if (await conferma('Vuoi saltare la pausa? Le pause aiutano a ricordare meglio.', { si: 'Salta la pausa', no: 'Resto in pausa' })) iniziaStudio(); } }, 'Salta la pausa'),
        h('button.btn.btn-chiaro', { onclick: () => { Pomodoro.ferma(); } }, 'Ferma il pomodoro'))));
  document.body.append(overlay);
}
function chiudiOverlay() { if (overlay) { overlay.remove(); overlay = null; } }

let promemoria = null;
function mostraPromemoria() {
  promemoria?.remove();
  promemoria = h('div.promemoria-flow',
    h('strong', '🌊 Stai studiando da tanto!'),
    h('span', `Quando finisci il paragrafo, fai una pausa di ${pausaFlowtime(restante)} minuti.`),
    h('div.riga-bottoni',
      h('button.btn.btn-piccolo', { onclick: () => { promemoria.remove(); promemoria = null; iniziaPausa(); } }, '☕ Pausa adesso'),
      h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => { promemoria.remove(); promemoria = null; } }, 'Ancora un po\'')));
  document.body.append(promemoria);
}

function suono(volte = 1) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < volte * 2; i++) {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = i % 2 ? 660 : 880; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.35);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.35 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.35 + 0.3);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.35); o.stop(ctx.currentTime + i * 0.35 + 0.32);
    }
  } catch (_) { /* niente audio */ }
}

export function initPomodoro() {
  const chip = document.getElementById('pomodoro-chip');
  chip.addEventListener('click', async () => {
    if (fase === 'studio' && flow()) {
      const r = await conferma(`Hai studiato ${mmss(restante)} di fila. Vuoi fare adesso la pausa di ${pausaFlowtime(restante)} minuti?`, { si: '☕ Pausa adesso', no: 'Continuo a studiare' });
      if (r) iniziaPausa();
    } else if (fase === 'studio' && await conferma('Vuoi fermare il timer pomodoro?', { si: 'Ferma', no: 'Continua' })) Pomodoro.ferma();
    else if (fase === 'pausa') mostraOverlay();
  });
  clearInterval(timer);
  timer = setInterval(tickPomodoro, 1000);
}
