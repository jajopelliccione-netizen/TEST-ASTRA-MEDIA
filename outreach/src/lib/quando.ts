/**
 * Quando parte un'email: le regole di `lavoraCoda`, usate anche per dirlo prima.
 *
 * Le prime email escono una ogni mezz'ora, o quante ne ha scelte il
 * titolare per quel giorno, distribuite sulla giornata. Le risposte partono in
 * fretta ma non all'istante: qualche minuto, ogni volta diverso, e mai in punto.
 */
import { adessoInItalia, feriale, momentoAdatto } from './calendario';

const MINUTO = 60_000;
const CINQUE = 5 * MINUTO;
/** I giri di una giornata, dalle 9:00 alle 18:00. */
const GIRI = 108;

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

/** Quante prime email in un giorno preciso: vale solo per quello. `da` e `gia`: giro e invii al momento della scelta. */
export type Piano = { giorno: string; quante: number; da: number; gia: number };

/** Le 9:00 italiane di quel giorno. */
function apertura(giorno: string): number {
  const t = Date.parse(`${giorno}T08:00:00Z`);
  return adessoInItalia(new Date(t)).ora === '09:00' ? t : t - 60 * MINUTO;
}
const giornoDopo = (giorno: string) => new Date(Date.parse(`${giorno}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** I giri delle prime email sono ai minuti 4, 9, 14… */
const giroPrime = (inizio: number, n: number) => inizio + n * CINQUE + 4 * MINUTO;

/** A questo giro tocca a una prima email? `partite`: quante ne sono gia' uscite quel giorno. */
function tocca(n: number, piano: Piano | null, partite: number): boolean {
  if (!piano) return n % 6 === 0;
  const mancavano = piano.quante - piano.gia;
  const dovute = Math.min(mancavano, Math.floor(((n - piano.da) * mancavano) / (GIRI - piano.da)) + 1);
  return n >= piano.da && partite - piano.gia < dovute;
}

/** Lo stesso, per il giro in corso. Un minuto o due di ritardo non contano. */
export function toccaAdesso(piano: Piano | null, partite: number, adesso = new Date()): boolean {
  const { giorno } = adessoInItalia(adesso);
  const n = Math.floor((adesso.getTime() - apertura(giorno) - 2 * MINUTO) / CINQUE);
  return n >= 0 && n < GIRI && tocca(n, piano?.giorno === giorno ? piano : null, partite);
}

/** Il primo giorno in cui puo' ancora partire qualcosa, da quale giro e quante ce ne stanno. */
export function primoGiorno(adesso = new Date()): { giorno: string; da: number; posti: number; normali: number } {
  for (let giorno = adessoInItalia(adesso).giorno; ; giorno = giornoDopo(giorno)) {
    if (!feriale(giorno)) continue;
    const inizio = apertura(giorno);
    let da = 0;
    while (da < GIRI && giroPrime(inizio, da) <= adesso.getTime()) da++;
    if (da < GIRI) return { giorno, da, posti: GIRI - da, normali: Math.ceil(GIRI / 6) - Math.ceil(da / 6) };
  }
}

/**
 * Le risposte: una per giro, ai minuti 2, 7, 12… Le prime email ai minuti 4, 9, 14…
 * quando `tocca`. Sono i `crons` di wrangler.jsonc. Gli elenchi arrivano
 * nell'ordine di uscita.
 */
export function prevedi(
  { risposte, prime, piano = null, partite = 0 }: {
    risposte: Array<{ id: string; dal: Date }>;
    prime: string[];
    piano?: Piano | null;
    partite?: number;
  },
  adesso = new Date(),
): Map<string, Date> {
  const quando = new Map<string, Date>();
  let prossima = 0;
  let r = [...risposte];
  const oggi = adessoInItalia(adesso).giorno;
  // Sessanta giorni: oltre, una data non vorrebbe dire niente
  for (let g = 0, giorno = oggi; g < 60 && (r.length || prossima < prime.length); g++, giorno = giornoDopo(giorno)) {
    if (!feriale(giorno)) continue;
    const inizio = apertura(giorno);
    const suo = piano?.giorno === giorno ? piano : null;
    let uscite = giorno === oggi ? partite : 0;
    for (let n = 0; n < GIRI; n++) {
      const giroRisposte = new Date(inizio + n * CINQUE + 2 * MINUTO);
      const pronta = giroRisposte > adesso ? r.find((x) => x.dal <= giroRisposte) : undefined;
      if (pronta) {
        quando.set(pronta.id, giroRisposte);
        r = r.filter((x) => x !== pronta);
      }
      const giro = new Date(giroPrime(inizio, n));
      if (giro > adesso && prossima < prime.length && tocca(n, suo, uscite)) {
        quando.set(prime[prossima++], giro);
        uscite++;
      }
    }
  }
  return quando;
}

/** "lunedì 28 dicembre alle 09:00" */
export function giornoEOra(d: Date): string {
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString('it-IT', { timeZone: 'Europe/Rome', ...o });
  return `${f({ weekday: 'long', day: 'numeric', month: 'long' })} alle ${f({ hour: '2-digit', minute: '2-digit' })}`;
}
