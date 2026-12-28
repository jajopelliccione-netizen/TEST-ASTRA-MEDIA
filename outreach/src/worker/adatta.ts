/**
 * Quando il titolare corregge un'email, anche le altre in attesa si adeguano.
 *
 * Si riscrivono solo le bozze nate prima dell'ultimo riassunto dello stile, o senza
 * AI, una per volta. Quelle che ha gia' corretto lui non si toccano: hanno modello
 * 'corretta' o, se di prima, l'evento BOZZA_RISCRITTA.
 */
import { db } from '@/lib/db';
import { leggiJson } from '@/lib/util';
import { LIMITE_GROQ } from './ai';
import { componiEmail, scriviSuMisura, TESTO_NON_ADATTO } from './email';
import { aggiornaStile, leggi, scrivi, stileDaAggiornare } from './impara';

/**
 * Solo le prossime che vedra': riscriverle tutte a ogni correzione finirebbe il
 * limite giornaliero dell'AI. Le altre si adattano quando arriva il loro turno.
 */
const PROSSIME = 10;

async function inAttesa() {
  const [quando, fatte, prossime] = await Promise.all([
    leggi('stile_quando'),
    leggi('stile_fatte'),
    db.bozzaEmail.findMany({ where: { stato: 'DA_APPROVARE' }, orderBy: { creataIl: 'asc' }, take: PROSSIME, select: { id: true } }),
  ]);
  const gia = leggiJson<string[]>(fatte, []);
  const id = prossime.map((b) => b.id).filter((x) => !gia.includes(x));
  return {
    dove: {
      stato: 'DA_APPROVARE',
      id: { in: id },
      // 'base': scritta senza AI perche' il limite era finito
      OR: [{ modelloLlm: 'base' }, ...(quando ? [{ modelloLlm: 'scheda', creataIl: { lt: new Date(quando) } }] : [])],
      lead: { eventi: { none: { tipo: 'BOZZA_RISCRITTA' } } },
    },
    fatte: gia,
  };
}

export type Passo =
  | { fatto: 'niente' | 'aspetta' | 'saltata' | 'errore'; restano: number }
  | { fatto: 'stile'; restano: number }
  | { fatto: 'bozza'; restano: number; id: string; oggetto: string; corpo: string };

export async function daAdattare(): Promise<number> {
  const { dove } = await inAttesa();
  return db.bozzaEmail.count({ where: dove });
}

export async function serveAdattare(): Promise<boolean> {
  return (await stileDaAggiornare()) || (await daAdattare()) > 0;
}

/** Un passo solo: prima il riassunto, se e' vecchio, poi una bozza. */
export async function adattaUnPasso(puoAspettare = false): Promise<Passo> {
  const stile = await aggiornaStile(puoAspettare);
  if (stile !== 'uguale') return { fatto: stile === 'nuovo' ? 'stile' : stile, restano: await daAdattare() };

  const { dove, fatte } = await inAttesa();
  const [bozza, quante] = await Promise.all([
    db.bozzaEmail.findFirst({ where: dove, orderBy: { creataIl: 'asc' }, include: { lead: { include: { analisi: true } } } }),
    db.bozzaEmail.count({ where: dove }),
  ]);
  if (!bozza) return { fatto: 'niente', restano: 0 };

  const a = bozza.lead.analisi;
  const difetti = leggiJson<string[]>(a?.problemi, []);
  const sito = a?.riassuntoSito ?? '';
  const nuova = await scriviSuMisura(
    componiEmail(bozza.lead, {
      urlSito: a?.sitoEsiste ? a.urlAnalizzato : null,
      difetti,
      social: /^Instagram: c’è/m.test(sito) ? 'Instagram' : /^Facebook: c’è/m.test(sito) ? 'Facebook' : null,
    }),
    bozza.lead,
    [a?.riassuntoAttivita ?? '', sito.replace(/https?:\S+/g, ''), ...difetti].join('\n'),
    puoAspettare,
  );
  if ('errore' in nuova && nuova.errore === LIMITE_GROQ) return { fatto: 'aspetta', restano: quante };
  if ('errore' in nuova && nuova.errore !== TESTO_NON_ADATTO) {
    console.error('adatta:', nuova.errore);
    return { fatto: 'errore', restano: quante };
  }
  // Se il testo non andava bene non si ritenta: resta quello di prima
  await scrivi('stile_fatte', JSON.stringify([...fatte, bozza.id]));
  if ('errore' in nuova) return { fatto: 'saltata', restano: quante - 1 };

  // Se intanto il titolare l'ha corretta o inviata, vince lui
  const { oggetto, corpo } = nuova;
  const { count } = await db.bozzaEmail.updateMany({
    where: { id: bozza.id, stato: 'DA_APPROVARE', modelloLlm: bozza.modelloLlm, corpo: bozza.corpo },
    data: { oggetto, corpo, modelloLlm: 'scheda' },
  });
  if (!count) return { fatto: 'saltata', restano: quante - 1 };
  return { fatto: 'bozza', restano: quante - 1, id: bozza.id, oggetto, corpo };
}
