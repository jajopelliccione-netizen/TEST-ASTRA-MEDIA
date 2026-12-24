/**
 * Il lavoro di ogni giorno: cerca attivita' nuove, ne prepara la scheda e la
 * bozza, e le mette in «Da inviare». NON MANDA NIENTE: l'email parte solo
 * quando una persona preme «Invia email».
 *
 * Ogni giro fa poco e si ferma; il ritmo lo da' il lavoro pianificato.
 */

import { db } from '@/lib/db';
import { andamento, convenienza, impara } from './impara';
import { ricordaArchivio } from './memoria';
import { preparaScheda } from './prepara';
import { cerca, salva } from './ricerca';

/** Ogni quanto ripassare sulla stessa citta': la mappa cambia lentamente. */
const GIORNI_FRA_RICERCHE = 30;
const PER_GIRO = 2;

const numero = (nome: string, difetto: number) => Number(process.env[nome]) || difetto;

/** La prima citta' di RICERCA_CITTA non ancora esaurita, o null. */
async function prossimaCitta(): Promise<string | null> {
  const citta = (process.env.RICERCA_CITTA ?? '').split(',').map((c) => c.trim()).filter(Boolean);
  const fatte = await db.eventoLog.findMany({
    where: { tipo: 'CITTA_FINITA', creatoIl: { gte: new Date(Date.now() - GIORNI_FRA_RICERCHE * 86_400_000) } },
    select: { dettaglio: true },
  });
  return citta.find((c) => !fatte.some((f) => f.dettaglio === c)) ?? null;
}

export type Resoconto = {
  nuovi: number;
  bozze: number;
  scartati: number;
  motivo?: string;
};

export async function cicloAutomatico({ budgetMs = 22_000 } = {}): Promise<Resoconto> {
  const r: Resoconto = { nuovi: 0, bozze: 0, scartati: 0 };
  if (String(process.env.AUTOMATICO_ATTIVO).toLowerCase() !== 'true')
    return { ...r, motivo: 'AUTOMATICO_ATTIVO non è "true".' };
  const scadenza = Date.now() + budgetMs;
  await ricordaArchivio();
  await impara();

  const inizioGiorno = new Date();
  inizioGiorno.setHours(0, 0, 0, 0);
  const [inAttesa, diOggi] = await Promise.all([
    db.bozzaEmail.count({ where: { stato: 'DA_APPROVARE' } }),
    db.bozzaEmail.count({ where: { modelloLlm: 'scheda', versione: 1, creataIl: { gte: inizioGiorno } } }),
  ]);
  if (inAttesa >= numero('BOZZE_IN_ATTESA_MAX', 15))
    return { ...r, motivo: `Ci sono già ${inAttesa} email in «Da inviare»: aspetto che le guardi.` };
  const mancano = numero('BOZZE_AL_GIORNO', 10) - diOggi;
  if (mancano <= 0) return { ...r, motivo: 'Le bozze di oggi sono già pronte.' };

  // ── 1. Cercare, solo quando non c'e' piu' nessuno da esaminare ───────────
  const daEsaminare = { fonte: 'OSM', stato: 'NUOVO' };
  if ((await db.lead.count({ where: daEsaminare })) === 0) {
    const citta = await prossimaCitta();
    if (!citta) return { ...r, motivo: 'Città finite: aggiungine a RICERCA_CITTA.' };
    try {
      const { salvati, restano } = await salva(await cerca(citta, scadenza));
      r.nuovi = salvati;
      await db.eventoLog.create({
        data: { tipo: 'RICERCA', dettaglio: `${citta}: ${salvati} nuovi, ${restano} per la prossima volta` },
      });
      if (!restano) await db.eventoLog.create({ data: { tipo: 'CITTA_FINITA', dettaglio: citta } });
    } catch (e) {
      r.motivo = `Ricerca a ${citta} fallita, si riprova al prossimo giro: ${e instanceof Error ? e.message : e}`;
      await db.eventoLog.create({ data: { tipo: 'RICERCA_FALLITA', dettaglio: r.motivo } });
      return r;
    }
  }

  // ── 2. Esaminare e preparare ─────────────────────────────────────────────
  // Prima i settori che rispondono meglio, e a parita' chi non ha un sito
  const come = new Map((await andamento()).map((a) => [a.settore, a]));
  const voto = (l: { settore: string; sitoUrl: string | null }) =>
    convenienza(come.get(l.settore)) + (l.sitoUrl ? 0 : 0.05);
  const lead = (await db.lead.findMany({ where: daEsaminare, orderBy: { creatoIl: 'asc' }, take: 60 }))
    .sort((a, b) => voto(b) - voto(a))
    .slice(0, 4);
  for (const l of lead) {
    if (r.bozze >= Math.min(PER_GIRO, mancano) || Date.now() > scadenza) break;
    // Prenotazione atomica: due giri sovrapposti non preparano lo stesso lead
    const preso = await db.lead.updateMany({ where: { id: l.id, stato: 'NUOVO' }, data: { stato: 'ANALIZZATO' } });
    if (preso.count !== 1) continue;
    try {
      const { stato } = await preparaScheda(l);
      if (stato === 'BOZZA_PRONTA') r.bozze++;
      else r.scartati++;
    } catch (e) {
      await db.eventoLog.create({
        data: { leadId: l.id, tipo: 'SCHEDA_FALLITA', dettaglio: e instanceof Error ? e.message : String(e) },
      });
    }
  }
  return r;
}
