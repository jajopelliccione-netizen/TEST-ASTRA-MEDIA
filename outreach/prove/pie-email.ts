process.env.AZIENDA_RAGIONE_SOCIALE = 'Astra Agency';
process.env.REPLY_TO = 'info@astragency.it';
process.env.URL_DISISCRIZIONE = 'https://astragency.it/api/disiscrizione';
process.env.UNSUBSCRIBE_SECRET = 'segreto-di-prova';

import { generaEmailDaOsm, cosaMancaPerLegge } from '../src/worker/email';
import { emailDaToken, linkDisiscrizione } from '../src/worker/disiscrizione';

(async () => {
  const email = 'info@barberiacentrale.example';
  const { corpo } = await generaEmailDaOsm({ ragioneSociale: 'Barberia Centrale', settore: 'parrucchieri', citta: 'Bari', email });
  const token = new URL(await linkDisiscrizione(email)).searchParams.get('t') ?? '';
  const prove: Array<[string, boolean]> = [
    ['nessun link nel testo', !/https?:/.test(corpo)],
    ['email completa: passa', cosaMancaPerLegge(corpo).length === 0],
    ['email senza la frase: bloccata', cosaMancaPerLegge('Buongiorno').length === 1],
    ['link nascosto intestato al destinatario', (await emailDaToken(token, 'segreto-di-prova')) === email],
  ];
  console.log(corpo + '\n');
  for (const [nome, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', nome);
  if (prove.some(([, ok]) => !ok)) process.exit(1);
})();
