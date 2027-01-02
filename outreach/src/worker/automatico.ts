/**
 * Il lavoro di ogni giorno: cerca attivita' nuove, ne prepara la scheda e la
 * bozza, e le mette in fila. Con «Manda senza chiedermi» spento, o se un controllo
 * ha un dubbio, restano in «Da inviare» e decide una persona (vedi auto.ts).
 *
 * Ogni giro fa poco e si ferma; il ritmo lo da' il lavoro pianificato.
 */

import { CITTA } from '@/lib/citta';
import { db } from '@/lib/db';
import { lavoraCoda, leggiAuto, mettiInFila } from './auto';
import { andamento, convenienza, leggi, scrivi, type Andamento } from './impara';
import { leggiJson } from '@/lib/util';
import { ricordaArchivio } from './memoria';
import { preparaScheda } from './prepara';
import { cerca, salva } from './ricerca';

/** Ogni quanto ripassare sulla stessa citta': la mappa cambia lentamente. */
const GIORNI_FRA_RICERCHE = 30;
/** Una bozza per giro, guardando al massimo tre aziende: i giri sono 288 al giorno. */
const ESAMI_PER_GIRO = 3;
/** Sotto questo numero di aziende da esaminare se ne cercano altre. */
const SCORTA = 40;

const numero = (nome: string, difetto: number) => Number(process.env[nome]) || difetto;

/**
 * La citta' in cui cercare adesso: quella visitata meno di recente fra quelle
 * non esaurite. Cosi' si gira tutta l'Italia, e una citta' che da' errore va in
 * fondo alla fila invece di bloccarla. RICERCA_CITTA, se c'e', restringe l'elenco.
 */
async function prossimaCitta(): Promise<string | null> {
  const scelte = (process.env.RICERCA_CITTA ?? '').split(',').map((c) => c.trim()).filter(Boolean);
  const eventi = await db.eventoLog.findMany({
    where: {
      tipo: { in: ['CITTA_FINITA', 'RICERCA', 'RICERCA_FALLITA'] },
      creatoIl: { gte: new Date(Date.now() - GIORNI_FRA_RICERCHE * 86_400_000) },
    },
    select: { tipo: true, dettaglio: true, creatoIl: true },
    orderBy: { creatoIl: 'desc' },
    take: 1500,
  });
  const finite = new Set(eventi.filter((e) => e.tipo === 'CITTA_FINITA').map((e) => e.dettaglio));
  const ultima = (c: string) => eventi.find((e) => e.dettaglio?.startsWith(`${c}: `))?.creatoIl.getTime() ?? 0;
  return (
    (scelte.length ? scelte : Object.keys(CITTA))
      .filter((c) => !finite.has(c))
      .map((c) => ({ c, quando: ultima(c) }))
      .sort((a, b) => a.quando - b.quando)[0]?.c ?? null
  );
}

export type Resoconto = {
  nuovi: number;
  bozze: number;
  scartati: number;
  motivo?: string;
};

const acceso = () => String(process.env.AUTOMATICO_ATTIVO).toLowerCase() === 'true';

/** L'andamento legge tutto l'archivio: per scegliere chi esaminare basta quello di oggi. */
async function andamentoDiOggi(): Promise<Andamento[]> {
  const oggi = new Date().toISOString().slice(0, 10);
  const salvato = leggiJson<{ giorno?: string; dati?: Andamento[] }>(await leggi('andamento_oggi'), {});
  if (salvato.giorno === oggi && salvato.dati) return salvato.dati;
  const dati = await andamento();
  await scrivi('andamento_oggi', JSON.stringify({ giorno: oggi, dati }));
  return dati;
}

/** Ogni cinque minuti, giorno e notte: manda una prima email se tocca a lei, altrimenti prepara una bozza e tiene piena la scorta. */
export async function preparaSchede({ budgetMs = 22_000 } = {}): Promise<Resoconto> {
  const r: Resoconto = { nuovi: 0, bozze: 0, scartati: 0 };
  if (!acceso()) return { ...r, motivo: 'AUTOMATICO_ATTIVO non è "true".' };
  const scadenza = Date.now() + budgetMs;
  const partite = await lavoraCoda('prime').catch((e) => {
    console.error('coda:', e instanceof Error ? e.message : e);
    return 0;
  });
  // Il resto al giro dopo: ogni giro ha un numero massimo di letture
  if (partite) return { ...r, motivo: 'Partita una prima email.' };

  const inizioGiorno = new Date();
  inizioGiorno.setHours(0, 0, 0, 0);
  const { acceso: attivo, daSolo } = await leggiAuto();
  const sole = attivo && daSolo;
  const [inAttesa, diOggi] = await Promise.all([
    db.bozzaEmail.count({ where: { stato: sole ? 'IN_CODA' : 'DA_APPROVARE' } }),
    db.bozzaEmail.count({ where: { modelloLlm: { in: ['scheda', 'base', 'corretta'] }, versione: 1, creataIl: { gte: inizioGiorno } } }),
  ]);
  if (inAttesa >= numero('BOZZE_IN_ATTESA_MAX', 100))
    return { ...r, motivo: sole ? `Ci sono già ${inAttesa} email in fila.` : `Ci sono già ${inAttesa} email in «Da inviare»: aspetto che le guardi.` };
  const mancano = numero('BOZZE_AL_GIORNO', 50) - diOggi;
  if (mancano <= 0) return { ...r, motivo: 'Le bozze di oggi sono già pronte.' };

  await ricordaArchivio();
  const daEsaminare = { fonte: 'OSM', stato: 'NUOVO' };

  // ── 1. Cercarne altri prima di restare senza ─────────────────────────────
  // I server della mappa sono spesso sovraccarichi: cercando in anticipo, un
  // tentativo a vuoto non lascia la giornata senza schede.
  // Un giro cerca o esamina, mai tutte e due: ha un numero massimo di letture.
  const scorta = await db.lead.count({ where: daEsaminare });
  const giroPari = Math.floor(Date.now() / 300_000) % 2 === 0;
  if (scorta < ESAMI_PER_GIRO || (scorta < SCORTA && giroPari)) {
    const citta = await prossimaCitta();
    if (!citta) return { ...r, motivo: 'Città già tutte visitate negli ultimi 30 giorni.' };
    try {
      const { salvati, restano } = await salva(await cerca(citta, scadenza));
      r.nuovi = salvati;
      await db.eventoLog.create({
        data: { tipo: 'RICERCA', dettaglio: `${citta}: ${salvati} nuovi, ${restano} per la prossima volta` },
      });
      if (!restano) await db.eventoLog.create({ data: { tipo: 'CITTA_FINITA', dettaglio: citta } });
    } catch (e) {
      r.motivo = `${citta}: ricerca fallita, si riprova più avanti: ${e instanceof Error ? e.message : e}`;
      await db.eventoLog.create({ data: { tipo: 'RICERCA_FALLITA', dettaglio: r.motivo } });
    }
    return r;
  }

  // ── 2. Esaminare e preparare chi e' gia' in coda ─────────────────────────────────────────────
  // Prima i settori che rispondono meglio, e a parita' chi non ha un sito
  const come = new Map((await andamentoDiOggi()).map((a) => [a.settore, a]));
  const voto = (l: { settore: string; sitoUrl: string | null }) =>
    convenienza(come.get(l.settore)) + (l.sitoUrl ? 0 : 0.05);
  const lead = (await db.lead.findMany({ where: daEsaminare, orderBy: { creatoIl: 'asc' }, take: 60 }))
    .sort((a, b) => voto(b) - voto(a))
    .slice(0, ESAMI_PER_GIRO);
  for (const l of lead) {
    if (r.bozze || Date.now() > scadenza) break;
    // Prenotazione atomica: due giri sovrapposti non preparano lo stesso lead
    const preso = await db.lead.updateMany({ where: { id: l.id, stato: 'NUOVO' }, data: { stato: 'ANALIZZATO' } });
    if (preso.count !== 1) continue;
    try {
      const { stato } = await preparaScheda(l);
      if (stato === 'BOZZA_PRONTA') {
        r.bozze++;
        if (sole) await mettiInFila(l.id);
      } else r.scartati++;
    } catch (e) {
      await db.eventoLog.create({
        data: { leadId: l.id, tipo: 'SCHEDA_FALLITA', dettaglio: e instanceof Error ? e.message : String(e) },
      });
    }
  }
  return r;
}
