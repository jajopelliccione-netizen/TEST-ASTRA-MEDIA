import { db } from '@/lib/db';
import { cambiaRegola, dimenticaCorrezione, salvaStile } from '@/app/azioni';
import { ChiediAdattamento } from '@/componenti/Sfondo';
import { serveAdattare } from '@/worker/adatta';
import { dataLeggibile } from '@/lib/util';
import { andamento, richiestaDi } from '@/worker/impara';

export const dynamic = 'force-dynamic';

export default async function Imparato() {
  const [call, clienti, regole, correzioni, settori, stile, ultime, serve] = await Promise.all([
    db.lead.count({ where: { call: { some: { stato: { not: 'ANNULLATA' } } } } }),
    db.lead.count({ where: { stato: 'CLIENTE' } }),
    db.regola.findMany({ orderBy: { creataIl: 'desc' }, take: 50 }),
    db.correzione.count(),
    andamento(),
    db.impostazione.findMany({ where: { chiave: { in: ['stile_mio', 'stile_imparato'] } } }),
    db.correzione.findMany({ orderBy: { creataIl: 'desc' }, take: 10 }),
    serveAdattare(),
  ]);
  const valore = (k: string) => stile.find((s) => s.chiave === k)?.valore ?? '';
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
        Ogni correzione che fai ({correzioni} finora) conta già dalla prossima email. Una volta al giorno rilegge
        anche le reazioni dei clienti. Prezzi e invii restano tuoi.
      </p>

      <ChiediAdattamento serve={serve} rinfresca />

      <div className="riquadro">
        <h2>Riassunto: come vuoi i messaggi</h2>
        <p className="secondario">Chi scrive le email lo legge prima di ognuna. Si aggiorna a ogni tua correzione.</p>
        {valore('stile_imparato') ? (
          <ul style={{ margin: '12px 0 0', paddingLeft: 20, display: 'grid', gap: 6 }}>
            {valore('stile_imparato').split('\n').map((riga) => (
              <li key={riga}>{riga.replace(/^- /, '')}</li>
            ))}
          </ul>
        ) : (
          <div className="vuoto">
            {correzioni ? 'Lo sto preparando dalle correzioni che hai già fatto.' : 'Appare dopo la tua prima correzione.'}
          </div>
        )}
      </div>

      <div className="riquadro" style={{ marginTop: 16 }}>
        <h2>Aggiungi con parole tue</h2>
        <form action={salvaStile}>
          <div className="campo">
            <label htmlFor="stile">Vale sempre, più di tutto il resto</label>
            <textarea
              id="stile"
              name="stile"
              defaultValue={valore('stile_mio')}
              placeholder="Es. frasi corte, tono diretto e simpatico, niente paroloni. Non dire mai «soluzioni»."
            />
          </div>
          <button className="btn principale" type="submit">
            Salva
          </button>
        </form>

        {ultime.length > 0 && (
          <section className="blocco" style={{ marginTop: 18 }}>
            <h3>Ultime correzioni</h3>
            {ultime.map((c) => (
              <div className="dato" key={c.id}>
                <span>{richiestaDi(c.dopo) ?? `Corretta a mano (${c.settore})`}</span>
                <form action={dimenticaCorrezione}>
                  <input type="hidden" name="id" value={c.id} />
                  <button className="btn piccolo" type="submit">
                    Dimentica
                  </button>
                </form>
              </div>
            ))}
          </section>
        )}
      </div>

      <div className="riquadro" style={{ marginTop: 16 }}>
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
