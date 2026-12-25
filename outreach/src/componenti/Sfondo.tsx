'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Passo } from '@/worker/adatta';

/**
 * Il lavoro dietro le quinte. Sta nel layout: continua mentre si cambia pagina,
 * e parla da un angolo dello schermo senza spostare quello che si sta cliccando.
 */
const ADATTA = 'adatta-bozze';
const STILE_NUOVO = 'stile-nuovo';
const AVVISO = 'avviso-in-basso';
export const BOZZA_ADATTATA = 'bozza-adattata';
export type BozzaAdattata = { id: string; oggetto: string; corpo: string };

const manda = (nome: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(nome, { detail }));
export const correzioneFatta = () => manda(ADATTA);
export const avvisa = (testo: string, errore = false) => manda(AVVISO, { testo, errore });

/** Quante per volta: il resto lo fa il lavoro pianificato, anche a pannello chiuso. */
const PER_VOLTA = 5;
/** Groq gratuito accetta poche email al minuto. */
const PAUSA = 12_000;
const attendi = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export function Sfondo() {
  const [lavora, setLavora] = useState(false);
  const [avviso, setAvviso] = useState<{ testo: string; errore: boolean } | null>(null);
  const giro = useRef(0);

  useEffect(() => {
    const parti = async () => {
      // Una correzione nuova ferma il giro in corso e riparte dallo stile aggiornato
      const mio = ++giro.current;
      await attendi(1_500);
      for (let fatte = 0, intoppi = 0; giro.current === mio && fatte < PER_VOLTA && intoppi < 3; ) {
        setLavora(true);
        let p: Passo;
        try {
          const r = await fetch('/api/adatta', { method: 'POST', signal: AbortSignal.timeout(60_000) });
          if (!r.ok || r.redirected) break;
          p = await r.json();
        } catch {
          break;
        }
        if (p.fatto === 'stile') manda(STILE_NUOVO);
        if (p.fatto === 'bozza') manda(BOZZA_ADATTATA, p);
        if (p.fatto === 'niente') break;
        if (p.fatto === 'bozza' || p.fatto === 'saltata') {
          fatte++;
          if (!p.restano) break;
          await attendi(PAUSA);
        } else if (p.fatto !== 'stile') {
          intoppi++;
          await attendi(p.fatto === 'aspetta' ? 25_000 : 3_000);
        }
      }
      if (giro.current === mio) setLavora(false);
    };
    let chiudi: ReturnType<typeof setTimeout>;
    const mostra = (e: Event) => {
      const a = (e as CustomEvent<{ testo: string; errore: boolean }>).detail;
      setAvviso(a);
      clearTimeout(chiudi);
      chiudi = setTimeout(() => setAvviso(null), a.errore ? 12_000 : 4_000);
    };
    const corretta = () => void parti();
    window.addEventListener(ADATTA, corretta);
    window.addEventListener(AVVISO, mostra);
    return () => {
      giro.current++;
      clearTimeout(chiudi);
      window.removeEventListener(ADATTA, corretta);
      window.removeEventListener(AVVISO, mostra);
    };
  }, []);

  return (
    <div className="in-basso" role="status">
      {avviso && <div className={`avviso ${avviso.errore ? 'pericolo' : 'ok-invio'}`}>{avviso.testo}</div>}
      {lavora && <div className="pillola">Adatto le altre email in background. Continua pure.</div>}
    </div>
  );
}

/** Messo in una pagina, fa partire il lavoro se c'e' qualcosa da adattare. */
export function ChiediAdattamento({ serve, rinfresca = false }: { serve: boolean; rinfresca?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!serve) return;
    const t = setTimeout(correzioneFatta, 300);
    return () => clearTimeout(t);
  }, [serve]);
  useEffect(() => {
    if (!rinfresca) return;
    const aggiorna = () => router.refresh();
    window.addEventListener(STILE_NUOVO, aggiorna);
    return () => window.removeEventListener(STILE_NUOVO, aggiorna);
  }, [rinfresca, router]);
  return null;
}
