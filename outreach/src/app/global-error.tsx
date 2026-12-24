'use client';

import './globals.css';
import Errore from './error';

/** Quando si interrompe la pagina intera, menu compreso. */
export default function ErroreGenerale({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="it">
      <body>
        <main style={{ maxWidth: 640, margin: '12vh auto', padding: '0 20px' }}>
          <Errore error={error} />
        </main>
      </body>
    </html>
  );
}
