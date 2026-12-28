'use client';

import { useState, useTransition } from 'react';
import { inviaSubito } from '@/app/azioni';
import { momentoAdatto } from '@/lib/calendario';
import { avvisa } from './Sfondo';

/** Anticipa l'email programmata. Chiede conferma: un invio non si annulla. */
export function InviaSubito({ leadId, nome, children }: { leadId: string; nome: string; children: React.ReactNode }) {
  const [conferma, setConferma] = useState(false);
  const [inCorso, avvia] = useTransition();

  const manda = () =>
    avvia(async () => {
      try {
        const r = await inviaSubito(leadId);
        avvisa('errore' in r ? `${nome}, non inviata: ${r.errore}` : `${nome}: inviata.`, 'errore' in r);
      } catch {
        avvisa('Il server non ha risposto. Ricarica la pagina e controlla prima di riprovare.', true);
      }
      setConferma(false);
    });

  if (!conferma)
    return (
      <div className="tasti">
        <button className="btn piccolo" type="button" onClick={() => setConferma(true)}>
          Invia subito
        </button>
        {children}
      </div>
    );
  return (
    <div role="alertdialog" aria-label={`Conferma invio a ${nome}`} className="conferma">
      <p className="nota">
        Parte adesso e non si annulla.{!momentoAdatto() && ' È festivo o fuori orario.'}
      </p>
      <div className="tasti">
        <button className="btn piccolo" type="button" onClick={() => setConferma(false)} disabled={inCorso}>
          Annulla
        </button>
        <button className="btn rosso piccolo" type="button" onClick={manda} disabled={inCorso}>
          {inCorso ? 'Invio…' : 'Sì, invia'}
        </button>
      </div>
    </div>
  );
}
