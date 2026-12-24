'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Passo } from '@/worker/adatta';

const CORREZIONE = 'correzione-fatta';
export const BOZZA_ADATTATA = 'bozza-adattata';
export type BozzaAdattata = { id: string; oggetto: string; corpo: string };
export const correzioneFatta = () => window.dispatchEvent(new Event(CORREZIONE));

/** Quante per volta con la pagina aperta: il resto lo fa il giro automatico. */
const PER_VOLTA = 5;
/** Groq gratuito accetta poche email al minuto. */
const PAUSA = 12_000;
const attendi = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Dopo una correzione aggiorna il riassunto dello stile e adegua le altre bozze. */
export function AdattaBozze({ serve, rinfresca = false }: { serve: boolean; rinfresca?: boolean }) {
  const [stato, setStato] = useState<string | null>(null);
  const giro = useRef(0);
  const avvia = useRef<(attesa: number) => void>(() => {});
  const router = useRouter();

  useEffect(() => {
    // Una correzione nuova ferma il giro in corso e riparte dallo stile aggiornato
    const parti = async (attesa: number) => {
      const mio = ++giro.current;
      const attuale = () => giro.current === mio;
      await attendi(attesa);
      let fatte = 0;
      let attese = 0;
      let errori = 0;
      while (attuale() && fatte < PER_VOLTA) {
        if (!attese) setStato(fatte ? `Adatto le altre email al tuo stile… ${fatte} fatte.` : 'Imparo dalla correzione e adatto le altre email…');
        let p: Passo;
        try {
          const r = await fetch('/api/adatta', { method: 'POST' });
          if (!r.ok || r.redirected) throw new Error();
          p = await r.json();
        } catch {
          if (attuale()) setStato('Per ora non riesco ad adattare le altre: ci riprovo da solo più tardi.');
          return;
        }
        if (p.fatto === 'bozza') {
          fatte++;
          window.dispatchEvent(new CustomEvent(BOZZA_ADATTATA, { detail: p }));
        }
        if (!attuale()) return;
        if (p.fatto === 'stile' && rinfresca) router.refresh();
        if (p.fatto === 'niente' || ((p.fatto === 'bozza' || p.fatto === 'saltata') && !p.restano)) {
          setStato(fatte ? 'Fatto: le email in attesa seguono il tuo stile.' : null);
          return;
        }
        if (p.fatto === 'errore' && ++errori > 2) break;
        if (p.fatto === 'aspetta') {
          if (++attese > 2) break;
          setStato('Groq chiede una pausa: riprendo fra poco…');
          await attendi(25_000);
        } else if (p.fatto === 'bozza' || p.fatto === 'saltata') await attendi(PAUSA);
      }
      if (attuale()) setStato(`${fatte ? `Adattate ${fatte} email. ` : ''}Le altre le adatto da solo nelle prossime ore.`);
    };
    avvia.current = (attesa) => void parti(attesa);
    const corretta = () => avvia.current(2_500);
    window.addEventListener(CORREZIONE, corretta);
    return () => {
      giro.current++;
      window.removeEventListener(CORREZIONE, corretta);
    };
  }, [rinfresca, router]);

  // All'apertura, o quando si salva lo stile in «Imparato»
  useEffect(() => {
    if (serve) avvia.current(800);
  }, [serve]);

  return stato ? (
    <div className="avviso info" role="status">
      {stato}
    </div>
  ) : null;
}
