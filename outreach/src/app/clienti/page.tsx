import Link from 'next/link';
import { db } from '@/lib/db';
import { STATI_LEAD, ETICHETTA_STATO, COLORE_STATO, type StatoLead } from '@/lib/tipi';
import { dataBreve } from '@/lib/util';

export const dynamic = 'force-dynamic';

export default async function Clienti({
  searchParams,
}: {
  searchParams: Promise<{ stato?: string; q?: string }>;
}) {
  const { stato, q } = await searchParams;

  const filtro: Record<string, unknown> = {};
  if (stato && stato !== 'tutti') filtro.stato = stato;
  if (q) {
    filtro.OR = [
      { ragioneSociale: { contains: q } },
      { citta: { contains: q } },
      { settore: { contains: q } },
    ];
  }

  const [lead, conteggi] = await Promise.all([
    db.lead.findMany({ where: filtro, orderBy: { aggiornatoIl: 'desc' }, take: 200 }),
    db.lead.groupBy({ by: ['stato'], _count: { _all: true } }),
  ]);
  const perStato = new Map(conteggi.map((c) => [c.stato, c._count._all]));
  const totale = conteggi.reduce((t, c) => t + c._count._all, 0);
  const dove = (s?: string) => {
    const p = new URLSearchParams({ ...(s && { stato: s }), ...(q && { q }) }).toString();
    return p ? `/clienti?${p}` : '/clienti';
  };

  return (
    <>
      <header className="testata">
        <h1>Clienti</h1>
      </header>

      <form method="get" role="search">
        <input
          className="cerca"
          type="search"
          name="q"
          defaultValue={q ?? ''}
          placeholder="Cerca per nome, città o settore"
          aria-label="Cerca"
        />
        {stato && <input type="hidden" name="stato" value={stato} />}
      </form>

      <nav className="filtri" aria-label="Filtra per stato">
        <Link href={dove()} aria-current={stato ? undefined : 'true'}>
          Tutti <b>{totale}</b>
        </Link>
        {STATI_LEAD.filter((s) => perStato.get(s) || s === stato).map((s) => (
          <Link key={s} href={dove(s)} aria-current={s === stato ? 'true' : undefined}>
            {ETICHETTA_STATO[s]} <b>{perStato.get(s) ?? 0}</b>
          </Link>
        ))}
      </nav>

      <div className="elenco">
        {lead.length === 0 ? (
          <div className="vuoto">
            <strong>{totale ? 'Nessun risultato' : 'Ancora nessun cliente'}</strong>
            {totale ? 'Prova con un altro nome o un altro filtro.' : 'Arrivano da soli, oppure aggiungine uno col +.'}
          </div>
        ) : (
          lead.map((l) => (
            <Link className="voce a-capo" href={`/lead/${l.id}`} key={l.id}>
              <div>
                <div className="nome">{l.ragioneSociale}</div>
                <div className="tenue">
                  {l.settore} · {l.citta} · {dataBreve(l.aggiornatoIl)}
                </div>
              </div>
              <span className="stato" style={{ '--c': COLORE_STATO[l.stato as StatoLead] } as React.CSSProperties}>
                {ETICHETTA_STATO[l.stato as StatoLead] ?? l.stato}
              </span>
            </Link>
          ))
        )}
      </div>
    </>
  );
}
