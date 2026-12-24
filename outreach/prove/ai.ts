import { leggiRisposta } from '../src/worker/ai';
const r = (x: unknown) => leggiRisposta<{ corpo: string }>(x).corpo;
const prove: Array<[string, boolean]> = [
  ['oggetto già pronto', r({ corpo: 'a' }) === 'a'],
  ['a capo veri nelle stringhe', r('Ecco:\n{"corpo":"Buongiorno,\n\nle dico \\"sì\\"."}\nfine') === 'Buongiorno,\n\nle dico "sì".'],
];
for (const [n, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', n);
if (prove.some(([, ok]) => !ok)) process.exit(1);
