import { festivo, momentoAdatto } from '../src/lib/calendario';
import { giornoEOra, partenza, prevedi, primoGiorno, toccaAdesso, type Piano } from '../src/lib/quando';
import { controlla, type ConfigAuto } from '../src/worker/auto';

const c: ConfigAuto = { acceso: true, daSolo: true, giorni: [2], dalle: '10:00', alle: '12:00', minimo: 400, massimo: 600 };
const senza = { ...c, minimo: null, massimo: null };
const liberi = ['2026-12-29T10:00', '2026-12-29T10:30'];
const no = (t: string, a: 'RISPONDI' | 'CALL' = 'RISPONDI', o: string | null = null, k = c) => controlla(`Buongiorno, grazie per il messaggio. ${t}`, a, o, k, liberi) !== null;
const chi = (n: number, p = 'p') => Array.from({ length: n }, (_, i) => p + i);
const natale = new Date('2026-12-25T10:00:00Z');
const q = prevedi({ risposte: chi(3, 'r').map((id) => ({ id, dal: new Date('2026-12-28T08:40:00Z') })), prime: chi(20) }, natale);
const ora = (id: string) => giornoEOra(q.get(id)!);
const luglio = prevedi({ risposte: [], prime: ['x'] }, new Date('2027-07-05T20:00:00Z'));
// Una giornata vera: a ogni giro decide `toccaAdesso`, e deve combaciare con la previsione
const giornata = (giorno: string, piano: Piano | null, gia = 0, dalle = '08:04') => {
  const uscite: string[] = [];
  for (let t = Date.parse(`${giorno}T${dalle}:20Z`); t < Date.parse(`${giorno}T17:00:00Z`); t += 300_000)
    if (toccaAdesso(piano, gia + uscite.length, new Date(t))) uscite.push(new Date(t).toISOString().slice(11, 16));
  return uscite;
};
const sabato = new Date('2027-01-02T10:00:00Z');
const lunedi = (quante: number): Piano => ({ giorno: '2027-01-04', quante, da: 0, gia: 0 });
const perGiorno = (m: Map<string, Date>) => [...m.values()].reduce<Record<string, number>>((o, d) => { const g = d.toISOString().slice(0, 10); o[g] = (o[g] ?? 0) + 1; return o; }, {});
const orari = (m: Map<string, Date>, g: string) => [...m.values()].map((d) => d.toISOString()).filter((d) => d.startsWith(g)).map((d) => d.slice(11, 16)).join();
const combacia = [0, 1, 7, 18, 40, 50, 107, 108].every((n) => {
  const vere = giornata('2027-01-04', lunedi(n));
  return vere.length === n && vere.join() === orari(prevedi({ risposte: [], prime: chi(200), piano: lunedi(n) }, sabato), '2027-01-04');
});
const meta: Piano = { giorno: '2027-01-04', quante: 30, da: 60, gia: 10 };
const aMezzogiorno = new Date('2027-01-04T13:00:00Z');
const ids = Array.from({ length: 200 }, () => crypto.randomUUID());
const minuti = (id: string, quando: string) => (partenza(id, new Date(quando)).getTime() - Date.parse(quando)) / 60_000;
const attese = ids.map((id) => minuti(id, '2026-12-29T09:00:00Z'));
const oraIt = (id: string, quando: string) => partenza(id, new Date(quando)).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 16);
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
  ['le risposte escono distanziate e mai in punto', ora('r0') === 'lunedì 28 dicembre alle 09:42' && ora('r1') === 'lunedì 28 dicembre alle 09:47' && ora('r2') === 'lunedì 28 dicembre alle 09:52'],
  ['una prima email ogni mezz’ora da lunedì 28 alle 9', ora('p0') === 'lunedì 28 dicembre alle 09:04' && ora('p1') === 'lunedì 28 dicembre alle 09:34'],
  ['nessun tetto: si va avanti fino alle 17:30, poi il giorno dopo', ora('p17') === 'lunedì 28 dicembre alle 17:34' && ora('p18') === 'martedì 29 dicembre alle 09:04'],
  ['in orario: attesa fra 4 e 12 minuti, diversa', attese.every((m) => m >= 4 && m <= 12) && new Set(attese).size === 9],
  ['di sera: la mattina dopo, fra 9:05 e 9:40', ids.every((id) => { const o = oraIt(id, '2026-12-29T20:00:00Z'); return o >= '2026-12-30 09:05' && o <= '2026-12-30 09:40'; })],
  ['alle 17:58: non parte dopo le 18', ids.every((id) => { const o = oraIt(id, '2026-12-29T16:58:00Z'); return o >= '2026-12-30 09:05' && o <= '2026-12-30 09:40'; })],
  ['a Natale: lunedì 28', ids.every((id) => oraIt(id, '2026-12-25T10:00:00Z').startsWith('2026-12-28'))],
  ['ora legale: alle 9 italiane', giornoEOra(luglio.get('x')!) === 'martedì 6 luglio alle 09:04'],
  ['primo giorno utile: sabato 2 gennaio → lunedì 4', primoGiorno(sabato).giorno === '2027-01-04' && primoGiorno(sabato).normali === 18 && primoGiorno(sabato).posti === 108],
  ['dopo le 18 della vigilia dell’Epifania → giovedì 7', primoGiorno(new Date('2027-01-05T17:00:00Z')).giorno === '2027-01-07'],
  ['quelle scelte partono tutte, agli orari previsti', combacia],
  ['senza scelta: 18, agli orari previsti', giornata('2027-01-04', null).join() === orari(prevedi({ risposte: [], prime: chi(200) }, sabato), '2027-01-04') && giornata('2027-01-04', null).length === 18],
  ['la scelta vale solo per quel giorno; il 6 è festa', JSON.stringify(perGiorno(prevedi({ risposte: [], prime: chi(80), piano: lunedi(40) }, sabato))) === '{"2027-01-04":40,"2027-01-05":18,"2027-01-07":18,"2027-01-08":4}'],
  ['scelta a metà giornata: partono solo le mancanti', giornata('2027-01-04', meta, 10, '13:04').length === 20 && perGiorno(prevedi({ risposte: [], prime: chi(50), piano: meta, partite: 10 }, aMezzogiorno))['2027-01-04'] === 20],
];
for (const [n, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', n);
if (prove.some(([, ok]) => !ok)) process.exit(1);
