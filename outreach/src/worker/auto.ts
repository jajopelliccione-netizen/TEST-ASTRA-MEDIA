/**
 * «Approva: ci pensa lui». Per i clienti approvati il sistema scrive e risponde
 * da solo finche' non fissa una call o riceve un numero WhatsApp.
 *
 * L'AI propone, ma decide questo file: ogni testo passa da `controlla`, e al
 * primo dubbio la conversazione torna a una persona.
 */
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { adessoInItalia, festivo, giornoSettimana, momentoAdatto } from '@/lib/calendario';
import { partenza, prevedi, toccaAdesso, type Piano } from '@/lib/quando';
import { leggiJson } from '@/lib/util';
import { cosaMancaPerLegge } from './email';
import { inviateOggi } from './invio';
import { spedisciBozza } from './spedisci';

export type ConfigAuto = {
  acceso: boolean;
  /** Le bozze nuove vanno in fila senza aspettare un'approvazione */
  daSolo: boolean;
  giorni: number[];
  dalle: string;
  alle: string;
  minimo: number | null;
  massimo: number | null;
};

const VUOTA: ConfigAuto = { acceso: false, daSolo: true, giorni: [], dalle: '10:00', alle: '18:00', minimo: null, massimo: null };
const MAX_REPLICHE = 6;

export async function leggiAuto(): Promise<ConfigAuto> {
  const r = await db.impostazione.findUnique({ where: { chiave: 'auto' } });
  try {
    return r ? { ...VUOTA, ...(JSON.parse(r.valore) as Partial<ConfigAuto>) } : VUOTA;
  } catch {
    return VUOTA;
  }
}

export const salvaAuto = (c: ConfigAuto) =>
  db.impostazione.upsert({
    where: { chiave: 'auto' },
    create: { chiave: 'auto', valore: JSON.stringify(c) },
    update: { valore: JSON.stringify(c) },
  });

const chiaveLead = (leadId: string) => `auto:${leadId}`;
export const affidato = async (leadId: string) =>
  Boolean(await db.impostazione.findUnique({ where: { chiave: chiaveLead(leadId) } }));
export const affida = (leadId: string) =>
  db.impostazione.upsert({ where: { chiave: chiaveLead(leadId) }, create: { chiave: chiaveLead(leadId), valore: 'si' }, update: {} });
export const riprendi = (leadId: string) => db.impostazione.deleteMany({ where: { chiave: chiaveLead(leadId) } });

/** Le mezz'ore libere per una call, dal giorno dopo `oggi` in poi ("2026-12-29T10:00", ora italiana). */
export async function orariLiberi(c: ConfigAuto, oggi = adessoInItalia().giorno): Promise<string[]> {
  if (!c.giorni.length) return [];
  const occupate = await db.call.findMany({
    where: { stato: { not: 'ANNULLATA' }, inizio: { gte: new Date(`${oggi}T00:00:00Z`) } },
    select: { inizio: true, durataMin: true },
  });
  const min = (o: string) => Number(o.slice(0, 2)) * 60 + Number(o.slice(3, 5));
  const liberi: string[] = [];
  for (let i = 1; i <= 21 && liberi.length < 60; i++) {
    const g = new Date(Date.parse(`${oggi}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
    if (!c.giorni.includes(giornoSettimana(g)) || festivo(g)) continue;
    for (let m = min(c.dalle); m + 30 <= min(c.alle); m += 30) {
      const quando = `${g}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const inizio = Date.parse(`${quando}:00Z`);
      if (!occupate.some((o) => inizio < o.inizio.getTime() + o.durataMin * 60_000 && inizio + 1_800_000 > o.inizio.getTime()))
        liberi.push(quando);
    }
  }
  return liberi;
}

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
export const orarioLeggibile = (o: string) => `${GIORNI[giornoSettimana(o.slice(0, 10))]} ${o.slice(8, 10)}/${o.slice(5, 7)} alle ${o.slice(11)}`;

export type Azione = 'RISPONDI' | 'CALL' | 'WHATSAPP';

/** Perche' questa replica NON puo' partire da sola. null = va bene. */
export function controlla(
  testo: string,
  azione: Azione,
  orario: string | null,
  c: ConfigAuto,
  liberi: string[],
): string | null {
  const t = testo.toLowerCase();
  if (testo.length < 30) return 'la replica è vuota o troppo corta';
  if (/\[/.test(testo)) return 'manca un’informazione che sai solo tu';
  if (/https?:|www\./.test(t)) return 'la replica contiene un link';
  if (/garant|gratis|gratuit|scont|rimbors|omaggio/.test(t)) return 'la replica promette qualcosa che devi decidere tu';

  // Prezzi: solo dentro la fascia scelta da te
  const importi = [...t.matchAll(/€\s*(\d[\d.]*)|(\d[\d.]*)(?:,\d+)?\s*(?:€|eur)/g)].map((m) => Number((m[1] ?? m[2]).replace(/\./g, '')));
  const numeri = [...t.matchAll(/\d[\d.]*\d/g)].map((m) => Number(m[0].replace(/\./g, ''))).filter((n) => n >= 100 && !(n >= 2025 && n <= 2030));
  if (/\b(?:\w*cento\w*|\w*mila|mille)\b/.test(t) || [...importi, ...numeri].some((n) => c.minimo == null || c.massimo == null || n < c.minimo || n > c.massimo))
    return 'si parla di un prezzo fuori dalla fascia che hai scelto';

  // Orari: solo quelli liberi
  const ore = [...t.matchAll(/\b(\d{1,2})[:.](\d\d)\b|\balle (?:ore )?(\d{1,2})\b(?![:.]\d)/g)].map(
    (m) => `${(m[1] ?? m[3]).padStart(2, '0')}:${m[2] ?? '00'}`,
  );
  if (ore.some((o) => !liberi.some((l) => l.endsWith(o)))) return 'propone un orario in cui non sei libero';

  if (azione === 'CALL') {
    if (!orario || !liberi.includes(orario)) return 'l’orario chiesto non è fra quelli liberi';
    if (!t.includes(GIORNI[giornoSettimana(orario.slice(0, 10))]) || !ore.includes(orario.slice(11)) || new Set(ore).size > 1)
      return 'giorno e ora della conferma non sono chiari';
  } else if (/\bconferm(o|ata|ato|iamo)\b|\bfissat[ao]\b/.test(t)) return 'sembra confermare una call senza un orario certo';
  return null;
}

/** Avvisa il titolare sulla sua casella. Se non riesce, resta il segno nel pannello. */
export async function avvisa(oggetto: string, testo: string): Promise<void> {
  const { INVIO_ATTIVO, BREVO_API_KEY, MITTENTE_EMAIL, REPLY_TO } = process.env;
  if (String(INVIO_ATTIVO).toLowerCase() !== 'true' || !BREVO_API_KEY || !MITTENTE_EMAIL || !REPLY_TO) return;
  await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Astra Outreach', email: MITTENTE_EMAIL },
      to: [{ email: REPLY_TO }],
      subject: oggetto,
      textContent: testo,
    }),
  }).catch(() => {});
}

export async function troppeRepliche(leadId: string): Promise<boolean> {
  return (await db.bozzaEmail.count({ where: { leadId, stato: 'APPROVATA', modelloLlm: { startsWith: 'auto:' } } })) >= MAX_REPLICHE;
}

/** Promesse che nessuno ha riletto: queste restano in «Da inviare». */
const PROMESSE = /gratis|gratuit|garan(?:t|zi)|\d\s*%|prim[oi] su google|raddoppi/i;
export const puoAndareDaSola = (oggetto: string, corpo: string) =>
  !PROMESSE.test(`${oggetto}\n${corpo}`) && !/\[INSERISCI/i.test(corpo) && !cosaMancaPerLegge(corpo).length;

/** Mette in fila le bozze in attesa, al massimo ottanta per volta. Torna quante. */
export async function mettiInFila(leadId?: string): Promise<number> {
  if (!(await leggiAuto()).acceso) return 0;
  const bozze = await db.bozzaEmail.findMany({
    where: {
      stato: 'DA_APPROVARE',
      ...(leadId ? { leadId } : {}),
      // Chi e' gia' stato fermato una volta tornerebbe a fermarsi
      lead: { email: { not: null }, stato: 'BOZZA_PRONTA', eventi: { none: { tipo: { in: ['PASSA_A_TE', 'RIPRESO_A_MANO'] } } } },
    },
    orderBy: { creataIl: 'asc' },
    select: { id: true, leadId: true, oggetto: true, corpo: true },
    take: 80,
  });
  const buone = bozze.filter((b) => puoAndareDaSola(b.oggetto, b.corpo));
  if (!buone.length) return 0;
  const lead = buone.map((b) => b.leadId);
  const gia = new Set(
    (await db.impostazione.findMany({ where: { chiave: { in: lead.map(chiaveLead) } }, select: { chiave: true } })).map((x) => x.chiave),
  );
  const nuovi = lead.filter((l) => !gia.has(chiaveLead(l)));
  if (nuovi.length) await db.impostazione.createMany({ data: nuovi.map((l) => ({ chiave: chiaveLead(l), valore: 'si' })) });
  await db.lead.updateMany({ where: { id: { in: lead } }, data: { stato: 'APPROVATA' } });
  const { count } = await db.bozzaEmail.updateMany({
    where: { id: { in: buone.map((b) => b.id) }, stato: 'DA_APPROVARE' },
    data: { stato: 'IN_CODA', decisaIl: new Date() },
  });
  await db.eventoLog.create({ data: { leadId: leadId ?? null, tipo: 'AFFIDATO', dettaglio: leadId ? 'Da solo' : `${count} messe in fila insieme` } });
  return count;
}

/** Quante prime email ha scelto il titolare per un giorno, se l'ha fatto. */
export async function leggiPiano(): Promise<Piano | null> {
  return leggiJson<Piano | null>((await db.impostazione.findUnique({ where: { chiave: 'piano_invii' } }))?.valore, null);
}
export async function salvaPiano(p: Piano): Promise<void> {
  const valore = JSON.stringify(p);
  await db.impostazione.upsert({ where: { chiave: 'piano_invii' }, create: { chiave: 'piano_invii', valore }, update: { valore } });
}

/**
 * Spedisce cio' che e' pronto per i clienti affidati, una email per giro: le
 * prime quando tocca a loro (vedi quando.ts), le risposte solo dopo la loro attesa.
 * Solo con l'invio vero acceso: una prova segnerebbe come contattati clienti che
 * non hanno ricevuto niente.
 */
export async function lavoraCoda(quali: 'prime' | 'risposte'): Promise<number> {
  if (String(process.env.INVIO_ATTIVO).toLowerCase() !== 'true' || !momentoAdatto()) return 0;
  const c = await leggiAuto();
  if (!c.acceso) return 0;

  const adesso = new Date();
  let pronte;
  if (quali === 'risposte') {
    pronte = (
      await db.bozzaEmail.findMany({
        where: { stato: 'RISPOSTA_PRONTA', modelloLlm: { startsWith: 'auto:' } },
        orderBy: { creataIl: 'asc' },
        take: 50,
        include: { lead: true },
      })
    ).filter((b) => partenza(b.id, b.creataIl) <= adesso);
  } else {
    const [piano, partite] = await Promise.all([leggiPiano(), inviateOggi()]);
    if (!toccaAdesso(piano, partite, adesso)) return 0;
    pronte = await db.bozzaEmail.findMany({ where: { stato: 'IN_CODA' }, orderBy: { decisaIl: 'asc' }, take: 1, include: { lead: true } });
  }

  const b = pronte[0];
  if (!b) return 0;
  const esito = await spedisciAffidata(b, c);
  if (!esito) return 0;
  if ('errore' in esito) {
    await passaAllaPersona(b.leadId, b.lead.ragioneSociale, esito.errore);
    await db.bozzaEmail.updateMany({ where: { id: b.id, stato: 'IN_CODA' }, data: { stato: 'DA_APPROVARE' } });
    await db.bozzaEmail.updateMany({ where: { id: b.id, stato: 'RISPOSTA_PRONTA' }, data: { modelloLlm: 'workers-ai' } });
    return 0;
  }
  return 1;
}

/** «Invia subito»: l'email programmata parte ora e lui continua a seguire il cliente. */
export async function anticipa(leadId: string): Promise<{ ok: true } | { errore: string }> {
  if (String(process.env.INVIO_ATTIVO).toLowerCase() !== 'true') return { errore: 'L’invio vero è spento.' };
  const b = await db.bozzaEmail.findFirst({
    where: { leadId, OR: [{ stato: 'IN_CODA' }, { stato: 'RISPOSTA_PRONTA', modelloLlm: { startsWith: 'auto:' } }] },
    include: { lead: true },
  });
  const esito = b && (await spedisciAffidata(b, await leggiAuto()));
  return esito ?? { errore: 'Non c’è più un’email programmata: ricarica la pagina.' };
}

type Affidata = Prisma.BozzaEmailGetPayload<{ include: { lead: true } }>;

/** Null se il cliente non e' piu' affidato. Un errore non cambia niente: decide chi chiama. */
async function spedisciAffidata(b: Affidata, c: ConfigAuto): Promise<{ ok: true } | { errore: string } | null> {
  if (!(await affidato(b.leadId)) || ['NON_CONTATTABILE', 'SCARTATO', 'CLIENTE'].includes(b.lead.stato)) return null;
  const [, azione, ...resto] = (b.modelloLlm ?? '').split(':');
  const orario = azione === 'CALL' ? resto.join(':') : null;

  // Nel frattempo l'orario puo' essere stato preso o i limiti cambiati
  const motivo =
    b.stato === 'RISPOSTA_PRONTA'
      ? controlla(b.corpo.split('\n\n—\n')[0], azione as Azione, orario, c, await orariLiberi(c))
      : null;
  const esito = motivo ? { errore: motivo } : await spedisciBozza(b.id);
  if ('errore' in esito) return esito;

  if (orario) {
    await db.call.create({ data: { leadId: b.leadId, inizio: new Date(`${orario}:00Z`), stato: 'CONFERMATA' } });
    await db.lead.update({ where: { id: b.leadId }, data: { stato: 'CALL_FISSATA' } });
    await db.eventoLog.create({ data: { leadId: b.leadId, tipo: 'CALL_FISSATA', dettaglio: orario } });
    await riprendi(b.leadId);
    await avvisa(`Call fissata: ${b.lead.ragioneSociale}`, `${b.lead.ragioneSociale} ha accettato una call ${orarioLeggibile(orario)}.\nMandagli il link o il numero a cui sentirvi.`);
  } else if (azione === 'WHATSAPP') {
    await riprendi(b.leadId);
    await avvisa(`Contatto WhatsApp: ${b.lead.ragioneSociale}`, `${b.lead.ragioneSociale} ha lasciato il suo numero. Lo trovi in «Risposte», con il tasto per aprire la chat.`);
  }
  return { ok: true };
}

/** Il sistema si ferma con questo cliente e lo dice. */
export async function passaAllaPersona(leadId: string, nome: string, motivo: string): Promise<void> {
  await riprendi(leadId);
  await db.eventoLog.create({ data: { leadId, tipo: 'PASSA_A_TE', dettaglio: motivo } });
  await avvisa(`Serve te: ${nome}`, `Con ${nome} mi fermo io e continui tu.\nMotivo: ${motivo}.\nTrovi tutto nel pannello.`);
}

/** Quando esce ogni email in coda (per id della bozza), o perche' e' ferma. */
export async function uscite(): Promise<{ ferma: string } | { quando: Map<string, Date>; giorni: Array<[giorno: string, quante: number]>; inCoda: number }> {
  if (String(process.env.INVIO_ATTIVO).toLowerCase() !== 'true') return { ferma: 'l’invio vero è spento' };
  if (!(await leggiAuto()).acceso) return { ferma: '«Automatico» è spento' };
  const spedibile = { lead: { stato: { notIn: ['NON_CONTATTABILE', 'SCARTATO', 'CLIENTE'] } } };
  const [risposte, prime, piano, partite] = await Promise.all([
    db.bozzaEmail.findMany({
      where: { stato: 'RISPOSTA_PRONTA', modelloLlm: { startsWith: 'auto:' }, ...spedibile },
      orderBy: { creataIl: 'asc' },
      select: { id: true, creataIl: true },
      take: 200,
    }),
    db.bozzaEmail.findMany({
      where: { stato: 'IN_CODA', ...spedibile },
      orderBy: { decisaIl: 'asc' },
      select: { id: true },
      take: 1000,
    }),
    leggiPiano(),
    inviateOggi(),
  ]);
  const quando = prevedi({
    risposte: risposte.map((b) => ({ id: b.id, dal: partenza(b.id, b.creataIl) })),
    prime: prime.map((b) => b.id),
    piano,
    partite,
  });
  const giorni = new Map<string, number>();
  for (const { id } of prime) {
    // Fra le 9 e le 18 italiane il giorno UTC e' lo stesso
    const g = quando.get(id)?.toISOString().slice(0, 10);
    if (g) giorni.set(g, (giorni.get(g) ?? 0) + 1);
  }
  return { quando, giorni: [...giorni], inCoda: prime.length };
}
