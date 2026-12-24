/**
 * Il lavoro pianificato che fa girare l'outreach da solo.
 *
 * Non contiene logica: chiama la rotta /api/ciclo e basta. La ragione e' che
 * dentro la rotta funzionano gli alias dei percorsi e il client Prisma
 * generato per Next, mentre una funzione Netlify ha un suo bundle a parte in
 * cui andrebbero riconfigurati entrambi. Un fetch e' piu' noioso e si rompe
 * in meno punti.
 *
 * Ogni giro manda poche email (INVII_PER_GIRO, di difetto una) e si ferma. E'
 * il lavoro pianificato a dare il ritmo: ripartendo ogni mezz'ora, nell'arco
 * della giornata lavorativa si arriva al tetto di INVII_MAX_GIORNO senza che
 * nulla parta a raffica e senza funzioni interrotte a meta'.
 *
 * L'orario e' in UTC, come vuole Netlify: 7-16 UTC sono all'incirca le 8-17
 * d'inverno e le 9-18 d'estate in Italia. Da lunedi' a venerdi': un'email
 * commerciale che arriva di domenica mattina si fa notare, ma non nel modo
 * giusto.
 */

export default async function () {
  const base = process.env.URL ?? process.env.DEPLOY_URL;
  const segreto = process.env.CRON_SEGRETO;

  if (!base || !segreto) {
    console.error('Manca URL o CRON_SEGRETO: il ciclo non parte.');
    return new Response('configurazione incompleta', { status: 500 });
  }

  const risposta = await fetch(`${base}/api/ciclo`, {
    method: 'POST',
    headers: { authorization: `Bearer ${segreto}` },
  });

  const testo = await risposta.text();
  console.log(`ciclo: ${risposta.status} ${testo}`);
  return new Response(testo, { status: risposta.status });
}

// Scritto senza importare il tipo da @netlify/functions: aggiungere una
// dipendenza al progetto per tipizzare un solo campo non vale la candela.
export const config = {
  schedule: '*/30 7-16 * * 1-5',
};
