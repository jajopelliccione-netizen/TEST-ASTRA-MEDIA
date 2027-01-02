'use client';

import { useActionState } from 'react';
import { salvaAutomatico } from '@/app/azioni';

const GIORNI: Array<[number, string]> = [[1, 'Lun'], [2, 'Mar'], [3, 'Mer'], [4, 'Gio'], [5, 'Ven'], [6, 'Sab']];

type Config = { acceso: boolean; daSolo: boolean; giorni: number[]; dalle: string; alle: string; minimo: number | null; massimo: number | null };

export function ModuloAutomatico({ c }: { c: Config }) {
  const [esito, salva, inCorso] = useActionState<{ ok?: boolean; errore?: string } | null, FormData>(salvaAutomatico, null);
  return (
    // La chiave rimonta i campi con i valori salvati
    <form action={salva} key={JSON.stringify(c)}>
      <label className="interruttore">
        <div>
          <h2>Scrive e risponde da solo</h2>
          <p className="tenue">Lunedì-venerdì, 9-18. Mai nei festivi.</p>
        </div>
        <input type="checkbox" role="switch" name="acceso" value="si" defaultChecked={c.acceso} />
      </label>
      <label className="interruttore">
        <div>
          <h2>Manda senza chiedermi</h2>
          <p className="tenue">Spento: le prime email aspettano il tuo sì.</p>
        </div>
        <input type="checkbox" role="switch" name="daSolo" value="si" defaultChecked={c.daSolo} />
      </label>
      <div className="campo">
        <span>Giorni per le call</span>
        <div className="giorni">
          {GIORNI.map(([n, nome]) => (
            <label key={n}>
              <input type="checkbox" name="giorni" value={n} defaultChecked={c.giorni.includes(n)} />
              {nome}
            </label>
          ))}
        </div>
      </div>
      <div className="riga-campi a-due">
        <div className="campo">
          <label htmlFor="dalle">Dalle</label>
          <input id="dalle" type="time" step={1800} name="dalle" defaultValue={c.dalle} required />
        </div>
        <div className="campo">
          <label htmlFor="alle">Alle</label>
          <input id="alle" type="time" step={1800} name="alle" defaultValue={c.alle} required />
        </div>
        <div className="campo">
          <label htmlFor="massimo">Prezzo di partenza €</label>
          <input id="massimo" name="massimo" inputMode="numeric" defaultValue={c.massimo ?? ''} />
        </div>
        <div className="campo">
          <label htmlFor="minimo">Prezzo minimo €</label>
          <input id="minimo" name="minimo" inputMode="numeric" defaultValue={c.minimo ?? ''} />
        </div>
      </div>
      {c.minimo == null && <p className="nota">Senza prezzi, chi chiede quanto costa passa a te.</p>}
      {esito?.errore && (
        <div className="avviso pericolo" role="alert">
          {esito.errore}
        </div>
      )}
      <div className="tasti" style={{ alignItems: 'center' }}>
        <button className="btn principale" type="submit" disabled={inCorso}>
          {inCorso ? 'Salvo…' : 'Salva'}
        </button>
        {esito?.ok && (
          <span className="tenue" role="status">
            Salvato
          </span>
        )}
      </div>
    </form>
  );
}
