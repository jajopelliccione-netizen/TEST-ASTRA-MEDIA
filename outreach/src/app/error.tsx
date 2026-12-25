'use client';

/** Se una pagina si interrompe, si puo' riprovare invece di restare bloccati. */
export default function Errore({ error }: { error: Error & { digest?: string } }) {
  return (
    <div className="riquadro">
      <h2>La pagina si è interrotta</h2>
      <p>Il server non ha finito di rispondere. I tuoi dati sono al sicuro: riprova.</p>
      <button className="btn principale" type="button" onClick={() => window.location.reload()}>
        Ricarica la pagina
      </button>
      <p className="nota">
        Se succede ancora, manda questo: {error.message.slice(0, 160)} {error.digest ?? ''}
      </p>
    </div>
  );
}
