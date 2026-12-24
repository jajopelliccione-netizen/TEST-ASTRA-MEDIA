'use client';

import { useActionState } from 'react';
import { salvaAutomatico } from '@/app/azioni';

const GIORNI: Array<[number, string]> = [[1, 'Lun'], [2, 'Mar'], [3, 'Mer'], [4, 'Gio'], [5, 'Ven'], [6, 'Sab']];

type Config = { acceso: boolean; giorni: number[]; dalle: string; alle: string; minimo: number | null; massimo: number | null };

export function ModuloAutomatico({ c }: { c: Config }) {
  const [esito, salva, inCorso] = useActionState<{ ok?: boolean; errore?: string } | null, FormData>(salvaAutomatico, null);
  return (
    // La chiave rimonta i campi con i valori salvati
    <form action={salva} key={JSON.stringify(c)}>
      <div className="campo">
        <label htmlFor="acceso">Automatico</label>
        <select id="acceso" name="acceso" defaultValue={c.acceso ? 'si' : 'no'}>
          <option value="no">Spento: non scrive a nessuno da solo</option>
          <option value="si">Acceso: scrive ai clienti che approvo</option>
        </select>
      </div>
      <div className="campo">
        <label>Giorni in cui puoi fare le call</label>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          {GIORNI.map(([n, nome]) => (
            <label key={n} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" name="giorni" value={n} defaultChecked={c.giorni.includes(n)} style={{ width: 'auto' }} />
              {nome}
            </label>
          ))}
        </div>
      </div>
      <div className="due-colonne">
        <div className="campo">
          <label htmlFor="dalle">Dalle</label>
          <input id="dalle" type="time" step={1800} name="dalle" defaultValue={c.dalle} required />
        </div>
        <div className="campo">
          <label htmlFor="alle">Alle</label>
          <input id="alle" type="time" step={1800} name="alle" defaultValue={c.alle} required />
        </div>
        <div className="campo">
          <label htmlFor="massimo">Prezzo di partenza (€)</label>
          <input id="massimo" name="massimo" inputMode="numeric" defaultValue={c.massimo ?? ''} />
        </div>
        <div className="campo">
          <label htmlFor="minimo">Prezzo minimo (€)</label>
          <input id="minimo" name="minimo" inputMode="numeric" defaultValue={c.minimo ?? ''} />
        </div>
      </div>
      <p className="aiuto">Senza prezzi, quando un cliente chiede quanto costa la conversazione passa a te.</p>
      {esito?.errore && <div className="avviso pericolo">{esito.errore}</div>}
      {esito?.ok && <div className="avviso ok-invio">Salvato.</div>}
      <button className="btn principale" type="submit" disabled={inCorso}>
        {inCorso ? 'Salvo…' : 'Salva'}
      </button>
    </form>
  );
}
