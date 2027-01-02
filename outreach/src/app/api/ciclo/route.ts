/** Ogni mezz'ora di giorno: una volta al giorno impara da correzioni e reazioni. Non manda email. */
import { segretoGiusto } from '@/lib/segreto';
import { impara } from '@/worker/impara';

export const dynamic = 'force-dynamic';

export async function POST(richiesta: Request) {
  if (!segretoGiusto(richiesta.headers.get('authorization')))
    return Response.json({ errore: 'Non autorizzato' }, { status: 401 });
  if (String(process.env.AUTOMATICO_ATTIVO).toLowerCase() !== 'true') return Response.json({ imparato: null });
  try {
    return Response.json({ imparato: await impara() });
  } catch (e) {
    return Response.json({ errore: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
