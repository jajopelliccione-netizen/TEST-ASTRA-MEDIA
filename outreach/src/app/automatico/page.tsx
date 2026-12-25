import Link from 'next/link';
import { riprendiCliente } from '@/app/azioni';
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
          bozze: { where: { stato: { in: ['IN_CODA', 'RISPOSTA_PRONTA'] } }, select: { id: true }, take: 1 },
        },
      })
    : [];
  const coda = clienti.some((l) => l.bozze.length) ? await uscite() : null;
  const prossima = (l: (typeof clienti)[number]) => {
    const quando = coda && 'quando' in coda && l.bozze[0] ? coda.quando.get(l.bozze[0].id) : undefined;
    return quando ? ` · prossima email ${giornoEOra(quando)}` : '';
  };
  const invioVero = String(process.env.INVIO_ATTIVO).toLowerCase() === 'true';

  return (
    <>
      <h1>Automatico</h1>
      <p className="sottotitolo">
        Approvi un cliente e da lì scrive e risponde lui, finché fissa una call o riceve un numero WhatsApp. Solo
        dal lunedì al venerdì, dalle 9 alle 18, mai nei festivi.
      </p>

      {!invioVero && (
        <div className="avviso info">
          <strong>Modalità prova.</strong> Le email dei clienti approvati restano in coda e non partono finché
          l&apos;invio vero è spento.
        </div>
      )}

      <div className="riquadro">
        <ModuloAutomatico c={c} />
      </div>

      <div className="riquadro" style={{ marginTop: 16 }}>
        <h2>Provalo: fai tu il cliente</h2>
        <p className="secondario" style={{ marginBottom: 12 }}>
          Non salva e non manda niente. Sotto ogni risposta leggi se l&apos;avrebbe mandata da solo.
        </p>
        <ProvaConversazione settori={Object.keys(SETTORI_OSM)} />
      </div>

      <div className="riquadro" style={{ marginTop: 16 }}>
        <h2>Clienti che sta seguendo</h2>
        {clienti.length === 0 ? (
          <div className="vuoto">Nessuno. In «Da inviare» premi «Approva: ci pensa lui».</div>
        ) : (
          clienti.map((l) => (
            <div className="dato" key={l.id}>
              <span className="chiave">
                <Link href={`/lead/${l.id}`}>{l.ragioneSociale}</Link> · {l.citta} ·{' '}
                {l.stato === 'APPROVATA' ? 'prima email in coda' : 'conversazione aperta'}
                {prossima(l)}
              </span>
              <form action={riprendiCliente}>
                <input type="hidden" name="leadId" value={l.id} />
                <button className="btn piccolo" type="submit">
                  Continuo io
                </button>
              </form>
            </div>
          ))
        )}
      </div>
    </>
  );
}
