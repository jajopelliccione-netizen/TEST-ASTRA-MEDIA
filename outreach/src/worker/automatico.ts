/**
 * Il ciclo automatico: cerca, scrive e manda senza che nessuno clicchi niente.
 *
 * E' l'unico punto in cui un'email puo' partire senza che una persona l'abbia
 * letta, quindi ha un interruttore suo, separato da INVIO_ATTIVO:
 *
 *   AUTOMATICO_ATTIVO  il giro parte da solo, senza approvazione
 *   INVIO_ATTIVO       le email escono davvero (spento = simulazione)
 *
 * Tocca SOLO i lead trovati da lui (fonte OSM): quelli inseriti a mano restano
 * nella coda di approvazione. Disiscrizioni, tetto giornaliero e requisiti di
 * legge li controlla inviaEmail, come per il tasto della dashboard.
 *
 * Ogni giro fa poco e si ferma: su Netlify una funzione viene interrotta dopo
 * pochi secondi. Il ritmo lo da' il lavoro pianificato.
 */

import { db } from '@/lib/db';
import { generaEmailDaOsm } from './email';
import { inviaEmail } from './invio';
import { cerca, salva, SETTORI_OSM } from './ricerca';

/** Ogni quanto ripassare sulla stessa zona: la mappa cambia lentamente. */
const GIORNI_FRA_RICERCHE = 30;

type Zona = { settore: string; citta: string };

/** RICERCA_ZONE="parrucchieri:Corato,ristoranti:Bari" */
export function zoneDaCercare(): Zona[] {
  return (process.env.RICERCA_ZONE ?? '')
    .split(',')
    .map((pezzo) => pezzo.split(':').map((s) => s.trim()))
    .filter(([settore, citta]) => Boolean(citta) && Object.hasOwn(SETTORI_OSM, settore))
    .map(([settore, citta]) => ({ settore, citta }));
}

const nomeZona = (z: Zona) => `${z.settore}:${z.citta}`;

/** La prima zona non cercata di recente, o null. */
async function prossimaZona(): Promise<Zona | null> {
  const limite = new Date(Date.now() - GIORNI_FRA_RICERCHE * 86_400_000);
  for (const zona of zoneDaCercare()) {
    const fatta = await db.eventoLog.findFirst({
      where: { tipo: 'RICERCA', dettaglio: { startsWith: `${nomeZona(zona)} ` }, creatoIl: { gte: limite } },
    });
    if (!fatta) return zona;
  }
  return null;
}

export type Resoconto = {
  eseguito: boolean;
  motivo?: string;
  nuovi: number;
  inviate: number;
  simulate: number;
  bloccate: string[];
};

export async function cicloAutomatico({ maxInvii = 1, budgetMs = 22_000 } = {}): Promise<Resoconto> {
  const resoconto: Resoconto = { eseguito: false, nuovi: 0, inviate: 0, simulate: 0, bloccate: [] };
  if (String(process.env.AUTOMATICO_ATTIVO).toLowerCase() !== 'true') {
    resoconto.motivo = 'AUTOMATICO_ATTIVO non è "true".';
    return resoconto;
  }
  resoconto.eseguito = true;
  const scadenza = Date.now() + budgetMs;

  // ── 1. Cercare, solo a coda vuota e una zona per giro ────────────────────
  const inCoda = { fonte: 'OSM', email: { not: null }, stato: { in: ['NUOVO', 'BOZZA_PRONTA'] } };
  if ((await db.lead.count({ where: inCoda })) === 0) {
    const zona = await prossimaZona();
    if (!zona) resoconto.motivo = 'Coda vuota e nessuna zona nuova: aggiungi città a RICERCA_ZONE.';
    else {
      try {
        const trovati = await cerca(zona.settore, zona.citta, scadenza);
        const conti = await salva(trovati.lead);
        resoconto.nuovi = conti.salvati;
        await db.eventoLog.create({
          data: {
            tipo: 'RICERCA',
            dettaglio: `${nomeZona(zona)} — ${trovati.conEmail} con email, ${conti.salvati} nuovi, ${conti.giaPresenti} già noti, ${conti.esclusi} esclusi`,
          },
        });
      } catch (e) {
        resoconto.motivo = `Ricerca ${nomeZona(zona)} fallita, si riprova al prossimo giro: ${e instanceof Error ? e.message : e}`;
        await db.eventoLog.create({ data: { tipo: 'RICERCA_FALLITA', dettaglio: resoconto.motivo } });
      }
    }
  }

  // ── 2. Scrivere e mandare ────────────────────────────────────────────────
  const lead = await db.lead.findMany({ where: inCoda, orderBy: { creatoIl: 'asc' }, take: maxInvii + 5 });

  for (const l of lead) {
    if (resoconto.inviate + resoconto.simulate >= maxInvii || Date.now() > scadenza) break;

    // Prenotazione atomica: se due giri si sovrappongono, solo uno prende il
    // lead. Se il programma cade a meta' il lead resta APPROVATA e non viene
    // ripreso: meglio un'email mancata che due alla stessa persona.
    const preso = await db.lead.updateMany({ where: { id: l.id, ...inCoda }, data: { stato: 'APPROVATA' } });
    if (preso.count !== 1) continue;

    const email = await generaEmailDaOsm(l);
    await db.bozzaEmail.updateMany({ where: { leadId: l.id, stato: 'DA_APPROVARE' }, data: { stato: 'SOSTITUITA' } });
    const bozza = await db.bozzaEmail.create({
      data: {
        leadId: l.id,
        versione: (await db.bozzaEmail.count({ where: { leadId: l.id } })) + 1,
        oggetto: email.oggetto,
        corpo: email.corpo,
        modelloLlm: email.modello,
        stato: 'APPROVATA',
        decisaIl: new Date(),
      },
    });

    const esito = await inviaEmail({
      leadId: l.id,
      bozzaId: bozza.id,
      destinatario: l.email!,
      oggetto: email.oggetto,
      corpo: email.corpo,
    });

    if (esito.ok) {
      if (esito.simulato) resoconto.simulate++;
      else resoconto.inviate++;
      continue;
    }

    // Non partita. Chi si e' disiscritto esce dalla coda; gli altri ci tornano.
    resoconto.bloccate.push(esito.motivo);
    await db.bozzaEmail.delete({ where: { id: bozza.id } });
    const escluso = await db.soppressione.findUnique({ where: { email: l.email!.toLowerCase() } });
    await db.lead.update({ where: { id: l.id }, data: { stato: escluso ? 'NON_CONTATTABILE' : 'NUOVO' } });
    // Tetto raggiunto o configurazione mancante valgono per tutti: inutile insistere
    if (!escluso) break;
  }

  if (resoconto.nuovi || resoconto.inviate || resoconto.simulate || resoconto.bloccate.length)
    await db.eventoLog.create({
      data: {
        tipo: 'CICLO_AUTOMATICO',
        dettaglio: `${resoconto.nuovi} nuovi, ${resoconto.inviate} inviate, ${resoconto.simulate} simulate. ${resoconto.bloccate.join(' ')}`.slice(0, 1000),
      },
    });

  return resoconto;
}
