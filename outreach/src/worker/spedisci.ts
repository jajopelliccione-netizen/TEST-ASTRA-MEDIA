/** L'unico modo in cui una bozza parte, sia col tasto sia in automatico. */
import { db } from '@/lib/db';
import { inviaEmail } from './invio';

const uguale = (s: string) => s.replace(/\s+/g, ' ').trim();
const SPEDIBILI = ['DA_APPROVARE', 'RISPOSTA_PRONTA', 'IN_CODA'];

export async function spedisciBozza(
  id: string,
  corretta: { oggetto?: string; corpo?: string } = {},
): Promise<{ ok: true; simulato: boolean } | { errore: string }> {
  const bozza = await db.bozzaEmail.findUnique({ where: { id }, include: { lead: true } });
  if (!bozza) return { errore: 'Bozza non trovata.' };
  if (!SPEDIBILI.includes(bozza.stato)) return { errore: 'Questa bozza non è più valida: ricarica la pagina.' };

  // Prenotata prima di spedire: tasto e automatico insieme non la mandano due volte
  const presa = await db.bozzaEmail.updateMany({ where: { id, stato: bozza.stato }, data: { stato: 'IN_INVIO' } });
  if (presa.count !== 1) return { errore: 'La sta già mandando qualcun altro: ricarica la pagina.' };

  const oggetto = corretta.oggetto || bozza.oggetto;
  const corpo = corretta.corpo || bozza.corpo;
  const eRisposta = bozza.stato === 'RISPOSTA_PRONTA';
  const ultima = eRisposta
    ? await db.messaggio.findFirst({ where: { leadId: bozza.leadId, direzione: 'ENTRATA' }, orderBy: { dataIl: 'desc' } })
    : null;

  const esito = await inviaEmail({
    leadId: bozza.leadId,
    bozzaId: bozza.id,
    destinatario: ultima?.mittente || bozza.lead.email || '',
    oggetto,
    corpo,
    ...(eRisposta ? { rispostaA: ultima?.messageId ?? null } : {}),
  });

  if (!esito.ok) {
    await db.bozzaEmail.update({ where: { id }, data: { stato: bozza.stato } });
    await db.eventoLog.create({ data: { leadId: bozza.leadId, tipo: 'INVIO_BLOCCATO', dettaglio: esito.motivo } });
    return { errore: esito.motivo };
  }

  await db.bozzaEmail.update({ where: { id }, data: { oggetto, corpo, stato: 'APPROVATA', decisaIl: new Date() } });
  await imparaCorrezione(id, eRisposta ? 'RISPOSTA' : 'PRIMA_EMAIL', bozza.lead.settore, bozza.corpo, corpo);
  return { ok: true, simulato: esito.simulato };
}

/**
 * Quello che la persona ha cambiato e' la lezione piu' preziosa. Una sola per
 * bozza: se la ritocca piu' volte resta il testo dell'AI e l'ultima versione sua.
 */
export async function imparaCorrezione(bozzaId: string, tipo: string, settore: string, prima: string, dopo: string) {
  if (uguale(prima) === uguale(dopo)) return false;
  const id = `mano-${bozzaId}`;
  await db.correzione.upsert({
    where: { id },
    create: { id, tipo, settore, prima, dopo },
    update: { dopo, creataIl: new Date() },
  });
  return true;
}
