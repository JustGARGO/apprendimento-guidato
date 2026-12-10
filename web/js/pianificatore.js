// Calcoli del pianificatore di studio (senza interfaccia).
import { oggiISO, aggiungiGiorni, diffGiorni, daISO, num } from './util.js';

export const peso = (tipo) => (tipo === 'pieno' ? 1 : tipo === 'mezzo' ? 0.5 : 0);

/** Fine delle lezioni nuove = data esame - cuscinetto (escluso). */
export const fineStudio = (dataEsame, cuscinetto) => aggiungiGiorni(dataEsame, -cuscinetto);

/**
 * Calcolo principale.
 * dati: {dataEsame, cuscinetto, giorni:{iso:'pieno'|'mezzo'}, oreGiorno, minutiNecessari, lezioniRimanenti, minutiRipasso,
 *        imprevisti (0–0,5: quota dei giorni segnati che andrà persa per malattia, impegni, serate, imprevisti)}
 * giorniEq = giornate EFFETTIVE (segnate meno imprevisti): su queste si calcolano ore e lezioni al giorno.
 * Le grandezze mostrate come "giorni da segnare nel calendario" sono riportate ai giorni del calendario.
 */
export function calcola(dati, oggi = oggiISO()) {
  const fine = fineStudio(dati.dataEsame, dati.cuscinetto);
  const finestra = Math.max(0, diffGiorni(oggi, fine)); // giorni da oggi (incluso) a fine (escluso)
  let pieni = 0, mezzi = 0;
  for (const [d, t] of Object.entries(dati.giorni || {})) {
    if (d >= oggi && d < fine) { if (t === 'pieno') pieni += 1; else if (t === 'mezzo') mezzi += 1; }
  }
  const imprevisti = Math.min(0.5, Math.max(0, dati.imprevisti || 0));
  const k = 1 / (1 - imprevisti);              // da giorni effettivi a giorni da segnare nel calendario
  const giorniSegnati = pieni + 0.5 * mezzi;
  const giorniEq = giorniSegnati * (1 - imprevisti);
  const oreRipasso = (dati.minutiRipasso || 0) / 60;
  const oreLezioni = Math.max(0.25, dati.oreGiorno - oreRipasso);
  const disponibili = giorniEq * oreLezioni;
  const necessarie = dati.minutiNecessari / 60;
  const settimane = Math.max(1, finestra / 7);
  const ris = {
    fine, finestra, pieni, mezzi, giorniEq, giorniSegnati, imprevisti, giorniPersi: giorniSegnati - giorniEq,
    oreRipasso, oreLezioni, disponibili, necessarie, settimane,
    ok: necessarie <= disponibili && giorniEq > 0,
    margine: disponibili - necessarie,
    frequenza: giorniSegnati / settimane,
    lezioniGiornoConsigliate: giorniEq > 0 ? dati.lezioniRimanenti / giorniEq : null,
    oreGiornoNecessarie: giorniEq > 0 ? necessarie / giorniEq + oreRipasso : null,
  };
  if (finestra <= 0) { ris.impossibile = 'La data dell\'esame meno il cuscinetto è già passata: sposta la data o riduci il cuscinetto.'; return ris; }
  if (!ris.ok && giorniEq > 0) {
    const r = necessarie / disponibili;
    ris.r = r;
    ris.scenarioOre = { oreGiorno: oreLezioni * r + oreRipasso };
    const giorniB = giorniEq * r;
    ris.scenarioGiorni = {
      giorni: giorniB * k, frequenza: (giorniB * k) / settimane, possibile: giorniB * k <= finestra,
      giorniInPiu: (giorniB - giorniEq) * k,
    };
    ris.bilanciato = (t) => {
      const g = Math.min(finestra / k, giorniEq * Math.pow(r, t));   // giorni effettivi
      const oreLez = necessarie / g;
      return { giorni: g * k, giorniInPiu: (g - giorniEq) * k, frequenza: (g * k) / settimane, oreGiorno: oreLez + oreRipasso, lezioniGiorno: dati.lezioniRimanenti / g };
    };
  } else if (giorniEq === 0) {
    ris.ok = false;
    ris.nessunGiorno = true;
  }
  return ris;
}

/** Data in cui si finisce, studiando `lezioniGiorno` lezioni nelle giornate scelte
 *  (con `imprevisti` = quota di giornate che si perderanno: il ritmo medio è più basso). */
export function dataFine(giorni, lezioniRimanenti, lezioniGiorno, oggi = oggiISO(), imprevisti = 0) {
  if (lezioniRimanenti <= 0) return oggi;
  const date = Object.keys(giorni).filter((d) => d >= oggi && giorni[d]).sort();
  let fatte = 0;
  for (const d of date) {
    fatte += lezioniGiorno * peso(giorni[d]) * (1 - imprevisti);
    if (fatte >= lezioniRimanenti - 1e-9) return d;
  }
  return null; // non bastano i giorni segnati
}

/** Obiettivo di oggi per un corso con piano. */
export function obiettivoOggi(corso, pc) {
  const p = pc.piano;
  if (!p) return null;
  const oggi = oggiISO();
  const completate = Object.values(pc.lezioni || {}).filter((l) => l.completata).length;
  const totale = corso.lezioni.length;
  if (completate >= totale && totale > 0) return { testo: 'Hai finito tutte le lezioni: ora è tempo di ripasso!', stato: 'finito', classe: 'verde' };
  let previste = p.completateAllaCreazione || 0;
  const resa = 1 - (p.imprevisti || 0);
  for (const [d, t] of Object.entries(p.giorni || {})) if (d >= p.creato && d < oggi) previste += p.lezioniAlGiorno * peso(t) * resa;
  previste = Math.min(totale, previste);
  const pesoOggi = peso(p.giorni?.[oggi]);
  const traguardo = Math.min(totale, previste + p.lezioniAlGiorno * pesoOggi);
  const diff = completate - previste;
  let stato, classe;
  if (diff >= 0.999) { stato = `avanti di ${num(diff)} ${diff >= 1.5 ? 'lezioni' : 'lezione'}`; classe = 'verde'; }
  else if (diff > -0.5) { stato = 'in linea con il piano'; classe = 'verde'; }
  else { stato = `indietro di ${num(-diff)} ${-diff >= 1.5 ? 'lezioni' : 'lezione'}`; classe = -diff > p.lezioniAlGiorno ? 'rosso' : 'giallo'; }
  let testo;
  if (!pesoOggi) testo = 'oggi non è un giorno di studio delle lezioni nuove (puoi fare il ripasso).';
  else if (completate >= Math.ceil(traguardo - 1e-9)) testo = `obiettivo di oggi raggiunto (${completate} lezioni completate).`;
  else testo = `oggi l'obiettivo è arrivare a ${num(traguardo)} ${Math.abs(traguardo - 1) < 1e-9 ? 'lezione completata' : 'lezioni completate'} (ora ${completate}).`;
  const giorniEsame = diffGiorni(oggi, p.dataEsame);
  return { testo, stato, classe, diff, completate, previste, traguardo, giorniEsame, indietroMolto: diff < -Math.max(1, p.lezioniAlGiorno * 2) };
}

/** Lunedì della settimana di una data. */
export function lunedi(iso) {
  const d = daISO(iso);
  const g = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - g);
  return oggiISO(d);
}
