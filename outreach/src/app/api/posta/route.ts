/** Riceve dal lavoro pianificato (posta.js) una risposta arrivata in casella. */
import { segretoGiusto } from '@/lib/segreto';
import { registraRisposta } from '@/worker/risposte';

export const dynamic = 'force-dynamic';

export async function POST(richiesta: Request) {
  if (!segretoGiusto(richiesta.headers.get('authorization')))
    return Response.json({ errore: 'Non autorizzato' }, { status: 401 });
  return Response.json({ esito: await registraRisposta(new Uint8Array(await richiesta.arrayBuffer())) });
}
