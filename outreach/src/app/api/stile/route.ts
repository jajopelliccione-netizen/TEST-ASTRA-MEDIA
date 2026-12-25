/** Adatta una bozza per volta anche a pannello chiuso: la chiama il lavoro pianificato. */
import { segretoGiusto } from '@/lib/segreto';
import { adattaUnPasso } from '@/worker/adatta';

export const dynamic = 'force-dynamic';

export async function POST(richiesta: Request) {
  if (!segretoGiusto(richiesta.headers.get('authorization')))
    return Response.json({ errore: 'Non autorizzato' }, { status: 401 });
  const { fatto, restano } = await adattaUnPasso(true);
  return Response.json({ fatto, restano });
}
