import { db } from '@/lib/db';
import { cambiaRegola } from '@/app/azioni';
import { dataLeggibile } from '@/lib/util';
import { andamento } from '@/worker/impara';

export const dynamic = 'force-dynamic';

export default async function Imparato() {
  const [call, clienti, regole, correzioni, settori] = await Promise.all([
    db.lead.count({ where: { call: { some: { stato: { not: 'ANNULLATA' } } } } }),
    db.lead.count({ where: { stato: 'CLIENTE' } }),
    db.regola.findMany({ orderBy: { creataIl: 'desc' }, take: 50 }),
    db.correzione.count(),
    andamento(),
  ]);
  const contattati = settori.filter((s) => s.inviate > 0).sort((a, b) => b.interessati - a.interessati);

  const somma = (k: 'inviate' | 'risposte' | 'interessati') => settori.reduce((t, s) => t + s[k], 0);
  const contatti = somma('inviate');
  const tappe: Array<[string, number]> = [
    ['Contattati', contatti],
    ['Hanno risposto', somma('risposte')],
    ['Interessati', somma('interessati')],
    ['Call fissate', call],
    ['Clienti', clienti],
  ];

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
        <h2>Da contatto freddo a cliente</h2>
        {tappe.map(([nome, n]) => (
          <div className="dato" key={nome}>
            <span className="chiave">{nome}</span>
            <span className="valore">
              {n}
              {contatti > 0 && nome !== 'Contattati' ? ` · ${Math.round((n / contatti) * 100)}%` : ''}
            </span>
          </div>
        ))}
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
