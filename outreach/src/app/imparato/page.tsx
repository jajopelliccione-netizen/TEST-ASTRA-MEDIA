import { db } from '@/lib/db';
import { cambiaRegola } from '@/app/azioni';
import { dataLeggibile } from '@/lib/util';
import { andamento } from '@/worker/impara';

export const dynamic = 'force-dynamic';

export default async function Imparato() {
  const [regole, correzioni, settori] = await Promise.all([
    db.regola.findMany({ orderBy: { creataIl: 'desc' }, take: 50 }),
    db.correzione.count(),
    andamento(),
  ]);
  const contattati = settori.filter((s) => s.inviate > 0).sort((a, b) => b.interessati - a.interessati);

  return (
    <>
      <h1>Cosa ha imparato</h1>
      <p className="sottotitolo">
        Una volta al giorno il sistema rilegge le tue correzioni ({correzioni}) e le reazioni dei clienti, e
        aggiorna il modo in cui scrive. Prezzi e invii restano tuoi.
      </p>

      <div className="riquadro">
        <h2>Regole che si è dato</h2>
        {regole.length === 0 ? (
          <div className="vuoto">Ancora nessuna: impara appena correggi qualche bozza o arrivano le risposte.</div>
        ) : (
          regole.map((r) => (
            <section className="blocco" key={r.id} style={{ opacity: r.attiva ? 1 : 0.55 }}>
              <p>
                <strong>{r.testo}</strong>
              </p>
              <p className="secondario">
                Perché: {r.motivo || 'non indicato'} · {dataLeggibile(r.creataIl)}
                {r.attiva ? '' : r.annullata ? ' · annullata da te' : ' · tolta dal sistema'}
              </p>
              <form action={cambiaRegola}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="attiva" value={r.attiva ? 'no' : 'si'} />
                <button className="btn piccolo" type="submit">
                  {r.attiva ? 'Annulla' : 'Riattiva'}
                </button>
              </form>
            </section>
          ))
        )}
      </div>

      <div className="riquadro" style={{ marginTop: 16 }}>
        <h2>Chi risponde meglio</h2>
        {contattati.length === 0 ? (
          <div className="vuoto">Nessuna email vera ancora inviata.</div>
        ) : (
          contattati.map((s) => (
            <div className="dato" key={s.settore}>
              <span className="chiave">{s.settore}</span>
              <span className="valore">
                {s.inviate} contattati · {s.risposte} risposte · {s.interessati} interessati
              </span>
            </div>
          ))
        )}
      </div>
    </>
  );
}
