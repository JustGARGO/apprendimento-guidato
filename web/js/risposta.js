// Campo di risposta: dettatura vocale (Whisper locale) oppure scrittura a mano.
import { h, debounce, avviso } from './util.js';
import { avviaRegistrazione } from './registratore.js';
import { imp } from './stato.js';

export function creaRisposta({ valore = '', onSalva = () => {}, onInizio = () => {}, onFine = () => {}, info = {}, placeholder = 'La tua risposta… (premi 🎤 e parla, oppure scrivi qui)' } = {}) {
  const ta = h('textarea', { placeholder });
  ta.value = valore;
  const live = h('div.q-live');
  const livello = h('span.livello.nascosto', h('i'));
  const tempo = h('span.aiuto');
  const salvaDeb = debounce(() => onSalva(ta.value), 700);
  ta.addEventListener('input', salvaDeb);
  ta.addEventListener('focus', () => onInizio('scrittura'));

  let reg = null;
  let testoPrima = '';
  let timer = null;
  const btn = h('button.btn', { title: 'Rispondi a voce' }, '🎤 Rispondi a voce');

  async function ferma() {
    if (!reg) return;
    const r = reg; reg = null;
    clearInterval(timer);
    btn.disabled = true; btn.classList.remove('reg-attiva'); btn.textContent = '⏳ Trascrivo…';
    livello.classList.add('nascosto');
    const testo = await r.ferma();
    ta.value = [testoPrima, testo].filter((x) => x && x.trim()).join(' ');
    live.textContent = testo ? 'Puoi correggere il testo qui sopra se qualche parola è sbagliata.' : live.textContent;
    tempo.textContent = '';
    btn.disabled = false; btn.textContent = '🎤 Continua a voce';
    onSalva(ta.value);
    onFine();
  }

  btn.onclick = async () => {
    if (reg) { await ferma(); return; }
    onInizio('voce');
    testoPrima = ta.value.trim();
    const limite = (imp().studio.limiteRispostaMin || 3) * 60;
    try {
      btn.disabled = true;
      reg = await avviaRegistrazione({
        limiteSec: limite, info,
        onTesto: (t) => { ta.value = [testoPrima, t].filter((x) => x && x.trim()).join(' '); },
        onLivello: (x) => { livello.firstChild.style.width = `${Math.round(x * 100)}%`; },
        onStato: (s) => { live.textContent = s; },
        onLimite: () => { avviso('Tempo finito per questa risposta'); ferma(); },
      });
      btn.disabled = false; btn.classList.add('reg-attiva'); btn.textContent = '⏹ Ho finito di parlare';
      livello.classList.remove('nascosto');
      live.textContent = 'Ti ascolto… parla con calma. Il testo compare mentre parli.';
      const inizio = Date.now();
      timer = setInterval(() => {
        const resta = Math.max(0, limite - (Date.now() - inizio) / 1000);
        tempo.textContent = `⏱ ${Math.floor(resta / 60)}:${String(Math.floor(resta % 60)).padStart(2, '0')}`;
        if (resta <= 30) tempo.style.color = 'var(--rosso)';
      }, 500);
    } catch (e) {
      btn.disabled = false; reg = null;
      live.textContent = '⚠️ ' + e.message;
      onFine();
    }
  };

  const el = h('div.risposta', h('div.q-azioni', btn, livello, tempo,
    h('button.btn.btn-chiaro.btn-piccolo', { onclick: () => ta.focus() }, '✍️ Scrivi')), ta, live);
  return { el, textarea: ta, annulla: () => { if (reg) { reg.annulla(); reg = null; clearInterval(timer); } }, get valore() { return ta.value; } };
}
