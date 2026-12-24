process.env.AZIENDA_RAGIONE_SOCIALE = 'Astra Agency';
process.env.REPLY_TO = 'info@astragency.it';
process.env.URL_DISISCRIZIONE = 'https://astragency.it/api/disiscrizione';
process.env.UNSUBSCRIBE_SECRET = 'segreto-di-prova';

import { SETTORI_OSM } from '../src/worker/ricerca';
import { generaEmailDaOsm, cosaMancaPerLegge } from '../src/worker/email';
import { emailDaToken, linkDisiscrizione } from '../src/worker/disiscrizione';

(async () => {
  const email = 'info@barberiacentrale.example';
  const { corpo } = await generaEmailDaOsm({ ragioneSociale: 'Barberia Centrale', settore: 'parrucchieri', citta: 'Bari', email });
  const testi = await Promise.all(
    Object.keys(SETTORI_OSM).map((settore) => generaEmailDaOsm({ ragioneSociale: 'X', settore, citta: 'Bari', email })),
  );
  const token = new URL(await linkDisiscrizione(email)).searchParams.get('t') ?? '';
  const prove: Array<[string, boolean]> = [
    ['nessun link nel testo', !/https?:/.test(corpo)],
    ['email completa: passa', cosaMancaPerLegge(corpo).length === 0],
    ['un testo diverso per ogni settore', new Set(testi.map((t) => t.corpo)).size === testi.length],
    ['email senza firma: bloccata', cosaMancaPerLegge('Buongiorno').length === 1],
    ['link nascosto intestato al destinatario', (await emailDaToken(token, 'segreto-di-prova')) === email],
  ];
  console.log(corpo + '\n');
  for (const [nome, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', nome);
  if (prove.some(([, ok]) => !ok)) process.exit(1);
})();
