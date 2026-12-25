import { festivo, momentoAdatto } from '../src/lib/calendario';
import { giornoEOra, prevedi } from '../src/lib/quando';
import { controlla, type ConfigAuto } from '../src/worker/auto';

const c: ConfigAuto = { acceso: true, giorni: [2], dalle: '10:00', alle: '12:00', minimo: 400, massimo: 600 };
const senza = { ...c, minimo: null, massimo: null };
const liberi = ['2026-12-29T10:00', '2026-12-29T10:30'];
const no = (t: string, a: 'RISPONDI' | 'CALL' = 'RISPONDI', o: string | null = null, k = c) => controlla(`Buongiorno, grazie per il messaggio. ${t}`, a, o, k, liberi) !== null;
const chi = (n: number, p = 'p') => Array.from({ length: n }, (_, i) => p + i);
const natale = new Date('2026-12-25T10:00:00Z');
const q = prevedi({ risposte: chi(3, 'r'), prime: chi(12), giaOggi: 0, tetto: 10 }, natale);
const ora = (id: string) => giornoEOra(q.get(id)!);
const pieno = prevedi({ risposte: [], prime: ['x'], giaOggi: 10, tetto: 10 }, new Date('2026-12-29T09:10:00Z'));
const luglio = prevedi({ risposte: [], prime: ['x'], giaOggi: 0, tetto: 10 }, new Date('2027-07-05T20:00:00Z'));
const prove: Array<[string, boolean]> = [
  ['vigilia, Natale, Pasquetta 2027 festivi', festivo('2026-12-24') && festivo('2026-12-25') && festivo('2027-03-29')],
  ['oggi (vigilia) non scrive', !momentoAdatto(new Date('2026-12-24T10:00:00Z'))],
  ['domenica e sabato non scrive', !momentoAdatto(new Date('2026-12-27T10:00:00Z')) && !momentoAdatto(new Date('2027-01-09T10:00:00Z'))],
  ['martedì 10:00 scrive, 18:30 no', momentoAdatto(new Date('2026-12-29T09:00:00Z')) && !momentoAdatto(new Date('2026-12-29T17:30:00Z'))],
  ['ora legale: 7:30 UTC di luglio = 9:30', momentoAdatto(new Date('2027-07-06T07:30:00Z'))],
  ['prezzo nella fascia: passa', !no('Per una landing page siamo sui 600 euro.')],
  ['prezzo sotto il minimo: fermo', no('Possiamo fare 350 euro.') && no('Possiamo fare 350.')],
  ['prezzo in lettere: fermo', no('Possiamo fare trecento euro.')],
  ['prezzo senza fascia: fermo', no('Siamo sui 500 euro.', 'RISPONDI', null, senza)],
  ['Milano non è un prezzo', !no('Lavoriamo anche con attività di Milano e di altre città.')],
  ['sconti, garanzie, link, buchi: fermo', no('Le faccio uno sconto.') && no('Risultato garantito.') && no('Veda www.x.it') && no('[INSERISCI: x]')],
  ['orario libero: passa', !no('Le andrebbe martedì 29/12 alle 10:00 o alle 10:30?')],
  ['orario occupato: fermo', no('Le andrebbe martedì alle 15:00?') && no('Le andrebbe martedì alle 15?')],
  ['call confermata bene: passa', !no('Perfetto, a martedì 29/12 alle 10:00.', 'CALL', '2026-12-29T10:00')],
  ['call con testo diverso o orario preso: fermo', no('A mercoledì alle 10:00.', 'CALL', '2026-12-29T10:00') && no('A martedì alle 10:00.', 'CALL', '2026-12-29T11:00')],
  ['conferma senza orario: fermo', no('La call è confermata.')],
  ['a Natale: prima le risposte, da lunedì 28 alle 9', ora('r0') === 'lunedì 28 dicembre alle 09:00' && ora('r2') === 'lunedì 28 dicembre alle 09:30'],
  ['una prima email per giro, dopo le risposte', ora('p0') === 'lunedì 28 dicembre alle 09:30' && ora('p1') === 'lunedì 28 dicembre alle 10:00'],
  ['oltre dieci al giorno si passa al giorno dopo', ora('p9') === 'lunedì 28 dicembre alle 14:00' && ora('p10') === 'martedì 29 dicembre alle 09:00'],
  ['tetto già raggiunto: domani', giornoEOra(pieno.get('x')!) === 'mercoledì 30 dicembre alle 09:00'],
  ['ora legale: alle 9 italiane', giornoEOra(luglio.get('x')!) === 'martedì 6 luglio alle 09:00'],
];
for (const [n, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', n);
if (prove.some(([, ok]) => !ok)) process.exit(1);
