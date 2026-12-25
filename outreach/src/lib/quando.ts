/**
 * Quando parte un'email: le regole di `lavoraCoda`, usate anche per dirlo prima.
 *
 * Le prime email escono una ogni mezz'ora. Le risposte partono in
 * fretta ma non all'istante: qualche minuto, ogni volta diverso, e mai in punto.
 */
import { adessoInItalia, momentoAdatto } from './calendario';

const MINUTO = 60_000;
const CINQUE = 5 * MINUTO;
const MEZZORA = 30 * MINUTO;

/** Sempre lo stesso numero fra `da` e `a` per la stessa email, ma diverso dalle altre. */
function fra(id: string, da: number, a: number): number {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return da + (((h ^ (h >>> 13)) >>> 0) % (a - da + 1));
}

/**
 * Da quando puo' partire una risposta scritta alle `arrivo`: fra 4 e 12 minuti,
 * piu' il tempo del giro. Fuori orario e nei festivi si passa alla prima mattina
 * lavorativa, ma non alle nove in punto.
 */
export function partenza(id: string, arrivo: Date): Date {
  const attesa = fra(id, 4, 12);
  const dopo = new Date(arrivo.getTime() + attesa * MINUTO);
  if (momentoAdatto(arrivo) && momentoAdatto(dopo)) return dopo;
  let t = Math.ceil((momentoAdatto(arrivo) ? dopo : arrivo).getTime() / CINQUE) * CINQUE;
  while (!momentoAdatto(new Date(t))) t += CINQUE;
  return new Date(t + fra(`${id}#`, 5, 40) * MINUTO);
}

/**
 * Le risposte: una per giro, ai minuti 2, 7, 12… Le prime email: una ogni
 * mezz'ora dalle 7:00 alle 16:30 UTC, fino al tetto del giorno. Sono i `crons`
 * di wrangler.jsonc. Gli elenchi arrivano nell'ordine di uscita.
 */
export function prevedi(
  { risposte, prime, giaOggi, tetto }: { risposte: Array<{ id: string; dal: Date }>; prime: string[]; giaOggi: number; tetto: number },
  adesso = new Date(),
): Map<string, Date> {
  const quando = new Map<string, Date>();
  const p = [...prime];
  let r = [...risposte];
  let giorno = adessoInItalia(adesso).giorno;
  let partite = giaOggi;
  const inizio = Math.floor(adesso.getTime() / MEZZORA) * MEZZORA;
  // Sessanta giorni: oltre, una data non vorrebbe dire niente
  for (let i = 0; i < 12 * 24 * 60 && (r.length || p.length); i++) {
    const t = inizio + i * CINQUE;
    const giro = new Date(t);
    if (!momentoAdatto(giro)) continue;
    const oggi = adessoInItalia(giro).giorno;
    if (oggi !== giorno) [giorno, partite] = [oggi, 0];
    const ora = giro.getUTCHours();
    if (t % MEZZORA === 0 && giro > adesso && ora >= 7 && ora <= 16 && p.length && partite < tetto) {
      quando.set(p.shift()!, giro);
      partite++;
    }
    const giroRisposte = new Date(t + 2 * MINUTO);
    const tocca = giroRisposte > adesso ? r.find((x) => x.dal <= giroRisposte) : undefined;
    if (tocca) {
      quando.set(tocca.id, giroRisposte);
      r = r.filter((x) => x !== tocca);
    }
  }
  return quando;
}

/** "lunedì 28 dicembre alle 09:00" */
export function giornoEOra(d: Date): string {
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString('it-IT', { timeZone: 'Europe/Rome', ...o });
  return `${f({ weekday: 'long', day: 'numeric', month: 'long' })} alle ${f({ hour: '2-digit', minute: '2-digit' })}`;
}
