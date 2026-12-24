process.env.AZIENDA_RAGIONE_SOCIALE = 'Astra Agency';
process.env.REPLY_TO = 'info@astragency.it';
process.env.URL_DISISCRIZIONE = 'https://astragency.it/api/disiscrizione';
process.env.UNSUBSCRIBE_SECRET = 'segreto-di-prova';

import { SETTORI_OSM } from '../src/worker/ricerca';
import { componiEmail, piePagina, cosaMancaPerLegge, senzaCertezze } from '../src/worker/email';
import { emailDaToken, linkDisiscrizione } from '../src/worker/disiscrizione';

(async () => {
  const email = 'info@barberiacentrale.example';
  const vuoto = { urlSito: null, difetti: [], social: null };
  const base = componiEmail({ ragioneSociale: 'Barberia Centrale', settore: 'parrucchieri', citta: 'Bari', email }, vuoto);
  const corpo = `${base.corpo}\n\n${piePagina()}`;
  const testi = Object.keys(SETTORI_OSM).map((settore) => componiEmail({ ragioneSociale: 'X', settore, citta: 'Bari', email }, vuoto));
  const token = new URL(await linkDisiscrizione(email)).searchParams.get('t') ?? '';
  const prove: Array<[string, boolean]> = [
    ['nessun link nel testo', !/https?:/.test(corpo)],
    ['email completa: passa', cosaMancaPerLegge(corpo).length === 0],
    ['un testo diverso per ogni settore', new Set(testi.map((t) => t.corpo)).size === testi.length],
    ['non dà per certo che il sito manchi', senzaCertezze('Bar X è su Facebook ma non ha un sito web.') === 'Bar X è su Facebook ma non ho trovato un sito.' && senzaCertezze('non avete ancora un vostro sito') === 'non ho trovato un sito' && senzaCertezze('Ho notato che Bar X a Verona non ha un sito.') === 'Non ho trovato un sito di Bar X a Verona.' && senzaCertezze('ho visto che a Verona non avete un sito.') === 'a Verona non ho trovato un vostro sito.' && senzaCertezze('Ho notato che a Verona non ho trovato un sito per Bar X.') === 'A Verona non ho trovato un sito per Bar X.' && senzaCertezze('Ho visto che l’Hotel X non ha un sito.') === 'Non ho trovato un sito dell’Hotel X.' && senzaCertezze('Ho visto che il Bar X non ha un sito.') === 'Non ho trovato un sito del Bar X.' && senzaCertezze('ho notato che per Bar X non ho trovato un sito.') === 'non ho trovato un sito per Bar X.'],
    ['email senza firma: bloccata', cosaMancaPerLegge('Buongiorno').length === 1],
    ['link nascosto intestato al destinatario', (await emailDaToken(token, 'segreto-di-prova')) === email],
  ];
  console.log(corpo + '\n');
  for (const [nome, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', nome);
  if (prove.some(([, ok]) => !ok)) process.exit(1);
})();
