/**
 * L'unico ingresso dal quale il ciclo automatico puo' essere avviato da
 * fuori: lo chiama il lavoro pianificato di Cloudflare (worker-cf.js).
 *
 * E' l'unica rotta che il middleware lascia passare senza accesso, perche' un
 * lavoro pianificato non ha un cookie di sessione. Al posto del cookie c'e'
 * un segreto: CRON_SEGRETO, confrontato in tempo costante per non lasciare
 * capire dai tempi di risposta quanti caratteri iniziali sono giusti.
 *
 * Chi avesse il segreto potrebbe solo anticipare una prima email gia' approvata,
 * negli orari consentiti.
 */

import { segretoGiusto } from '@/lib/segreto';
import { cicloAutomatico } from '@/worker/automatico';

export const dynamic = 'force-dynamic';

export async function POST(richiesta: Request) {
  if (!segretoGiusto(richiesta.headers.get('authorization'))) {
    return Response.json({ errore: 'Non autorizzato' }, { status: 401 });
  }

  try {
    const resoconto = await cicloAutomatico();
    return Response.json(resoconto);
  } catch (e) {
    return Response.json(
      { errore: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
