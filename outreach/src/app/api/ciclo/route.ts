/**
 * L'unico ingresso dal quale il ciclo automatico puo' essere avviato da
 * fuori: lo chiama il lavoro pianificato di Netlify (netlify/functions).
 *
 * E' l'unica rotta che il middleware lascia passare senza accesso, perche' un
 * lavoro pianificato non ha un cookie di sessione. Al posto del cookie c'e'
 * un segreto: CRON_SEGRETO, confrontato in tempo costante per non lasciare
 * capire dai tempi di risposta quanti caratteri iniziali sono giusti.
 *
 * Il danno possibile se il segreto trapelasse e' limitato per costruzione:
 * chi lo avesse puo' solo far partire un giro, che resta dentro il tetto
 * giornaliero e scrive soltanto ai lead trovati dal programma. Non puo'
 * far mandare email a indirizzi scelti da lui.
 */

import { timingSafeEqual } from 'node:crypto';
import { cicloAutomatico } from '@/worker/automatico';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function segretoGiusto(intestazione: string | null): boolean {
  const atteso = process.env.CRON_SEGRETO;
  // Senza segreto configurato la rotta resta chiusa: meglio un lavoro
  // pianificato che non parte di una rotta aperta a chiunque.
  if (!atteso || atteso.length < 24) return false;

  const ricevuto = intestazione?.replace(/^Bearer\s+/i, '').trim() ?? '';
  const a = Buffer.from(ricevuto);
  const b = Buffer.from(atteso);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(richiesta: Request) {
  if (!segretoGiusto(richiesta.headers.get('authorization'))) {
    return Response.json({ errore: 'Non autorizzato' }, { status: 401 });
  }

  try {
    const resoconto = await cicloAutomatico({
      maxInvii: Number(process.env.INVII_PER_GIRO) || 1,
      // La funzione pianificata che ci chiama viene interrotta a 30 secondi
      budgetMs: 22_000,
    });
    return Response.json(resoconto);
  } catch (e) {
    return Response.json(
      { errore: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
