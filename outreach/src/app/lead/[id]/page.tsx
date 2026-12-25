import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import {
  ETICHETTA_STATO,
  COLORE_STATO,
  ETICHETTA_FONTE,
  ETICHETTA_SOGGETTO,
  STATI_LEAD,
  type Fascia,
  type StatoLead,
  type Fonte,
  type TipoSoggetto,
} from '@/lib/tipi';
import { giudica } from '@/lib/giudizio';
import { FissaCall } from '@/componenti/FissaCall';
import { dataLeggibile, leggiJson, linkWhatsapp, oraItaliana } from '@/lib/util';
import { giornoEOra } from '@/lib/quando';
import { uscite } from '@/worker/auto';
import { cambiaStatoLead, eliminaLead, escludiContatto, preparaLead } from '@/app/azioni';

export const dynamic = 'force-dynamic';

export default async function DettaglioLead({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const lead = await db.lead.findUnique({
    where: { id },
    include: {
      analisi: true,
      bozze: { orderBy: { creataIl: 'desc' } },
      messaggi: { orderBy: { dataIl: 'asc' }, include: { estrazione: true } },
      call: { orderBy: { inizio: 'asc' } },
    },
  });
  if (!lead) notFound();

  const soppressione = lead.email
    ? await db.soppressione.findUnique({ where: { email: lead.email } })
    : null;

  // La prossima email: in coda con la sua data, oppure in attesa di una persona
  const prossima =
    lead.bozze.find((b) => b.stato === 'IN_CODA' || b.stato === 'RISPOSTA_PRONTA') ??
    lead.bozze.find((b) => b.stato === 'DA_APPROVARE');
  const daSola = prossima?.stato === 'IN_CODA' || prossima?.modelloLlm?.startsWith('auto:');
  const coda = daSola ? await uscite() : null;
  const quando = coda && 'quando' in coda ? coda.quando.get(prossima!.id) : undefined;

  const problemi = leggiJson<string[]>(lead.analisi?.problemi, []);
  const g = giudica(lead.stato, lead.messaggi);
  const haRisposto = lead.messaggi.some((m) => m.direzione === 'ENTRATA');
  const wa = haRisposto
    ? linkWhatsapp(
        lead.telefono,
        `Buongiorno, sono di Astra Agency. Le scrivo in merito alla mail sul sito di ${lead.ragioneSociale}.`,
      )
    : null;

  const ultimaRisposta = lead.messaggi.filter((m) => m.direzione === 'ENTRATA').at(-1);
  const altreBozze = lead.bozze.filter((b) => b.id !== prossima?.id);
  const a = lead.analisi;
  const siNo = (v: boolean | null | undefined) => (v == null ? '—' : v ? 'Sì' : 'No');

  return (
    <div className="larga">
      <Link href="/clienti" className="indietro">
        ‹ Clienti
      </Link>
      <header className="testata">
        <h1>{lead.ragioneSociale}</h1>
        <p className="sottotitolo">
          {lead.settore} · {lead.citta}
          {lead.provincia ? ` (${lead.provincia})` : ''}
        </p>
      </header>

      <div className="due-colonne">
        <div className="pila">
          {soppressione && (
            <div className="avviso pericolo">
              <strong>Da non contattare.</strong> È nella lista di esclusione ({soppressione.motivo}).
            </div>
          )}

          {prossima && !soppressione && (
            <section className="riquadro">
              <div>
                <p className="tenue">Prossima email</p>
                {quando ? (
                  <p className="grande-testo">{giornoEOra(quando)}</p>
                ) : daSola ? (
                  <p>È pronta ma ferma: {coda && 'ferma' in coda ? coda.ferma : 'non è fra quelle da spedire'}.</p>
                ) : (
                  <p className="grande-testo">
                    Aspetta il tuo sì in{' '}
                    <Link
                      href={prossima.stato === 'DA_APPROVARE' ? '/approvazioni' : '/risposte'}
                      className="collegamento"
                    >
                      {prossima.stato === 'DA_APPROVARE' ? 'Da inviare' : 'Risposte'}
                    </Link>
                  </p>
                )}
                {quando && <p className="nota">Parte da sola. L’orario può spostarsi di poco.</p>}
              </div>
              <details className="piega busta">
                <summary>
                  <div className="oggetto">{prossima.oggetto}</div>
                  <div className="anteprima">{prossima.corpo}</div>
                </summary>
                <div className="corpo" style={{ marginTop: 10 }}>
                  {prossima.corpo}
                </div>
              </details>
            </section>
          )}

          {!a && lead.messaggi.length === 0 && (
            <form action={preparaLead} className="riquadro">
              <input type="hidden" name="id" value={lead.id} />
              <button className="btn principale grande" type="submit">
                Analizza e scrivi l’email
              </button>
              <p className="nota">Guarda il sito e prepara la bozza. Non invia niente.</p>
            </form>
          )}

          <section className="riquadro">
            <h2>Conversazione</h2>
            {lead.messaggi.length === 0 ? (
              <p className="tenue">Ancora nessuna email.</p>
            ) : (
              <div className="chat">
                {lead.messaggi.map((m) => (
                  <div key={m.id} className={`fumetto ${m.direzione === 'ENTRATA' ? '' : 'mio'}`}>
                    <div className="corpo">{m.corpo}</div>
                    <p className="nota">{oraItaliana(m.dataIl)}</p>
                  </div>
                ))}
              </div>
            )}
            {haRisposto && (
              <FissaCall
                leadId={lead.id}
                fasce={leggiJson<Fascia[]>(ultimaRisposta?.estrazione?.disponibilita, [])}
              />
            )}
          </section>
        </div>

        <div className="pila">
          <section className="riquadro">
            <div className="testa">
              <h2 style={{ color: g.colore }}>{g.temperatura}</h2>
              <span className="tenue">{g.punti}%</span>
            </div>
            <div className="barra" role="img" aria-label={`Possibilità che compri, stimata: ${g.punti}%`}>
              <div style={{ width: `${g.punti}%`, background: g.colore }} />
            </div>
            {g.riassunto && <p>{g.riassunto}</p>}
            <details className="piega">
              <summary>Perché questa stima</summary>
              <ul className="punti">
                {g.motivi.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </details>
          </section>

          <section className="riquadro">
            <div>
              <div className="dato">
                <span>Stato</span>
                <span className="stato" style={{ '--c': COLORE_STATO[lead.stato as StatoLead] } as React.CSSProperties}>
                  {ETICHETTA_STATO[lead.stato as StatoLead] ?? lead.stato}
                </span>
              </div>
              {lead.call.map((c) => (
                <div className="dato" key={c.id}>
                  <span>{c.stato === 'ANNULLATA' ? 'Call annullata' : 'Call'}</span>
                  <span>
                    {dataLeggibile(c.inizio)}
                    {c.meetUrl && (
                      <>
                        {' · '}
                        <a className="collegamento" href={c.meetUrl} target="_blank" rel="noreferrer noopener">
                          Meet
                        </a>
                      </>
                    )}
                  </span>
                </div>
              ))}
              <div className="dato">
                <span>Email</span>
                <span>{lead.email ?? '—'}</span>
              </div>
              <div className="dato">
                <span>Telefono</span>
                <span>{lead.telefono ?? '—'}</span>
              </div>
            </div>
            {lead.note && <p className="tenue">{lead.note}</p>}
            {wa && (
              <a className="btn verde" href={wa} target="_blank" rel="noreferrer noopener">
                Scrivi su WhatsApp
              </a>
            )}
          </section>

          <div className="elenco">
            {(a || lead.messaggi.length > 0) && (
              <details className="piega">
                <summary>
                  Il suo sito
                  <span className="tenue">
                    {!a ? 'da guardare' : a.sitoEsiste ? (a.punteggio != null ? `${a.punteggio}/100` : 'c’è') : 'non trovato'}
                  </span>
                </summary>
                <div className="pila">
                  {a?.riassuntoAttivita && <p>{a.riassuntoAttivita}</p>}
                  {a?.sitoEsiste && a.urlAnalizzato && (
                    <a
                      className="collegamento"
                      style={{ overflowWrap: 'anywhere' }}
                      href={a.urlAnalizzato}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      {a.urlAnalizzato}
                    </a>
                  )}
                  {problemi.length > 0 && (
                    <ul className="punti">
                      {problemi.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  )}
                  {a?.sitoEsiste && (
                    <div>
                      {a.lcpMs != null && (
                        <div className="dato">
                          <span>Caricamento</span>
                          <span>{(a.lcpMs / 1000).toFixed(1).replace('.', ',')} s</span>
                        </div>
                      )}
                      <div className="dato">
                        <span>Adatto al telefono</span>
                        <span>{siNo(a.mobileOk)}</span>
                      </div>
                      <div className="dato">
                        <span>HTTPS</span>
                        <span>{siNo(a.httpsOk)}</span>
                      </div>
                    </div>
                  )}
                  <form action={preparaLead}>
                    <input type="hidden" name="id" value={lead.id} />
                    <button className="btn piccolo" type="submit">
                      Rianalizza e riscrivi l’email
                    </button>
                  </form>
                </div>
              </details>
            )}

            {altreBozze.length > 0 && (
              <details className="piega">
                <summary>
                  Altre versioni <span className="tenue">{altreBozze.length}</span>
                </summary>
                <div className="pila">
                  {altreBozze.map((b) => (
                    <details key={b.id} className="piega busta">
                      <summary>
                        <div className="oggetto">{b.oggetto}</div>
                        <p className="nota">
                          {b.stato.toLowerCase().replace('_', ' ')} · {oraItaliana(b.creataIl)}
                          {b.motivoRifiuto ? ` · ${b.motivoRifiuto}` : ''}
                        </p>
                      </summary>
                      <div className="corpo" style={{ marginTop: 10 }}>
                        {b.corpo}
                      </div>
                    </details>
                  ))}
                </div>
              </details>
            )}

            <details className="piega">
              <summary>Origine dei dati</summary>
              <div>
                <div className="dato">
                  <span>Fonte</span>
                  <span>{ETICHETTA_FONTE[lead.fonte as Fonte] ?? lead.fonte}</span>
                </div>
                <div className="dato">
                  <span>Soggetto</span>
                  <span>{ETICHETTA_SOGGETTO[lead.tipoSoggetto as TipoSoggetto] ?? lead.tipoSoggetto}</span>
                </div>
                <div className="dato">
                  <span>Base giuridica</span>
                  <span>{lead.baseGiuridica.toLowerCase().replace('_', ' ')}</span>
                </div>
                <div className="dato">
                  <span>Inserito</span>
                  <span>{oraItaliana(lead.creatoIl)}</span>
                </div>
                {lead.tipoSoggetto === 'DITTA_INDIVIDUALE' && (
                  <p className="nota" style={{ marginTop: 10 }}>
                    Ditta individuale: i contatti sono dati personali. Controlla il Registro delle Opposizioni.
                  </p>
                )}
              </div>
            </details>

            <details className="piega">
              <summary>Gestisci</summary>
              <div className="pila">
                <form action={cambiaStatoLead} className="campo">
                  <input type="hidden" name="id" value={lead.id} />
                  <label htmlFor="stato">Sposta a</label>
                  <div className="riga-tasto">
                    <select id="stato" name="stato" defaultValue={lead.stato}>
                      {STATI_LEAD.map((s) => (
                        <option key={s} value={s}>
                          {ETICHETTA_STATO[s]}
                        </option>
                      ))}
                    </select>
                    <button className="btn" type="submit">
                      Sposta
                    </button>
                  </div>
                </form>
                {lead.email && !soppressione && (
                  <form action={escludiContatto}>
                    <input type="hidden" name="email" value={lead.email} />
                    <input type="hidden" name="motivo" value="RICHIESTA_CANCELLAZIONE" />
                    <button className="btn rosso piccolo" type="submit">
                      Non vuole essere contattato
                    </button>
                  </form>
                )}
                <form action={eliminaLead}>
                  <input type="hidden" name="id" value={lead.id} />
                  <button className="btn rosso piccolo" type="submit">
                    Elimina per sempre
                  </button>
                  <p className="nota" style={{ marginTop: 8 }}>
                    Cancella anche tutta la conversazione.
                  </p>
                </form>
              </div>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}
