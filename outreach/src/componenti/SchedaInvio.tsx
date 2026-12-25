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
  modello: string | null;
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

  return (
    <div className="riquadro scheda-invio" style={via ? { display: 'none' } : undefined}>
      <div className="scheda-testa">
        <div>
          <Link href={`/lead/${d.leadId}`}>
            <h2>{d.ragioneSociale}</h2>
          </Link>
          <div className="secondario sottoriga">
            {d.settore} · {d.citta} · {d.email ?? 'nessuna email'}
          </div>
        </div>
        {d.sitoEsiste === false ? (
          <span className="targhetta allarme">sito non trovato</span>
        ) : d.punteggio != null ? (
          <span
            className="targhetta"
            style={
              d.punteggio < 50 ? { borderColor: 'var(--amber)', color: 'var(--amber)' } : undefined
            }
          >
            sito {d.punteggio}/100
          </span>
        ) : null}
      </div>

      {d.riassuntoAttivita && (
        <section className="blocco">
          <h3>Cosa fa</h3>
          <p>{d.riassuntoAttivita}</p>
        </section>
      )}

      <section className="blocco">
        <h3>Cosa ha e cosa non ha</h3>
        {d.riassuntoSito && <RigheConLink testo={d.riassuntoSito} />}
        {d.urlSito && !d.riassuntoSito?.includes(d.urlSito) && (
          <p>
            <a href={d.urlSito} target="_blank" rel="noreferrer noopener" className="collegamento">
              {d.urlSito}
            </a>
          </p>
        )}
        {d.problemi.length > 0 && (
          <ul className="elenco-problemi" style={{ marginTop: 8 }}>
            {d.problemi.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        )}
      </section>

      {esito?.errore && (
        <div className="avviso pericolo">
          <strong>{esito === esitoAffida ? 'Non approvata.' : 'Non inviata.'}</strong> {esito.errore}
        </div>
      )}

      {bloccato && (
        <div className="avviso attenzione">
          <strong>Invio bloccato:</strong>
          <ul style={{ marginTop: 6, paddingLeft: 18 }}>
            {d.bloccanti.map((b, i) => (
              <li key={i} style={{ marginBottom: 2 }}>
                {b}
              </li>
            ))}
          </ul>
        </div>
      )}

      <form action={affida}>
        <input type="hidden" name="id" value={d.bozzaId} />

        <details className="email-pieghevole" open={esitoRiscrivi?.ok || undefined}>
          <summary>
            <span className="riga-oggetto">{oggetto}</span>
            <span className="apri">leggi e correggi</span>
          </summary>
          <div className="campo" style={{ marginTop: 14 }}>
            <label htmlFor={`ogg-${d.bozzaId}`}>Oggetto</label>
            <input key={oggetto} id={`ogg-${d.bozzaId}`} name="oggetto" defaultValue={oggetto} onBlur={salva} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
          </div>
          <div className="campo">
            <label htmlFor={`corpo-${d.bozzaId}`}>Testo</label>
            <textarea
              key={corpo}
              onBlur={salva}
              id={`corpo-${d.bozzaId}`}
              name="corpo"
              defaultValue={corpo}
              style={{ minHeight: 280 }}
            />
            {d.modello && <p className="aiuto">Scritta da: {d.modello}</p>}
          </div>
        </details>

        <div className="barra-azioni">
          <button className="btn principale grande" type="submit" disabled={inCorso || !d.email}>
            {affidando ? 'Approvo…' : 'Approva: ci pensa lui'}
          </button>
        </div>
        <p className="secondario" style={{ margin: '8px 0 0' }}>
          Scrive e risponde lui, solo nei giorni e negli orari giusti, finché fissa la call.
        </p>

        {conferma ? (
          <div className="avviso attenzione" role="alertdialog" aria-label="Conferma invio" style={{ marginTop: 12 }}>
            <strong>Parte adesso verso {d.email} e non si può annullare.</strong>
            {!momentoAdatto() && ' In questo momento è festivo o fuori orario: di solito conviene aspettare.'} Alle risposte
            penserai tu.
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <button className="btn piccolo" type="button" onClick={() => setConferma(false)} disabled={inviando}>
                Annulla
              </button>
              <button className="btn rosso piccolo" type="submit" formAction={invia} disabled={inCorso || bloccato}>
                {inviando ? 'Invio in corso…' : 'Sì, invia adesso'}
              </button>
            </div>
          </div>
        ) : (
          <button
            className="btn piccolo"
            type="button"
            style={{ marginTop: 12 }}
            onClick={() => setConferma(true)}
            disabled={inCorso || bloccato}
          >
            {bloccato ? 'Invio bloccato' : 'Invia subito io'}
          </button>
        )}
      </form>

      {esitoRiscrivi?.errore && <div className="avviso pericolo">{esitoRiscrivi.errore}</div>}
      {esitoRiscrivi?.ok && !riscrivendo && <div className="avviso ok-invio">Riscritta con {esitoRiscrivi.con}: la leggi qui sopra.</div>}
      <form action={riscrivi} className="riga-rifiuto">
        <input type="hidden" name="id" value={d.bozzaId} />
        <input name="motivo" placeholder="Cosa cambieresti? Es. più corta, più diretta" aria-label="Cosa cambieresti" />
        <button className="btn piccolo" type="submit" disabled={inCorso}>
          {riscrivendo ? 'Riscrivo…' : 'Riscrivi'}
        </button>
      </form>

      {esitoScarta?.errore && <div className="avviso pericolo">{esitoScarta.errore}</div>}
      <form action={scarta} style={{ marginTop: 8 }}>
        <input type="hidden" name="leadId" value={d.leadId} />
        <button className="btn rosso piccolo" type="submit">
          Non mi interessa, non propormela più
        </button>
      </form>
    </div>
  );
}
