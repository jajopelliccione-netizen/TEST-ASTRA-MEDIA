import { dominioRicevePosta } from '../src/worker/indirizzo';
const dns = (mx: unknown, a: unknown = { Status: 0 }) => async (_: string, t: number) => (t === 15 ? mx : a) as never;
const MX = (d: string) => ({ Status: 0, Answer: [{ type: 15, data: d }] });
(async () => {
  const prove: Array<[string, boolean]> = [
    ['dominio scaduto: fermo', !(await dominioRicevePosta('a@x.it', dns({ Status: 3 })))],
    ['dominio con la posta: passa', await dominioRicevePosta('a@x.it', dns(MX('10 mx.x.it.')))],
    ['dominio che rifiuta la posta: fermo', !(await dominioRicevePosta('a@x.it', dns(MX('0 .'))))],
    ['senza MX ma con un server: passa', await dominioRicevePosta('a@x.it', dns({ Status: 0 }, { Status: 0, Answer: [{ type: 1, data: '1.2.3.4' }] }))],
    ['né MX né server: fermo', !(await dominioRicevePosta('a@x.it', dns({ Status: 0 })))],
    ['DNS in errore: non blocca', (await dominioRicevePosta('a@x.it', dns({ Status: 2 }))) && (await dominioRicevePosta('a@x.it', async () => { throw new Error('giù'); }))],
  ];
  for (const [n, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', n);
  process.exit(prove.every(([, ok]) => ok) ? 0 : 1);
})();
