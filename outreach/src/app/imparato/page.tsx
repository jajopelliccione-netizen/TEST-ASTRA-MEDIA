import { db } from '@/lib/db';
import { cambiaRegola, dimenticaCorrezione, salvaStile } from '@/app/azioni';
import { ChiediAdattamento } from '@/componenti/Sfondo';
import { serveAdattare } from '@/worker/adatta';
import { dataBreve } from '@/lib/util';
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
    ['Risposte', somma('risposte')],
    ['Interessati', somma('interessati')],
    ['Call', call],
    ['Clienti', clienti],
  ];

  return (
    <>
      <header className="testata">
        <h1>Imparato</h1>
        <p className="sottotitolo">Ogni tua correzione vale già dalla prossima email.</p>
      </header>

      <ChiediAdattamento serve={serve} rinfresca />

      <div className="pila">
        <div className="riquadro">
          <h2>Come scrive per te</h2>
          {valore('stile_imparato') ? (
            <ul className="punti">
              {valore('stile_imparato').split('\n').map((riga) => (
                <li key={riga}>{riga.replace(/^- /, '')}</li>
              ))}
            </ul>
          ) : (
            <p className="tenue">
              {correzioni ? 'Lo sto preparando dalle tue correzioni.' : 'Appare dopo la tua prima correzione.'}
            </p>
          )}
          <details className="piega" open={Boolean(valore('stile_mio')) || undefined}>
            <summary>Aggiungi una regola tua</summary>
            <form action={salvaStile} className="pila">
              <textarea
                id="stile"
                name="stile"
                aria-label="Le tue regole di stile"
                defaultValue={valore('stile_mio')}
                placeholder="Frasi corte, tono diretto. Non dire mai «soluzioni»."
              />
              <div>
                <button className="btn" type="submit">
                  Salva
                </button>
              </div>
            </form>
          </details>
        </div>

        <div className="riquadro">
          <h2>Risultati</h2>
          <div className="numeri">
            {tappe.map(([nome, n]) => (
              <div key={nome}>
                <b>{n}</b>
                <span className="tenue">{nome}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="elenco">
          <details className="piega">
            <summary>
              Le tue correzioni <span className="tenue">{correzioni}</span>
            </summary>
            <div>
              {ultime.length === 0 && <p className="tenue">Ancora nessuna.</p>}
              {ultime.map((c) => (
                <div className="dato testo" key={c.id}>
                  <span>{richiestaDi(c.dopo) ?? `Corretta a mano (${c.settore})`}</span>
                  <form action={dimenticaCorrezione}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="btn piccolo" type="submit">
                      Dimentica
                    </button>
                  </form>
                </div>
              ))}
            </div>
          </details>

          <details className="piega">
            <summary>
              Regole che si è dato <span className="tenue">{regole.filter((r) => r.attiva).length}</span>
            </summary>
            <div>
              {regole.length === 0 && <p className="tenue">Ancora nessuna.</p>}
              {regole.map((r) => (
                <div className="dato testo" key={r.id} style={{ opacity: r.attiva ? 1 : 0.6 }}>
                  <div>
                    {r.testo}
                    <p className="nota">
                      {r.motivo || 'Motivo non indicato'} · {dataBreve(r.creataIl)}
                      {r.attiva ? '' : r.annullata ? ' · annullata da te' : ' · tolta dal sistema'}
                    </p>
                  </div>
                  <form action={cambiaRegola}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="attiva" value={r.attiva ? 'no' : 'si'} />
                    <button className="btn piccolo" type="submit">
                      {r.attiva ? 'Annulla' : 'Riattiva'}
                    </button>
                  </form>
                </div>
              ))}
            </div>
          </details>

          <details className="piega">
            <summary>Chi risponde meglio</summary>
            <div>
              {contattati.length === 0 && <p className="tenue">Nessuna email inviata, per ora.</p>}
              {contattati.map((s) => (
                <div className="dato testo" key={s.settore}>
                  <span>{s.settore}</span>
                  <span className="tenue">
                    {s.risposte} risposte su {s.inviate} · {s.interessati} interessati
                  </span>
                </div>
              ))}
            </div>
          </details>
        </div>
      </div>
    </>
  );
}
