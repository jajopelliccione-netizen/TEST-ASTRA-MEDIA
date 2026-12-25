/**
 * Ogni cinque minuti, dopo aver letto la posta: manda una risposta che ha finito
 * la sua attesa, oppure adatta una bozza allo stile, anche a pannello chiuso.
 */
import { segretoGiusto } from '@/lib/segreto';
import { lavoraCoda } from '@/worker/auto';
import { adattaUnPasso } from '@/worker/adatta';

export const dynamic = 'force-dynamic';

export async function POST(richiesta: Request) {
  if (!segretoGiusto(richiesta.headers.get('authorization')))
    return Response.json({ errore: 'Non autorizzato' }, { status: 401 });
  const risposte = await lavoraCoda('risposte').catch((e) => {
    console.error('risposte:', e instanceof Error ? e.message : e);
    return 0;
  });
  if (risposte) return Response.json({ risposte });
  const { fatto, restano } = await adattaUnPasso(true);
  return Response.json({ fatto, restano });
}
