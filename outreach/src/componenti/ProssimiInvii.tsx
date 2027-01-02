'use client';

import { useActionState, useState } from 'react';
import { scegliInvii } from '@/app/azioni';

const SOGLIA_SPAM = 30;
const email = (n: number) => (n === 1 ? '1 email' : `${n} email`);

type Dati = {
  giorno: string;
  nome: string;
  /** Scelte, oppure quelle del ritmo normale */
  quante: number;
  massimo: number;
  gia: number;
  partono: number;
  inCoda: number;
  daSolo: boolean;
  ferma: string | null;
  dopo: Array<{ nome: string; quante: number }>;
  oltre: number;
};

/** Quante prime email partono nei prossimi giorni; il primo si puo' decidere. */
export function ProssimiInvii({ d }: { d: Dati }) {
  const [esito, salva, inCorso] = useActionState<{ ok?: boolean; errore?: string } | null, FormData>(scegliInvii, null);
  const [n, setN] = useState(String(d.quante));
  const scelte = Number(n) || 0;
  const cambia = (di: number) => setN(String(Math.min(d.massimo, Math.max(d.gia, scelte + di))));
  const cambiato = n !== String(d.quante);

  return (
    <div className="elenco">
      <form action={salva}>
        <div className="voce a-capo">
        <div>
          <div className="nome">{d.nome}</div>
          <div className="tenue" role="status">
            {d.ferma
              ? `Fermo: ${d.ferma}`
              : `${d.gia ? `${d.gia} già ${d.gia === 1 ? 'partita' : 'partite'}, ${d.partono} in arrivo` : d.partono ? `Partono ${email(d.partono)}` : 'Non parte niente'}`}
          </div>
        </div>
        <div className="tasti">
          <input type="hidden" name="giorno" value={d.giorno} />
          <div className="contatore">
            <button type="button" aria-label="Una in meno" onClick={() => cambia(-1)} disabled={scelte <= d.gia}>
              −
            </button>
            <input
              name="quante"
              aria-label={`Quante email ${d.nome}`}
              inputMode="numeric"
              value={n}
              onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 3))}
            />
            <button type="button" aria-label="Una in più" onClick={() => cambia(1)} disabled={scelte >= d.massimo}>
              +
            </button>
          </div>
          <button className="btn principale piccolo" type="submit" disabled={inCorso || !cambiato}>
            {inCorso ? 'Salvo…' : 'Salva'}
          </button>
        </div>
        </div>
      </form>
      {(esito?.errore || scelte > SOGLIA_SPAM || scelte - d.gia > d.inCoda) && (
        <div className="voce">
          <p className="nota" role={esito?.errore ? 'alert' : undefined}>
            {esito?.errore ??
              [
                scelte - d.gia > d.inCoda && `In fila ce ne sono ${d.inCoda}${d.daSolo ? ', altre arrivano da sole.' : `: per arrivare a ${scelte} approvane altre.`}`,
                scelte > SOGLIA_SPAM && `Sopra le ${SOGLIA_SPAM} al giorno, da un indirizzo nuovo, aumenta il rischio spam.`,
              ]
                .filter(Boolean)
                .join(' ')}
          </p>
        </div>
      )}
      {d.dopo.map((g) => (
        <div className="dato" key={g.nome}>
          <span>{g.nome}</span>
          <span>{email(g.quante)}</span>
        </div>
      ))}
      {d.oltre > 0 && (
        <div className="dato">
          <span>Nei giorni dopo</span>
          <span>{email(d.oltre)}</span>
        </div>
      )}
    </div>
  );
}
