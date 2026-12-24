/** Una voce per riga, con gli indirizzi cliccabili. */
export function RigheConLink({ testo }: { testo: string }) {
  return (
    <>
      {testo.split('\n').map((riga, i) => (
        <p key={i} style={{ overflowWrap: 'anywhere' }}>
          {riga.split(/(https?:\/\/\S+)/).map((pezzo, j) =>
            /^https?:\/\//.test(pezzo) ? (
              <a key={j} href={pezzo} target="_blank" rel="noreferrer noopener" className="collegamento">
                {pezzo.startsWith('https://www.google.com/search') ? 'cerca su Google' : pezzo}
              </a>
            ) : (
              pezzo
            ),
          )}
        </p>
      ))}
    </>
  );
}
