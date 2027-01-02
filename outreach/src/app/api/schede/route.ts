/** Ogni cinque minuti: manda una prima email gia' approvata, se tocca a lei, oppure cerca attivita' e prepara una bozza. */
import { segretoGiusto } from '@/lib/segreto';
import { preparaSchede } from '@/worker/automatico';

export const dynamic = 'force-dynamic';

export async function POST(richiesta: Request) {
  if (!segretoGiusto(richiesta.headers.get('authorization')))
    return Response.json({ errore: 'Non autorizzato' }, { status: 401 });
  try {
    return Response.json(await preparaSchede());
  } catch (e) {
    return Response.json({ errore: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
