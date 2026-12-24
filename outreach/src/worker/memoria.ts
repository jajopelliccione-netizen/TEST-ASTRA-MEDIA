/**
 * Si ricorda ogni azienda gia' proposta, cosi' non torna mai due volte: ne' se
 * la scheda e' stata eliminata, ne' se ricompare con un'altra email o con il
 * nome scritto un po' diverso.
 */
import { db } from '@/lib/db';

export type Riconoscibile = {
  ragioneSociale: string;
  citta: string;
  email?: string | null;
  sitoUrl?: string | null;
  fonteUrl?: string | null;
};

const PAROLE_COMUNI =
  /\b(ristorante|trattoria|osteria|pizzeria|bar|caffe|parrucchieri|parrucchiere|parrucchiera|salone|studio|dentistico|hotel|officina|autofficina|srl|srls|snc|sas|spa|di|da|del|della|dei|il|lo|la|i|gli|le|l|e|a|al|alla)\b/g;

const semplice = (s: string) =>
  s.toLowerCase().replace(/\./g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function chiaviDi(l: Riconoscibile): string[] {
  const nome = semplice(l.ragioneSociale);
  const distintivo = nome.replace(PAROLE_COMUNI, ' ').replace(/\s+/g, '');
  const host = l.sitoUrl?.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
  return [
    `nome:${distintivo.length >= 4 ? distintivo : nome}|${semplice(l.citta)}`,
    l.email ? `email:${l.email.toLowerCase()}` : '',
    host ? `sito:${host}` : '',
    l.fonteUrl ? `mappa:${l.fonteUrl}` : '',
  ].filter(Boolean);
}

async function impronta(chiave: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chiave));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Le impronte, fra queste, che conosciamo gia'. */
async function conosciute(impronte: string[]): Promise<Set<string>> {
  const note = new Set<string>();
  for (let i = 0; i < impronte.length; i += 90)
    (await db.memoria.findMany({ where: { chiave: { in: impronte.slice(i, i + 90) } } })).forEach((m) =>
      note.add(m.chiave),
    );
  return note;
}

/** Solo le aziende mai viste (ne' in memoria ne' ripetute nell'elenco). */
export async function maiViste<T extends Riconoscibile>(elenco: T[]): Promise<T[]> {
  const conChiavi = await Promise.all(
    elenco.map(async (l) => ({ l, k: await Promise.all(chiaviDi(l).map(impronta)) })),
  );
  const note = await conosciute(conChiavi.flatMap((x) => x.k));
  return conChiavi
    .filter(({ k }) => {
      if (k.some((x) => note.has(x))) return false;
      k.forEach((x) => note.add(x));
      return true;
    })
    .map(({ l }) => l);
}

/** Una volta sola: mette in memoria i contatti salvati prima che esistesse. */
export async function ricordaArchivio(): Promise<void> {
  const chiave = 'archivio_ricordato';
  if (await db.impostazione.findUnique({ where: { chiave } })) return;
  await ricorda(await db.lead.findMany({ take: 1000 }));
  await db.impostazione.create({ data: { chiave, valore: 'si' } });
}

export async function ricorda(elenco: Riconoscibile[]): Promise<void> {
  const tutte = [...new Set(await Promise.all(elenco.flatMap(chiaviDi).map(impronta)))];
  const note = await conosciute(tutte);
  const nuove = tutte.filter((k) => !note.has(k));
  if (nuove.length) await db.memoria.createMany({ data: nuove.map((chiave) => ({ chiave })) });
}

/** Vero se l'indirizzo e' di un'azienda gia' proposta, anche se poi eliminata. */
export async function emailConosciuta(email: string): Promise<boolean> {
  return (await conosciute([await impronta(`email:${email.toLowerCase()}`)])).size > 0;
}
