import Link from 'next/link';
import { riprendiCliente } from '@/app/azioni';
import { ProssimiInvii } from '@/componenti/ProssimiInvii';
import { InviaSubito } from '@/componenti/InviaSubito';
import { ModuloAutomatico } from '@/componenti/ModuloAutomatico';
import { ProvaConversazione } from '@/componenti/ProvaConversazione';
import { db } from '@/lib/db';
import { adessoInItalia } from '@/lib/calendario';
import { giornoEOra, primoGiorno } from '@/lib/quando';
import { leggiAuto, leggiPiano, uscite } from '@/worker/auto';
import { inviateOggi } from '@/worker/invio';
import { SETTORI_OSM } from '@/worker/ricerca';

export const dynamic = 'force-dynamic';

/** Quanti giorni elencare dopo il primo. */
const GIORNI_DOPO = 5;
const MOSTRATI = 80;
const nomeGiorno = (g: string) => {
  const t = new Date(`${g}T12:00:00Z`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return t[0].toUpperCase() + t.slice(1);
};

export default async function Automatico() {
  const [c, coda, piano, partite, quanti, affidati] = await Promise.all([
    leggiAuto(),
    uscite(),
    leggiPiano(),
    inviateOggi(),
    db.impostazione.count({ where: { chiave: { startsWith: 'auto:' } } }),
    db.impostazione.findMany({ where: { chiave: { startsWith: 'auto:' } }, take: MOSTRATI }),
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
  const prossima = (l: (typeof clienti)[number]) => {
    const quando = 'quando' in coda && l.bozze[0] ? coda.quando.get(l.bozze[0].id) : undefined;
    return quando ? `Prossima email ${giornoEOra(quando)}` : l.stato === 'APPROVATA' ? 'Prima email in coda' : 'Conversazione aperta';
  };
  const primo = primoGiorno();
  const oggi = primo.giorno === adessoInItalia().giorno;
  const gia = oggi ? partite : 0;
  const giorni = 'giorni' in coda ? coda.giorni : [];
  const dopo = giorni.filter(([g]) => g !== primo.giorno);
  const invii = {
    giorno: primo.giorno,
    nome: oggi ? 'Oggi' : nomeGiorno(primo.giorno),
    quante: piano?.giorno === primo.giorno ? piano.quante : gia + primo.normali,
    massimo: gia + primo.posti,
    gia,
    partono: giorni.find(([g]) => g === primo.giorno)?.[1] ?? 0,
    inCoda: 'inCoda' in coda ? coda.inCoda : 0,
    daSolo: c.acceso && c.daSolo,
    ferma: 'ferma' in coda ? coda.ferma : null,
    dopo: dopo.slice(0, GIORNI_DOPO).map(([g, quante]) => ({ nome: nomeGiorno(g), quante })),
    oltre: dopo.slice(GIORNI_DOPO).reduce((n, [, q]) => n + q, 0),
  };
  const invioVero = String(process.env.INVIO_ATTIVO).toLowerCase() === 'true';

  return (
    <>
      <header className="testata">
        <h1>Automatico</h1>
        <p className="sottotitolo">{c.daSolo ? 'Trova i clienti, scrive e risponde' : 'Segue i clienti che approvi'}, finché fissano una call o lasciano un numero.</p>
      </header>

      <div className="pila">
        {!invioVero && (
          <div className="avviso">
            <strong>Invio vero spento.</strong> Le email restano in coda.
          </div>
        )}
      </div>

      <h2 className="titoletto">Prossimi invii</h2>
      {/* La chiave rimonta il numero con quello salvato */}
      <ProssimiInvii d={invii} key={`${invii.giorno}/${invii.quante}`} />

      <h2 className="titoletto">Come lavora</h2>
      <div className="riquadro">
        <ModuloAutomatico c={c} />
      </div>

      <h2 className="titoletto">Clienti che segue</h2>
      <div className="elenco">
        {clienti.length === 0 ? (
          <div className="vuoto">{c.daSolo ? 'Nessuno, per ora. I prossimi arrivano da soli.' : 'Nessuno, per ora. Approvane uno in «Da inviare».'}</div>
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
        {quanti > affidati.length && <div className="vuoto">Altri {quanti - affidati.length} in «Clienti»</div>}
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
