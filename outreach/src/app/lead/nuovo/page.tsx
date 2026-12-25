'use client';

import { useActionState } from 'react';
import { creaLead } from '@/app/azioni';
import { FONTI, ETICHETTA_FONTE, TIPI_SOGGETTO, ETICHETTA_SOGGETTO } from '@/lib/tipi';

export default function NuovoLead() {
  const [stato, azione, inCorso] = useActionState(creaLead, null as { errore?: string } | null);

  return (
    <>
      <header className="testata">
        <h1>Nuovo cliente</h1>
      </header>

      <form action={azione}>
        <div className="riquadro">
          {stato?.errore && (
            <div className="avviso pericolo">
              <strong>Non salvato.</strong> {stato.errore}
            </div>
          )}

          <div className="campo">
            <label htmlFor="ragioneSociale">Nome attività *</label>
            <input id="ragioneSociale" name="ragioneSociale" required />
          </div>
          <div className="riga-campi">
            <div className="campo">
              <label htmlFor="settore">Settore *</label>
              <input id="settore" name="settore" placeholder="barbiere, ristorante, palestra…" required />
            </div>
            <div className="campo">
              <label htmlFor="citta">Città *</label>
              <input id="citta" name="citta" required />
            </div>
            <div className="campo">
              <label htmlFor="provincia">Provincia</label>
              <input id="provincia" name="provincia" placeholder="RM" maxLength={4} />
            </div>
          </div>

          <div className="riga-campi">
            <div className="campo">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" />
            </div>
            <div className="campo">
              <label htmlFor="telefono">Telefono</label>
              <input id="telefono" name="telefono" placeholder="333 1234567" />
            </div>
          </div>
          <div className="campo">
            <label htmlFor="sitoUrl">Sito attuale</label>
            <input id="sitoUrl" name="sitoUrl" placeholder="https://… oppure lascia vuoto" />
          </div>

          <details className="piega">
            <summary>Altri dati</summary>
            <div className="pila">
              <div className="riga-campi">
                <div className="campo">
                  <label htmlFor="fonte">Fonte</label>
                  <select id="fonte" name="fonte" defaultValue="MANUALE">
                    {FONTI.map((f) => (
                      <option key={f} value={f}>
                        {ETICHETTA_FONTE[f]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="campo">
                  <label htmlFor="tipoSoggetto">Tipo di soggetto</label>
                  <select id="tipoSoggetto" name="tipoSoggetto" defaultValue="SCONOSCIUTO">
                    {TIPI_SOGGETTO.map((t) => (
                      <option key={t} value={t}>
                        {ETICHETTA_SOGGETTO[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="campo">
                <label htmlFor="note">Note</label>
                <textarea id="note" name="note" />
              </div>
            </div>
          </details>

          <button className="btn principale grande" type="submit" disabled={inCorso}>
            {inCorso ? 'Salvo…' : 'Salva'}
          </button>
        </div>
      </form>
    </>
  );
}
