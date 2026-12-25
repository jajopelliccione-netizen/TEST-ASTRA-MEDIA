'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ICONE = {
  dashboard: 'M5 20v-7M12 20V4M19 20v-11',
  invia: 'M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z',
  risposte: 'M4 5h16v11H9l-5 4V5Z',
  clienti: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c0-3.5 2.5-6 6-6s6 2.5 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3 2.8 3 5.5',
  automatico: 'M13 3 5 14h6l-1 7 8-11h-6l1-7Z',
  imparato: 'M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2Zm0 0v14',
};

/** Le voci del menu: in alto sul computer, in basso sul telefono. */
export function Voci({ daApprovare, risposte }: { daApprovare: number; risposte: number }) {
  const qui = usePathname();
  const voci: Array<[string, string, keyof typeof ICONE, number]> = [
    ['/', 'Dashboard', 'dashboard', 0],
    ['/approvazioni', 'Da inviare', 'invia', daApprovare],
    ['/risposte', 'Risposte', 'risposte', risposte],
    ['/clienti', 'Clienti', 'clienti', 0],
    ['/automatico', 'Automatico', 'automatico', 0],
    ['/imparato', 'Imparato', 'imparato', 0],
  ];
  return (
    <nav className="voci" aria-label="Menu">
      {voci.map(([href, nome, icona, n]) => (
        <Link
          key={href}
          href={href}
          aria-current={qui === href || (href === '/clienti' && qui.startsWith('/lead')) ? 'page' : undefined}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICONE[icona]} />
          </svg>
          {nome}
          {n > 0 && <span className="conto">{n}</span>}
        </Link>
      ))}
    </nav>
  );
}
