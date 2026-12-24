/**
 * Un passo dell'adattamento delle bozze, chiesto dalla pagina aperta. Passa dal
 * middleware come le pagine: serve aver fatto l'accesso. Non spedisce niente.
 */
import { adattaUnPasso } from '@/worker/adatta';

export const dynamic = 'force-dynamic';

export async function POST() {
  return Response.json(await adattaUnPasso(true));
}
