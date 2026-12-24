'use client';

/** Se una pagina si interrompe, si puo' riprovare invece di restare bloccati. */
export default function Errore({ error }: { error: Error & { digest?: string } }) {
  return (
    <div className="riquadro">
      <h1>La pagina si è interrotta</h1>
      <p style={{ margin: '10px 0 16px' }}>Il server non ha finito di rispondere. I tuoi dati sono al sicuro: riprova.</p>
      <button className="btn principale" type="button" onClick={() => window.location.reload()}>
        Ricarica la pagina
      </button>
      <p className="aiuto">
        Se succede ancora, manda questo: {error.message.slice(0, 160)} {error.digest ?? ''}
      </p>
    </div>
  );
}
