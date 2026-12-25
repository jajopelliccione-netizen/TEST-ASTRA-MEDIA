'use client';

import { useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { SchedaInvio, type DatiScheda } from './SchedaInvio';

/** Le schede spariscono appena decise; quando stanno per finire arrivano le altre. */
export function ListaSchede({ schede, altre }: { schede: DatiScheda[]; altre: number }) {
  const router = useRouter();
  const decise = useRef(new Set<string>());
  const decisa = useCallback(
    (id: string) => {
      decise.current.add(id);
      const rimaste = schede.filter((s) => !decise.current.has(s.bozzaId)).length;
      if (rimaste === 0 || (altre > 0 && rimaste <= 2)) router.refresh();
    },
    [schede, altre, router],
  );
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {schede.map((d) => (
        <SchedaInvio key={d.bozzaId} d={d} decisa={decisa} />
      ))}
    </div>
  );
}
