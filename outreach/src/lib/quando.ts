/** Quando partira' un'email in coda: le stesse regole di `lavoraCoda`, in avanti. */
import { adessoInItalia, momentoAdatto } from './calendario';

const MEZZORA = 30 * 60_000;
/** Il giro parte ogni mezz'ora dalle 7:00 alle 16:30 UTC: vedi `crons` in wrangler.jsonc. */
const giroAttivo = (d: Date) => d.getUTCHours() >= 7 && d.getUTCHours() <= 16 && momentoAdatto(d);

/**
 * Per ogni giro al massimo due email: prima le risposte, poi una sola prima
 * email, finche' non si arriva al tetto del giorno. Gli elenchi sono nell'ordine di uscita.
 */
export function prevedi(
  { risposte, prime, giaOggi, tetto }: { risposte: string[]; prime: string[]; giaOggi: number; tetto: number },
  adesso = new Date(),
): Map<string, Date> {
  const quando = new Map<string, Date>();
  const [r, p] = [[...risposte], [...prime]];
  let giorno = adessoInItalia(adesso).giorno;
  let partite = giaOggi;
  let t = Math.floor(adesso.getTime() / MEZZORA) * MEZZORA;
  // Sessanta giorni: oltre, una data non vorrebbe dire niente
  for (let i = 0; i < 48 * 60 && (r.length || p.length); i++) {
    t += MEZZORA;
    const giro = new Date(t);
    if (!giroAttivo(giro)) continue;
    const oggi = adessoInItalia(giro).giorno;
    if (oggi !== giorno) [giorno, partite] = [oggi, 0];
    const escono = r.splice(0, 2);
    if (escono.length < 2 && p.length && partite < tetto) {
      escono.push(p.shift()!);
      partite++;
    }
    escono.forEach((id) => quando.set(id, giro));
  }
  return quando;
}

/** "lunedì 28 dicembre alle 09:00" */
export function giornoEOra(d: Date): string {
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString('it-IT', { timeZone: 'Europe/Rome', ...o });
  return `${f({ weekday: 'long', day: 'numeric', month: 'long' })} alle ${f({ hour: '2-digit', minute: '2-digit' })}`;
}
