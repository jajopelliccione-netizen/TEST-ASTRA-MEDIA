'use client';

import { useActionState } from 'react';
import { approvaEInvia } from '@/app/azioni';

type Esito = { ok?: boolean; simulato?: boolean; errore?: string } | null;

/** La replica proposta: si manda com'e' o si corregge prima. */
export function SchedaRisposta({
  id,
  oggetto,
  corpo,
  daSola,
  children,
}: {
  id: string;
  oggetto: string;
  corpo: string;
  /** Parte senza di noi: il testo resta chiuso e il tasto in secondo piano */
  daSola: boolean;
  children?: React.ReactNode;
}) {
  const [esito, invia, inCorso] = useActionState<Esito, FormData>(
    async (_prima, form) => {
      try {
        return (await approvaEInvia(form)) as Esito;
      } catch {
        return { errore: 'Il server non ha risposto. Ricarica la pagina e controlla prima di riprovare.' };
      }
    },
    null,
  );

  if (esito?.ok)
    return (
      <div className="avviso ok-invio">
        <strong>{esito.simulato ? 'Simulata (non è partita davvero).' : 'Risposta inviata.'}</strong>
      </div>
    );

  return (
    <form action={invia}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="oggetto" value={oggetto} />
      <details className="piega busta" open={!daSola}>
        <summary>
          <div className="oggetto">{daSola ? 'Risponderà così' : 'La tua risposta'}</div>
          <div className="anteprima">{corpo}</div>
        </summary>
        <div className="pila">
          <textarea className="lunga" name="corpo" defaultValue={corpo} aria-label="Testo della risposta" />
        </div>
      </details>
      {esito?.errore && (
        <div className="avviso pericolo" role="alert">
          <strong>Non inviata.</strong> {esito.errore}
        </div>
      )}
      <div className="tasti">
        <button className={`btn ${daSola ? '' : 'principale'}`} type="submit" disabled={inCorso}>
          {inCorso ? 'Invio in corso…' : daSola ? 'Invia adesso' : 'Invia risposta'}
        </button>
        {children}
      </div>
    </form>
  );
}
