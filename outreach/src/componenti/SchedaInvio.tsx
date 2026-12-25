'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { avvisa, BOZZA_ADATTATA, correzioneFatta, type BozzaAdattata } from './Sfondo';
import { momentoAdatto } from '@/lib/calendario';
import { RigheConLink } from './RigheConLink';
import { affidaCliente, approvaEInvia, riscriviBozza, salvaCorrezione, scartaAzienda } from '@/app/azioni';

type Risultato = { ok?: boolean; simulato?: boolean; inCoda?: boolean; oggetto?: string; corpo?: string; con?: string; errore?: string } | null;

export type DatiScheda = {
  bozzaId: string;
  leadId: string;
  ragioneSociale: string;
  settore: string;
  citta: string;
  email: string | null;
  riassuntoAttivita: string | null;
  riassuntoSito: string | null;
  punteggio: number | null;
  sitoEsiste: boolean | null;
  urlSito: string | null;
  problemi: string[];
  oggetto: string;
  corpo: string;
  /** Se non e' vuoto il tasto Invia resta spento, con il motivo scritto sopra. */
  bloccanti: string[];
};

/**
 * Da un'azione del server a quello che si aspetta useActionState. Se il server
 * non risponde la scheda lo dice, invece di far cadere tutta la pagina.
 */
const protetta =
  (azione: (form: FormData) => Promise<unknown>) =>
  async (_precedente: Risultato, form: FormData): Promise<Risultato> => {
    try {
      return ((await azione(form)) as Risultato) ?? { errore: NON_RIUSCITO };
    } catch {
      return { errore: NON_RIUSCITO };
    }
  };
const NON_RIUSCITO = 'Il server non ha risposto. Ricarica la pagina e controlla prima di riprovare.';
const azioneInvia = protetta(approvaEInvia);
const azioneAffida = protetta(affidaCliente);
const azioneScarta = protetta(scartaAzienda);

/** Con la richiesta parte anche il testo a schermo, comprese le correzioni a mano. */
async function azioneRiscrivi(_precedente: Risultato, form: FormData): Promise<Risultato> {
  const id = String(form.get('id'));
  for (const [campo, prefisso] of [['oggetto', 'ogg'], ['corpo', 'corpo']]) {
    const el = document.getElementById(`${prefisso}-${id}`) as HTMLInputElement | HTMLTextAreaElement | null;
    if (el) form.set(campo, el.value);
  }
  try {
    const r = (await riscriviBozza(form)) as Risultato;
    if (r?.ok) correzioneFatta();
    return r;
  } catch {
    return { errore: 'Non ha funzionato. Riprova: il testo è rimasto com’era.' };
  }
}

export function SchedaInvio({ d, decisa }: { d: DatiScheda; decisa: (id: string) => void }) {
  const [esitoInvio, invia, inviando] = useActionState<Risultato, FormData>(azioneInvia, null);
  const [esitoAffida, affida, affidando] = useActionState<Risultato, FormData>(azioneAffida, null);
  const esito = esitoInvio?.ok ? esitoInvio : esitoAffida?.ok ? esitoAffida : (esitoInvio ?? esitoAffida);
  const [esitoRiscrivi, riscrivi, riscrivendo] = useActionState<Risultato, FormData>(azioneRiscrivi, null);
  const [esitoScarta, scarta, scartando] = useActionState<Risultato, FormData>(azioneScarta, null);
  const inCorso = inviando || affidando || riscrivendo || scartando;
  // L'ultimo testo salvato: quello del server, riscritto, adattato o corretto a mano
  const [testo, setTesto] = useState({ oggetto: d.oggetto, corpo: d.corpo });
  const [conferma, setConferma] = useState(false);
  const { oggetto, corpo } = testo;

  useEffect(() => {
    if (!esitoRiscrivi?.ok) return;
    setTesto({ oggetto: esitoRiscrivi.oggetto!, corpo: esitoRiscrivi.corpo! });
    avvisa('Riscritta.');
  }, [esitoRiscrivi]);

  const campi = () => ({
    ogg: document.getElementById(`ogg-${d.bozzaId}`) as HTMLInputElement | null,
    testo: document.getElementById(`corpo-${d.bozzaId}`) as HTMLTextAreaElement | null,
  });

  useEffect(() => {
    const adattata = (e: Event) => {
      const n = (e as CustomEvent<BozzaAdattata>).detail;
      const c = campi();
      // Se ci sta scrivendo sopra, il suo testo non si tocca
      if (n.id !== d.bozzaId || !c.testo || c.testo.value !== corpo || c.ogg?.value !== oggetto) return;
      if (document.activeElement === c.testo || document.activeElement === c.ogg) return;
      setTesto({ oggetto: n.oggetto, corpo: n.corpo });
    };
    window.addEventListener(BOZZA_ADATTATA, adattata);
    return () => window.removeEventListener(BOZZA_ADATTATA, adattata);
  });

  /** Uscendo dal testo corretto a mano, la correzione si salva e insegna. */
  async function salva() {
    const c = campi();
    if (!c.testo || !c.ogg || (c.testo.value === corpo && c.ogg.value === oggetto)) return;
    const mio = { oggetto: c.ogg.value, corpo: c.testo.value };
    const form = new FormData();
    form.set('id', d.bozzaId);
    form.set('oggetto', mio.oggetto);
    form.set('corpo', mio.corpo);
    try {
      const r = await salvaCorrezione(form);
      if ('errore' in r) return avvisa(r.errore, true);
      setTesto(mio);
      avvisa('Correzione salvata.');
      correzioneFatta();
    } catch {
      avvisa('Correzione non salvata: il server non ha risposto. Tocca di nuovo il testo per riprovare.', true);
    }
  }

  // Approvare e scartare non aspettano il server: la scheda sparisce subito e
  // torna, col testo com'era, solo se qualcosa e' andato storto.
  const via = affidando || scartando || Boolean(esito?.ok || esitoScarta?.ok);

  useEffect(() => {
    if (esitoAffida?.errore) avvisa(`${d.ragioneSociale} non approvata: ${esitoAffida.errore}`, true);
    if (esitoAffida?.ok) {
      avvisa(`${d.ragioneSociale} approvata: ci pensa lui.`);
      // Se il testo era corretto a mano, anche le altre lo seguono
      correzioneFatta();
      decisa(d.bozzaId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esitoAffida]);
  useEffect(() => {
    if (!esitoInvio?.ok) return;
    avvisa(`${d.ragioneSociale}: ${esitoInvio.simulato ? 'simulata, non è partita davvero' : 'inviata'}.`);
    correzioneFatta();
    decisa(d.bozzaId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esitoInvio]);
  useEffect(() => {
    if (esitoScarta?.errore) avvisa(`${d.ragioneSociale} non scartata: ${esitoScarta.errore}`, true);
    if (!esitoScarta?.ok) return;
    avvisa(`${d.ragioneSociale} scartata.`);
    decisa(d.bozzaId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esitoScarta]);

  const bloccato = d.bloccanti.length > 0;
  const [r, s] = [`riscrivi-${d.bozzaId}`, `scarta-${d.bozzaId}`];

  return (
    <article className="riquadro scheda-invio" style={via ? { display: 'none' } : undefined}>
      <div className="testa">
        <div>
          <Link href={`/lead/${d.leadId}`}>
            <h2>{d.ragioneSociale}</h2>
          </Link>
          <p className="tenue">
            {d.settore} · {d.citta}
          </p>
        </div>
        {d.sitoEsiste === false ? (
          <span className="targhetta" style={{ '--c': 'var(--verde)' } as React.CSSProperties}>
            Senza sito
          </span>
        ) : d.punteggio != null ? (
          <span
            className="targhetta"
            style={d.punteggio < 50 ? ({ '--c': 'var(--ambra)' } as React.CSSProperties) : undefined}
          >
            Sito {d.punteggio}/100
          </span>
        ) : null}
      </div>

      {esito?.errore && (
        <div className="avviso pericolo" role="alert">
          <strong>{esito === esitoAffida ? 'Non approvata.' : 'Non inviata.'}</strong> {esito.errore}
        </div>
      )}
      {esitoRiscrivi?.errore && (
        <div className="avviso pericolo" role="alert">
          {esitoRiscrivi.errore}
        </div>
      )}
      {bloccato && (
        <div className="avviso attenzione">
          <strong>Invio bloccato.</strong> {d.bloccanti.join(' ')}
        </div>
      )}

      <form action={affida}>
        <input type="hidden" name="id" value={d.bozzaId} />

        <details className="piega busta" open={esitoRiscrivi?.ok || undefined}>
          <summary>
            <div className="oggetto">{oggetto}</div>
            <div className="anteprima">{corpo}</div>
          </summary>
          <div className="pila">
            <div className="campo">
              <label htmlFor={`ogg-${d.bozzaId}`}>Oggetto</label>
              <input
                key={oggetto}
                id={`ogg-${d.bozzaId}`}
                name="oggetto"
                defaultValue={oggetto}
                onBlur={salva}
                onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              />
            </div>
            <div className="campo">
              <label htmlFor={`corpo-${d.bozzaId}`}>Testo: correggilo qui, si salva da solo</label>
              <textarea
                key={corpo}
                className="lunga"
                onBlur={salva}
                id={`corpo-${d.bozzaId}`}
                name="corpo"
                defaultValue={corpo}
              />
            </div>
            <div className="campo">
              <label htmlFor={`motivo-${d.bozzaId}`}>Oppure falla riscrivere</label>
              <div className="riga-tasto">
                <input
                  form={r}
                  id={`motivo-${d.bozzaId}`}
                  name="motivo"
                  placeholder="Più corta, più diretta…"
                />
                <button form={r} className="btn" type="submit" disabled={inCorso}>
                  {riscrivendo ? 'Riscrivo…' : 'Riscrivi'}
                </button>
              </div>
            </div>
          </div>
        </details>

        <button className="btn principale grande" type="submit" disabled={inCorso || !d.email}>
          {affidando ? 'Approvo…' : 'Approva'}
        </button>

        <details className="piega">
          <summary>L’attività</summary>
          <div className="pila">
            {d.riassuntoAttivita && <p>{d.riassuntoAttivita}</p>}
            {d.riassuntoSito && (
              <div>
                <RigheConLink testo={d.riassuntoSito} />
              </div>
            )}
            {d.urlSito && !d.riassuntoSito?.includes(d.urlSito) && <RigheConLink testo={d.urlSito} />}
            {d.problemi.length > 0 && (
              <ul className="punti">
                {d.problemi.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            )}
            <p className="tenue">{d.email ?? 'Nessuna email'}</p>
          </div>
        </details>

        <details className="piega">
          <summary>Altre opzioni</summary>
          {conferma ? (
            <div className="avviso attenzione" role="alertdialog" aria-label="Conferma invio">
              <strong>Parte adesso verso {d.email} e non si può annullare.</strong>
              {!momentoAdatto() && ' In questo momento è festivo o fuori orario: di solito conviene aspettare.'} Alle
              risposte penserai tu.
              <div className="tasti">
                <button className="btn piccolo" type="button" onClick={() => setConferma(false)} disabled={inviando}>
                  Annulla
                </button>
                <button className="btn rosso piccolo" type="submit" formAction={invia} disabled={inCorso || bloccato}>
                  {inviando ? 'Invio in corso…' : 'Sì, invia adesso'}
                </button>
              </div>
            </div>
          ) : (
            <div className="tasti">
              <button
                className="btn piccolo"
                type="button"
                onClick={() => setConferma(true)}
                disabled={inCorso || bloccato}
              >
                Invia subito io
              </button>
              <button form={s} className="btn rosso piccolo" type="submit" disabled={inCorso}>
                Non propormela più
              </button>
            </div>
          )}
        </details>
      </form>

      {/* Fuori dal modulo dell'approvazione: i loro tasti li richiamano con form=… */}
      <form id={r} action={riscrivi} hidden>
        <input type="hidden" name="id" value={d.bozzaId} />
      </form>
      <form id={s} action={scarta} hidden>
        <input type="hidden" name="leadId" value={d.leadId} />
      </form>
    </article>
  );
}
