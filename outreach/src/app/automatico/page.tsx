import Link from 'next/link';
import { riprendiCliente } from '@/app/azioni';
import { InviaSubito } from '@/componenti/InviaSubito';
import { ModuloAutomatico } from '@/componenti/ModuloAutomatico';
import { ProvaConversazione } from '@/componenti/ProvaConversazione';
import { db } from '@/lib/db';
import { giornoEOra } from '@/lib/quando';
import { leggiAuto, uscite } from '@/worker/auto';
import { SETTORI_OSM } from '@/worker/ricerca';

export const dynamic = 'force-dynamic';

export default async function Automatico() {
  const [c, affidati] = await Promise.all([
    leggiAuto(),
    db.impostazione.findMany({ where: { chiave: { startsWith: 'auto:' } }, take: 80 }),
  ]);
  const clienti = affidati.length
    ? await db.lead.findMany({
        where: { id: { in: affidati.map((a) => a.chiave.slice(5)) } },
        select: {
          id: true,
          ragioneSociale: true,
          citta: true,
          stato: true,
          bozze: {
            where: { OR: [{ stato: 'IN_CODA' }, { stato: 'RISPOSTA_PRONTA', modelloLlm: { startsWith: 'auto:' } }] },
            select: { id: true },
            take: 1,
          },
        },
      })
    : [];
  const coda = clienti.some((l) => l.bozze.length) ? await uscite() : null;
  const prossima = (l: (typeof clienti)[number]) => {
    const quando = coda && 'quando' in coda && l.bozze[0] ? coda.quando.get(l.bozze[0].id) : undefined;
    return quando ? `Prossima email ${giornoEOra(quando)}` : l.stato === 'APPROVATA' ? 'Prima email in coda' : 'Conversazione aperta';
  };
  const invioVero = String(process.env.INVIO_ATTIVO).toLowerCase() === 'true';

  return (
    <>
      <header className="testata">
        <h1>Automatico</h1>
        <p className="sottotitolo">Segue i clienti che approvi finché fissano una call o lasciano un numero.</p>
      </header>

      <div className="pila">
        {!invioVero && (
          <div className="avviso">
            <strong>Invio vero spento.</strong> Le email restano in coda.
          </div>
        )}
        <div className="riquadro">
          <ModuloAutomatico c={c} />
        </div>
      </div>

      <h2 className="titoletto">Clienti che segue</h2>
      <div className="elenco">
        {clienti.length === 0 ? (
          <div className="vuoto">Nessuno, per ora. Approvane uno in «Da inviare».</div>
        ) : (
          clienti.map((l) => {
            const continuo = (
              <form action={riprendiCliente}>
                <input type="hidden" name="leadId" value={l.id} />
                <button className="btn piccolo" type="submit">
                  Continuo io
                </button>
              </form>
            );
            return (
              <div className="voce a-capo" key={l.id}>
                <Link href={`/lead/${l.id}`}>
                  <div className="nome">{l.ragioneSociale}</div>
                  <div className="tenue">{prossima(l)}</div>
                </Link>
                {invioVero && l.bozze.length > 0 ? (
                  <InviaSubito leadId={l.id} nome={l.ragioneSociale}>
                    {continuo}
                  </InviaSubito>
                ) : (
                  continuo
                )}
              </div>
            );
          })
        )}
      </div>

      <h2 className="titoletto">Mettilo alla prova</h2>
      <div className="elenco">
        <details className="piega">
          <summary>
            Fai tu il cliente
            <span className="tenue">non manda niente</span>
          </summary>
          <ProvaConversazione settori={Object.keys(SETTORI_OSM)} />
        </details>
      </div>
    </>
  );
}
