'use client';

import { useActionState } from 'react';
import { provaVera } from '@/app/azioni';

type Esito = { ok?: boolean; errore?: string } | null;

async function manda(prima: Esito, form: FormData): Promise<Esito> {
  try {
    return (await provaVera(prima, form)) as Esito;
  } catch {
    return { errore: 'Il server non ha risposto. Controlla la posta prima di riprovare.' };
  }
}

export function ProvaVera({ bozze }: { bozze: Array<{ id: string; nome: string }> }) {
  const [esito, azione, inCorso] = useActionState<Esito, FormData>(manda, null);
  return (
    <div className="riquadro">
      <h2>Mandane una a te</h2>
      <p className="tenue">Parte davvero, ma solo verso il tuo indirizzo.</p>
      {esito?.ok && (
        <div className="avviso ok-invio" role="status">
          Partita. Arriva entro qualche minuto: guarda anche in Spam e Promozioni.
        </div>
      )}
      {esito?.errore && (
        <div className="avviso pericolo" role="alert">
          {esito.errore}
        </div>
      )}
      <form action={azione}>
        <div className="riga-campi">
          <div className="campo">
            <label htmlFor="prova-id">Quale email</label>
            <select id="prova-id" name="id">
              {bozze.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="prova-email">Il tuo indirizzo</label>
            <input id="prova-email" name="email" type="email" required autoComplete="email" />
          </div>
        </div>
        <div>
          <button className="btn" type="submit" disabled={inCorso}>
            {inCorso ? 'La mando…' : 'Mandala a me'}
          </button>
        </div>
      </form>
    </div>
  );
}
