import Link from 'next/link';
import { db } from '@/lib/db';
import { escludiContatto, riprendiCliente } from '@/app/azioni';
import { SchedaRisposta } from '@/componenti/SchedaRisposta';
import { COLORE_INTERESSE, type LivelloInteresse, type Fascia } from '@/lib/tipi';
import { giornoEOra } from '@/lib/quando';
import { uscite } from '@/worker/auto';
import { FissaCall } from '@/componenti/FissaCall';
import { leggiJson, linkWhatsapp, oraItaliana } from '@/lib/util';

export const dynamic = 'force-dynamic';

export default async function Risposte() {
  // Le risposte in entrata che l'AI ha gia' letto, piu' recenti prima.
  const messaggi = await db.messaggio.findMany({
    where: { direzione: 'ENTRATA' },
    orderBy: { dataIl: 'desc' },
    take: 80,
    include: { estrazione: true, lead: { include: { call: true, bozze: { where: { stato: 'RISPOSTA_PRONTA' }, take: 1 }, messaggi: { where: { direzione: 'USCITA' }, orderBy: { dataIl: 'desc' }, take: 1 } } } },
  });

  // Un cliente, una scheda: conta il suo ultimo messaggio, il resto e' nella sua pagina
  const visti = new Set<string>();
  const ultimi = messaggi.filter((m) => !visti.has(m.leadId) && visti.add(m.leadId));
  const aperto = (m: (typeof ultimi)[number]) => {
    if (m.lead.bozze.length) return true;
    if ((m.lead.messaggi[0]?.dataIl ?? 0) > m.dataIl) return false;
    if (['NON_CONTATTABILE', 'SCARTATO', 'CLIENTE'].includes(m.lead.stato)) return false;
    return Boolean(m.estrazione?.richiedeAttenzione) || m.lead.call.length === 0;
  };
  const aperti = ultimi.filter(aperto);
  const chiusi = ultimi.filter((m) => !aperto(m));
  const coda = aperti.some((m) => m.lead.bozze[0]?.modelloLlm?.startsWith('auto:')) ? await uscite() : null;

  return (
    <>
      <header className="testata">
        <h1>Risposte</h1>
      </header>

      <div className="pila">
        {aperti.length === 0 && (
          <div className="riquadro">
            <div className="vuoto">
              <strong>{ultimi.length ? 'Tutto fatto' : 'Ancora nessuna risposta'}</strong>
              {ultimi.length ? 'Hai risposto a tutti.' : 'Appena un cliente scrive, lo trovi qui.'}
            </div>
          </div>
        )}
        {aperti.map((m) => {
          const e = m.estrazione;
          const replica = m.lead.bozze[0];
          const daSola = Boolean(replica?.modelloLlm?.startsWith('auto:'));
          const telefono = e?.telefono ?? m.lead.telefono;
          const wa = linkWhatsapp(
            telefono,
            `Buongiorno, sono di Astra Agency. Le scrivo per la call su ${m.lead.ragioneSociale}.`,
          );
          return (
            <article className="riquadro" key={m.id}>
              <div className="testa">
                <div>
                  <Link href={`/lead/${m.leadId}`}>
                    <h2>{m.lead.ragioneSociale}</h2>
                  </Link>
                  <p className="tenue">
                    {m.lead.settore} · {m.lead.citta}
                  </p>
                </div>
                {e && (
                  <span
                    className="targhetta"
                    style={{ '--c': COLORE_INTERESSE[e.interesse as LivelloInteresse] } as React.CSSProperties}
                  >
                    Interesse {e.interesse.toLowerCase().replace('_', ' ')}
                  </span>
                )}
              </div>

              <div className="chat">
                <div className="fumetto">
                  <div className="corpo">{m.corpo}</div>
                  <p className="nota">{oraItaliana(m.dataIl)}</p>
                </div>
              </div>

              {e?.richiedeAttenzione && (
                <div className="avviso attenzione">
                  <strong>Guardala tu.</strong> {e.motivoAttenzione ?? 'Risposta ambigua.'}
                </div>
              )}
              {daSola && (
                <div className="avviso ok-invio">
                  {coda && 'quando' in coda && coda.quando.has(replica.id) ? (
                    <>
                      Risponde lui <strong>{giornoEOra(coda.quando.get(replica.id)!)}</strong>.
                    </>
                  ) : coda && 'ferma' in coda ? (
                    `Risponde lui appena si può: ora è ferma perché ${coda.ferma}.`
                  ) : (
                    'Risponde lui nel prossimo orario di lavoro.'
                  )}
                </div>
              )}

              {replica && (
                <SchedaRisposta
                  key={replica.id}
                  id={replica.id}
                  oggetto={replica.oggetto}
                  corpo={replica.corpo}
                  daSola={daSola}
                >
                  {daSola && (
                    <button className="btn" type="submit" form={`riprendi-${m.leadId}`}>
                      Continuo io
                    </button>
                  )}
                </SchedaRisposta>
              )}
              {daSola && (
                <form id={`riprendi-${m.leadId}`} action={riprendiCliente} hidden>
                  <input type="hidden" name="leadId" value={m.leadId} />
                </form>
              )}

              <FissaCall leadId={m.leadId} fasce={leggiJson<Fascia[]>(e?.disponibilita, [])} />
              <details className="piega">
                <summary>Altre opzioni</summary>
                <div className="tasti">
                  {wa && (
                    <a className="btn verde piccolo" href={wa} target="_blank" rel="noreferrer noopener">
                      WhatsApp · {telefono}
                    </a>
                  )}
                  <form action={escludiContatto}>
                    <input type="hidden" name="email" value={m.lead.email ?? ''} />
                    <input type="hidden" name="motivo" value="RICHIESTA_CANCELLAZIONE" />
                    <button className="btn rosso piccolo" type="submit" disabled={!m.lead.email}>
                      Non vuole essere contattato
                    </button>
                  </form>
                </div>
              </details>
            </article>
          );
        })}
      </div>

      {chiusi.length > 0 && (
        <>
          <h2 className="titoletto">Già gestite</h2>
          <div className="elenco">
            {chiusi.map((m) => (
              <Link className="voce" href={`/lead/${m.leadId}`} key={m.id}>
                <div>
                  <div className="nome">{m.lead.ragioneSociale}</div>
                  <div className="tenue">{m.estrazione?.riassunto ?? m.oggetto}</div>
                </div>
                {m.lead.call.length > 0 && (
                  <span className="targhetta" style={{ '--c': 'var(--verde)' } as React.CSSProperties}>
                    Call fissata
                  </span>
                )}
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
