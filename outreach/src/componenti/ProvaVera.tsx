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
    <div className="riquadro" style={{ marginBottom: 16 }}>
      <h2>Prova vera: mandala a te</h2>
      <p className="secondario" style={{ marginBottom: 12 }}>
        Questa email parte davvero, ma solo verso il tuo indirizzo. L&apos;azienda non riceve niente e non risulta
        contattata.
      </p>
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
        <div className="due-colonne">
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
        <button className="btn principale" type="submit" disabled={inCorso}>
          {inCorso ? 'La mando…' : 'Mandala a me'}
        </button>
      </form>
    </div>
  );
}
