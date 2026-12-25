'use client';

import { useState, useTransition } from 'react';
import { provaConversazione } from '@/app/azioni';

type Turno = { da: 'noi' | 'cliente'; testo: string; esito?: string };

/** Tu fai il cliente, lui risponde come farebbe davvero. */
export function ProvaConversazione({ settori }: { settori: string[] }) {
  const [settore, setSettore] = useState(settori[0]);
  const [turni, setTurni] = useState<Turno[]>([]);
  const [testo, setTesto] = useState('');
  const [errore, setErrore] = useState('');
  const [inCorso, avvia] = useTransition();

  const manda = () => {
    if (!testo.trim()) return;
    const nuovi: Turno[] = [...turni, { da: 'cliente', testo: testo.trim() }];
    setErrore('');
    avvia(async () => {
      try {
        const r = await provaConversazione(settore, nuovi.map(({ da, testo }) => ({ da, testo })));
        if (r.errore !== undefined) return setErrore(r.errore);
        setTurni([...nuovi, { da: 'noi', testo: r.risposta || '(nessuna risposta)', esito: r.esito }]);
        setTesto('');
      } catch {
        setErrore('Non ha risposto. Riprova fra poco.');
      }
    });
  };

  return (
    <div className="pila">
      <div className="campo">
        <label htmlFor="settore-prova">Che attività hai?</label>
        <select id="settore-prova" value={settore} onChange={(e) => setSettore(e.target.value)}>
          {settori.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {turni.length > 0 && (
        <div className="chat">
          {turni.map((t, i) => (
            <div key={i} className={`fumetto ${t.da === 'noi' ? 'mio' : ''}`}>
              <div className="corpo">{t.testo}</div>
              {t.esito && <p className="nota">{t.esito}</p>}
            </div>
          ))}
        </div>
      )}
      <textarea
        aria-label="Scrivi come farebbe un cliente"
        value={testo}
        onChange={(e) => setTesto(e.target.value)}
        placeholder="Scrivi come un cliente: quanto costa? Non sono sicuro che mi serva."
      />
      {errore && (
        <div className="avviso pericolo" role="alert">
          {errore}
        </div>
      )}
      <div className="tasti">
        <button className="btn principale" type="button" onClick={manda} disabled={inCorso || !testo.trim()}>
          {inCorso ? 'Sta scrivendo…' : 'Manda'}
        </button>
        {turni.length > 0 && (
          <button className="btn" type="button" onClick={() => setTurni([])} disabled={inCorso}>
            Ricomincia
          </button>
        )}
      </div>
    </div>
  );
}
