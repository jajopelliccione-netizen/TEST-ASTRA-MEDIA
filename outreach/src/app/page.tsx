import Link from 'next/link';
import { db } from '@/lib/db';
import { giornoEOra } from '@/lib/quando';
import { STATI_LEAD, ETICHETTA_STATO, COLORE_STATO } from '@/lib/tipi';
import { dataLeggibile } from '@/lib/util';
import { uscite } from '@/worker/auto';
import { andamento } from '@/worker/impara';
import { inviateOggi } from '@/worker/invio';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const [stati, bozze, settori, call, prossimaCall, oggi, coda] = await Promise.all([
    db.lead.groupBy({ by: ['stato'], _count: { _all: true } }),
    db.bozzaEmail.groupBy({
      by: ['stato'],
      where: { stato: { in: ['DA_APPROVARE', 'RISPOSTA_PRONTA'] } },
      _count: { _all: true },
    }),
    andamento(),
    db.lead.count({ where: { call: { some: { stato: { not: 'ANNULLATA' } } } } }),
    db.call.findFirst({
      where: { stato: { in: ['DA_CONFERMARE', 'CONFERMATA'] }, inizio: { gte: new Date() } },
      orderBy: { inizio: 'asc' },
      include: { lead: { select: { ragioneSociale: true } } },
    }),
    inviateOggi(),
    uscite(),
  ]);

  const perStato = new Map(stati.map((s) => [s.stato, s._count._all]));
  const bozzeIn = (stato: string) => bozze.find((b) => b.stato === stato)?._count._all ?? 0;
  const somma = (k: 'inviate' | 'risposte' | 'interessati') => settori.reduce((t, s) => t + s[k], 0);
  const contattati = somma('inviate');
  const tappe: Array<[string, number]> = [
    ['Contattati', contattati],
    ['Hanno risposto', somma('risposte')],
    ['Interessati', somma('interessati')],
    ['Call fissate', call],
    ['Clienti', perStato.get('CLIENTE') ?? 0],
  ];
  const massimo = Math.max(1, ...tappe.map(([, n]) => n));

  // La prima email che partira' da sola
  const prima = 'quando' in coda ? [...coda.quando].sort((a, b) => a[1].getTime() - b[1].getTime())[0] : undefined;
  const prossima = prima
    ? await db.bozzaEmail.findUnique({
        where: { id: prima[0] },
        select: { lead: { select: { id: true, ragioneSociale: true } } },
      })
    : null;

  return (
    <>
      <header className="testata">
        <h1>Dashboard</h1>
      </header>

      <div className="tessere">
        <Link href="/approvazioni" className="tessera">
          <b>{bozzeIn('DA_APPROVARE')}</b>
          <span>Da approvare</span>
        </Link>
        <Link href="/risposte" className="tessera">
          <b>{bozzeIn('RISPOSTA_PRONTA')}</b>
          <span>Risposte pronte</span>
        </Link>
        <div className="tessera">
          <b>
            {oggi}
            <small> / {Number(process.env.INVII_MAX_GIORNO) || 25}</small>
          </b>
          <span>Partite oggi</span>
        </div>
      </div>

      <div className="pila" style={{ marginTop: 16 }}>
        <section className="riquadro">
          <h2>Da contatto a cliente</h2>
          <table className="imbuto">
            <tbody>
              {tappe.map(([nome, n], i) => (
                <tr key={nome}>
                  <th scope="row">{nome}</th>
                  <td>
                    <div style={{ width: `${(n / massimo) * 100}%` }} />
                  </td>
                  <td>{n}</td>
                  <td>{i > 0 && contattati > 0 ? `${Math.round((n / contattati) * 100)}%` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div className="elenco">
          {prima && prossima ? (
            <Link className="voce" href={`/lead/${prossima.lead.id}`}>
              <div>
                <div className="tenue">Prossima email</div>
                <div className="nome">{prossima.lead.ragioneSociale}</div>
                <div className="tenue">{giornoEOra(prima[1])}</div>
              </div>
            </Link>
          ) : (
            <Link className="voce" href="/automatico">
              <div>
                <div className="tenue">Prossima email</div>
                <div className="nome">
                  {'ferma' in coda ? `Tutto fermo: ${coda.ferma}` : 'Nessuna in programma'}
                </div>
              </div>
            </Link>
          )}
          {prossimaCall && (
            <Link className="voce" href={`/lead/${prossimaCall.leadId}`}>
              <div>
                <div className="tenue">Prossima call</div>
                <div className="nome">{prossimaCall.lead.ragioneSociale}</div>
                <div className="tenue">{dataLeggibile(prossimaCall.inizio)}</div>
              </div>
            </Link>
          )}
        </div>
      </div>

      <h2 className="titoletto">Clienti per stato</h2>
      <div className="tessere stati">
        <Link href="/clienti" className="tessera">
          <b>{stati.reduce((t, s) => t + s._count._all, 0)}</b>
          <span>In tutto</span>
        </Link>
        {STATI_LEAD.filter((s) => s !== 'SCARTATO' && s !== 'NON_CONTATTABILE').map((s) => (
          <Link key={s} href={`/clienti?stato=${s}`} className="tessera">
            <b>{perStato.get(s) ?? 0}</b>
            <span className="stato" style={{ '--c': COLORE_STATO[s] } as React.CSSProperties}>
              {ETICHETTA_STATO[s]}
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
