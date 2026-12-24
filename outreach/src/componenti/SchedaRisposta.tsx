'use client';

import { useActionState } from 'react';
import { approvaEInvia } from '@/app/azioni';

type Esito = { ok?: boolean; simulato?: boolean; errore?: string } | null;

/** La replica proposta: si manda com'e' o si corregge prima. */
export function SchedaRisposta({ id, oggetto, corpo }: { id: string; oggetto: string; corpo: string }) {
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
    <form action={invia} style={{ marginTop: 16 }}>
      <h2 style={{ fontSize: '.9rem' }}>Risposta suggerita</h2>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="oggetto" value={oggetto} />
      <div className="campo">
        <label htmlFor={`replica-${id}`}>Puoi correggerla prima di inviarla</label>
        <textarea id={`replica-${id}`} name="corpo" defaultValue={corpo} style={{ minHeight: 240 }} />
      </div>
      {esito?.errore && (
        <div className="avviso pericolo">
          <strong>Non inviata.</strong> {esito.errore}
        </div>
      )}
      <button className="btn principale" type="submit" disabled={inCorso}>
        {inCorso ? 'Invio in corso…' : 'Invia risposta'}
      </button>
    </form>
  );
}
