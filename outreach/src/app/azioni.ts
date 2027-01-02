'use server';

import { adessoInItalia } from '@/lib/calendario';
import { primoGiorno } from '@/lib/quando';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { STATI_LEAD, type StatoLead } from '@/lib/tipi';
import { analizzaSito } from '@/worker/analisi';
import { preparaScheda } from '@/worker/prepara';
import { mettiInFila, salvaPiano, anticipa, affida, leggiAuto, orarioLeggibile, riprendi, salvaAuto } from '@/worker/auto';
import { ricorda } from '@/worker/memoria';
import { decidi } from '@/worker/risposte';
import { PREFISSO_RICHIESTA } from '@/worker/impara';
import { imparaCorrezione, spedisciBozza } from '@/worker/spedisci';
import { inviateOggi, inviaProva } from '@/worker/invio';
import { generaEmail, riscrivi } from '@/worker/email';

/** Scrive una riga nel diario. Non deve mai far fallire l'azione principale. */
async function registra(tipo: string, leadId?: string, dettaglio?: string) {
  try {
    await db.eventoLog.create({ data: { tipo, leadId, dettaglio } });
  } catch {
    /* il diario e' utile, non indispensabile */
  }
}

function testo(form: FormData, chiave: string): string {
  // Il browser manda gli a capo come \r\n: qui diventano \n come nel resto
  return String(form.get(chiave) ?? '').replace(/\r\n/g, '\n').trim();
}
function testoOpzionale(form: FormData, chiave: string): string | null {
  const v = testo(form, chiave);
  return v === '' ? null : v;
}

// ── Lead ────────────────────────────────────────────────────────────────

export async function creaLead(_precedente: unknown, form: FormData) {
  const ragioneSociale = testo(form, 'ragioneSociale');
  const settore = testo(form, 'settore');
  const citta = testo(form, 'citta');

  if (!ragioneSociale || !settore || !citta) {
    return { errore: 'Nome attività, settore e città sono obbligatori.' };
  }

  const email = testoOpzionale(form, 'email');

  // Prima di accettare il lead controllo che non sia gia' tra chi ha chiesto
  // di non essere contattato: meglio scoprirlo ora che al momento dell'invio.
  if (email) {
    const soppresso = await db.soppressione.findUnique({ where: { email: email.toLowerCase() } });
    if (soppresso) {
      return {
        errore: `Questo indirizzo è nella lista di esclusione (${soppresso.motivo}). Non va contattato.`,
      };
    }
  }

  const lead = await db.lead.create({
    data: {
      ragioneSociale,
      settore,
      citta,
      provincia: testoOpzionale(form, 'provincia'),
      telefono: testoOpzionale(form, 'telefono'),
      email: email?.toLowerCase() ?? null,
      sitoUrl: testoOpzionale(form, 'sitoUrl'),
      fonte: testo(form, 'fonte') || 'MANUALE',
      tipoSoggetto: testo(form, 'tipoSoggetto') || 'SCONOSCIUTO',
      note: testoOpzionale(form, 'note'),
    },
  });

  await ricorda([lead]);
  await registra('LEAD_CREATO', lead.id, `inserito a mano: ${ragioneSociale}`);
  revalidatePath('/');
  redirect(`/lead/${lead.id}`);
}

export async function cambiaStatoLead(form: FormData) {
  const id = testo(form, 'id');
  const nuovo = testo(form, 'stato') as StatoLead;
  if (!id || !STATI_LEAD.includes(nuovo)) return;

  await db.lead.update({ where: { id }, data: { stato: nuovo } });
  await registra('STATO_CAMBIATO', id, `-> ${nuovo}`);

  revalidatePath('/');
  revalidatePath(`/lead/${id}`);
}

export async function eliminaLead(form: FormData) {
  const id = testo(form, 'id');
  if (!id) return;
  // Cancellazione vera, non logica: e' quello che il GDPR chiama diritto
  // all'oblio, e le relazioni sono tutte in cascata.
  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) return;
  // Resta solo un'impronta illeggibile, per non riproporre la stessa azienda
  await ricorda([lead]);
  await db.lead.delete({ where: { id } });
  revalidatePath('/');
  redirect('/clienti');
}

// ── Analisi del sito, scrittura e invio ─────────────────────────────────

/**
 * Guarda il sito del lead, salva l'esito e scrive subito la bozza.
 * Sono un'azione sola perche' dal mio punto di vista sono un gesto solo:
 * "preparami questo lead".
 */
export async function preparaLead(form: FormData) {
  const id = testo(form, 'id');
  if (!id) return;

  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) return;

  if (lead.fonte === 'OSM') {
    await preparaScheda(lead);
    revalidatePath('/');
    revalidatePath('/approvazioni');
    revalidatePath(`/lead/${id}`);
    return;
  }

  const esito = await analizzaSito({
    ragioneSociale: lead.ragioneSociale,
    settore: lead.settore,
    citta: lead.citta,
    sitoUrl: lead.sitoUrl,
  });

  const datiAnalisi = {
    sitoEsiste: esito.sitoEsiste,
    urlAnalizzato: esito.urlAnalizzato,
    httpsOk: esito.httpsOk,
    mobileOk: esito.mobileOk,
    lcpMs: esito.tempoMs,
    pesoKb: esito.pesoKb,
    punteggio: esito.punteggio,
    problemi: JSON.stringify(esito.problemi),
    riassuntoAttivita: esito.riassuntoAttivita,
    riassuntoSito: esito.riassuntoSito,
    titoloSito: esito.titoloSito,
    eseguitaIl: new Date(),
  };

  await db.analisiSito.upsert({
    where: { leadId: id },
    create: { leadId: id, ...datiAnalisi },
    update: datiAnalisi,
  });

  const email = await generaEmail(
    { ragioneSociale: lead.ragioneSociale, settore: lead.settore, citta: lead.citta, email: lead.email },
    esito,
  );

  // Le bozze precedenti ancora in attesa vengono archiviate: ne vale una sola
  await db.bozzaEmail.updateMany({
    where: { leadId: id, stato: 'DA_APPROVARE' },
    data: { stato: 'SOSTITUITA' },
  });
  const quante = await db.bozzaEmail.count({ where: { leadId: id } });

  await db.bozzaEmail.create({
    data: {
      leadId: id,
      versione: quante + 1,
      oggetto: email.oggetto,
      corpo: email.corpo,
      modelloLlm: email.modello,
      stato: 'DA_APPROVARE',
    },
  });

  await db.lead.update({ where: { id }, data: { stato: 'BOZZA_PRONTA' } });
  await registra('LEAD_PREPARATO', id, `punteggio ${esito.punteggio}, ${esito.problemi.length} problemi`);

  revalidatePath('/');
  revalidatePath('/approvazioni');
  revalidatePath(`/lead/${id}`);
}

// I tasti delle schede non ridisegnano la pagina: la scheda mostra da sola
// l'esito. Ridisegnarla a ogni clic superava il tempo concesso al server.
const testoCorretto = (form: FormData) => ({ oggetto: testo(form, 'oggetto'), corpo: testo(form, 'corpo') });

/** «Invia»: questa email parte adesso. */
export async function approvaEInvia(form: FormData) {
  return spedisciBozza(testo(form, 'id'), testoCorretto(form));
}

/**
 * «Approva: ci pensa lui». Azione separata da «Invia» apposta: non spedisce
 * niente, mette la prima email in coda per il primo momento adatto.
 */
export async function affidaCliente(form: FormData): Promise<{ ok: true; inCoda: true } | { errore: string }> {
  const id = testo(form, 'id');
  const corretta = testoCorretto(form);
  const bozza = await db.bozzaEmail.findUnique({ where: { id }, include: { lead: true } });
  if (!bozza) return { errore: 'Bozza non trovata.' };
  if (!(await leggiAuto()).acceso) return { errore: 'Prima accendi «Automatico» e scegli gli orari delle call.' };

  const corpo = corretta.corpo || bozza.corpo;
  const presa = await db.bozzaEmail.updateMany({
    where: { id, stato: 'DA_APPROVARE' },
    data: { stato: 'IN_CODA', oggetto: corretta.oggetto || bozza.oggetto, corpo, decisaIl: new Date() },
  });
  if (presa.count !== 1) return { errore: 'Questa bozza non è più valida: ricarica la pagina.' };
  await affida(bozza.leadId);
  await db.lead.update({ where: { id: bozza.leadId }, data: { stato: 'APPROVATA' } });
  await imparaCorrezione(id, 'PRIMA_EMAIL', bozza.lead.settore, bozza.corpo, corpo);
  await registra('AFFIDATO', bozza.leadId);
  return { ok: true, inCoda: true };
}

/** «Invia subito» in «Automatico»: anticipa l'email programmata, che resta affidata a lui. */
export async function inviaSubito(leadId: string): Promise<{ ok: true } | { errore: string }> {
  const esito = await anticipa(String(leadId));
  revalidatePath('/automatico');
  return esito;
}

/** Accende o spegne l'automatico e salva orari e prezzi. */
export async function salvaAutomatico(_prima: unknown, form: FormData) {
  const intero = (k: string) => {
    const v = testo(form, k).replace(/[^\d]/g, '');
    return v ? Number(v) : null;
  };
  const ora = (k: string) => (/^\d\d:\d\d$/.test(testo(form, k)) ? testo(form, k) : '');
  const c = {
    acceso: testo(form, 'acceso') === 'si',
    daSolo: testo(form, 'daSolo') === 'si',
    giorni: form.getAll('giorni').map(Number).filter((g) => g >= 0 && g <= 6),
    dalle: ora('dalle'),
    alle: ora('alle'),
    minimo: intero('minimo'),
    massimo: intero('massimo'),
  };
  if (!c.dalle || !c.alle || c.dalle >= c.alle) return { errore: 'L’orario di fine deve essere dopo quello di inizio.' };
  if (c.acceso && !c.giorni.length) return { errore: 'Scegli almeno un giorno per le call.' };
  if ((c.minimo == null) !== (c.massimo == null)) return { errore: 'Per i prezzi servono sia il minimo sia quello di partenza.' };
  if (c.minimo != null && (c.minimo < 1 || c.minimo > c.massimo!)) return { errore: 'Il minimo deve essere più basso del prezzo di partenza.' };
  await salvaAuto(c);
  revalidatePath('/automatico');
  revalidatePath('/approvazioni');
  return { ok: true };
}

/** Mette in fila, in una volta, le bozze gia' in attesa. */
export async function mettiTutteInFila(): Promise<void> {
  await mettiInFila();
  for (const p of ['/approvazioni', '/automatico']) revalidatePath(p);
}

/** «Prossimi invii»: quante prime email nel primo giorno utile. Vale solo per quel giorno. */
export async function scegliInvii(_prima: unknown, form: FormData): Promise<{ ok?: boolean; errore?: string }> {
  const t = testo(form, 'quante');
  if (!/^\d{1,3}$/.test(t)) return { errore: 'Scrivi un numero.' };
  const quante = Number(t);
  const { giorno, da, posti } = primoGiorno();
  if (testo(form, 'giorno') !== giorno) return { errore: 'Il giorno è cambiato: ricarica la pagina.' };
  const gia = giorno === adessoInItalia().giorno ? await inviateOggi() : 0;
  if (quante < gia) return { errore: `Oggi ne sono già partite ${gia}.` };
  if (quante > gia + posti) return { errore: `In quel giorno ce ne stanno al massimo ${gia + posti}, una ogni cinque minuti.` };
  await salvaPiano({ giorno, quante, da, gia });
  revalidatePath('/automatico');
  return { ok: true };
}

/** «Continuo io»: il sistema smette di scrivere a questo cliente. */
export async function riprendiCliente(form: FormData) {
  const leadId = testo(form, 'leadId');
  await riprendi(leadId);
  await db.bozzaEmail.updateMany({ where: { leadId, stato: 'IN_CODA' }, data: { stato: 'DA_APPROVARE' } });
  await db.bozzaEmail.updateMany({
    where: { leadId, stato: 'RISPOSTA_PRONTA', modelloLlm: { startsWith: 'auto:' } },
    data: { modelloLlm: 'workers-ai' },
  });
  await registra('RIPRESO_A_MANO', leadId);
  for (const p of ['/approvazioni', '/risposte', '/automatico']) revalidatePath(p);
}

/** Una conversazione finta: tu fai il cliente. Non salva e non manda niente. */
export async function provaConversazione(settore: string, turni: Array<{ da: 'noi' | 'cliente'; testo: string }>) {
  const ultimo = turni.at(-1);
  if (!ultimo || ultimo.da !== 'cliente') return { errore: 'Scrivi un messaggio da cliente.' };
  const d = await decidi({ nome: 'Attività di prova', settore, citta: 'Bologna' }, turni.slice(0, -1).slice(-8), ultimo.testo);
  return {
    risposta: d.corpo,
    esito: d.passo
      ? `Mi fermerei e passerei a te: ${d.passo}.`
      : d.azione === 'CALL'
        ? `Risponderei da solo e segnerei la call: ${orarioLeggibile(d.orario!)}.`
        : d.azione === 'WHATSAPP'
          ? `Risponderei da solo e ti passerei il numero ${d.telefono}.`
          : 'Risponderei da solo.',
  };
}

// ── Approvazione email ──────────────────────────────────────────────────

export async function approvaBozza(form: FormData) {
  const id = testo(form, 'id');
  if (!id) return;

  const bozza = await db.bozzaEmail.findUnique({ where: { id }, include: { lead: true } });
  if (!bozza) return;

  // Il testo puo' essere stato corretto a mano prima di approvare
  const oggetto = testo(form, 'oggetto') || bozza.oggetto;
  const corpo = testo(form, 'corpo') || bozza.corpo;

  await db.bozzaEmail.update({
    where: { id },
    data: { oggetto, corpo, stato: 'APPROVATA', decisaIl: new Date() },
  });
  await db.lead.update({ where: { id: bozza.leadId }, data: { stato: 'APPROVATA' } });
  await registra('BOZZA_APPROVATA', bozza.leadId);

  revalidatePath('/approvazioni');
  revalidatePath('/');
  revalidatePath(`/lead/${bozza.leadId}`);
}

/** «Mandala a me»: la prova vera, solo verso l'indirizzo scritto nel riquadro. */
export async function provaVera(_prima: unknown, form: FormData): Promise<{ ok: true } | { errore: string }> {
  return inviaProva(testo(form, 'email'), testo(form, 'id'));
}

/** Una bozza toccata dal titolare non viene piu' riscritta da sola. */
const segnata = (modello: string | null) => (modello === 'scheda' || modello === 'base' ? 'corretta' : modello);

/** Correzione a mano: si salva e insegna subito, senza aspettare l'invio. */
export async function salvaCorrezione(form: FormData): Promise<{ ok: true } | { errore: string }> {
  const id = testo(form, 'id');
  const { oggetto, corpo } = testoCorretto(form);
  if (corpo.length < 20) return { errore: 'Il testo è vuoto: non l’ho salvato.' };
  const bozza = await db.bozzaEmail.findUnique({ where: { id }, include: { lead: { select: { settore: true } } } });
  if (!bozza) return { errore: 'Bozza non trovata: ricarica la pagina.' };
  const { count } = await db.bozzaEmail.updateMany({
    where: { id, stato: 'DA_APPROVARE' },
    data: { oggetto: oggetto || bozza.oggetto, corpo, modelloLlm: segnata(bozza.modelloLlm) },
  });
  if (!count) return { errore: 'Questa bozza non è più valida: ricarica la pagina.' };
  await imparaCorrezione(id, 'PRIMA_EMAIL', bozza.lead.settore, bozza.corpo, corpo);
  return { ok: true };
}

/** «Riscrivi»: corregge questa email sul posto, partendo dal testo che si vede. */
export async function riscriviBozza(
  form: FormData,
): Promise<{ ok: true; oggetto: string; corpo: string; con: string } | { errore: string }> {
  const id = testo(form, 'id');
  const richiesta = testo(form, 'motivo');
  const bozza = await db.bozzaEmail.findUnique({ where: { id }, include: { lead: { include: { analisi: true } } } });
  if (!bozza || bozza.stato !== 'DA_APPROVARE') return { errore: 'Questa bozza non è più valida: ricarica la pagina.' };

  const a = bozza.lead.analisi;
  const attuale = { oggetto: testo(form, 'oggetto') || bozza.oggetto, corpo: testo(form, 'corpo') || bozza.corpo };
  const nuova = await riscrivi(
    attuale,
    bozza.lead,
    [a?.riassuntoAttivita, a?.riassuntoSito, a?.problemi].filter(Boolean).join('\n').replace(/https?:\S+/g, ''),
    richiesta,
  );
  if ('errore' in nuova) return nuova;

  const { oggetto, corpo } = nuova;
  await db.bozzaEmail.updateMany({ where: { id, stato: 'DA_APPROVARE' }, data: { oggetto, corpo, modelloLlm: segnata(bozza.modelloLlm) } });
  if (richiesta)
    await db.correzione.create({
      data: { tipo: 'PRIMA_EMAIL', settore: bozza.lead.settore, prima: attuale.corpo, dopo: `${PREFISSO_RICHIESTA}${richiesta.replace(/\s*\n\s*/g, ' ')}\n\n${corpo}` },
    });
  await registra('BOZZA_RISCRITTA', bozza.leadId, richiesta);
  return { ok: true, ...nuova };
}

// ── Call ────────────────────────────────────────────────────────────────

export async function fissaCall(form: FormData) {
  const leadId = testo(form, 'leadId');
  const quando = testo(form, 'inizio');
  if (!leadId || !quando) return;

  const inizio = new Date(quando);
  if (Number.isNaN(inizio.getTime())) return;

  await db.call.create({
    data: {
      leadId,
      inizio,
      durataMin: Number(testo(form, 'durataMin')) || 30,
      meetUrl: testoOpzionale(form, 'meetUrl'),
      stato: 'DA_CONFERMARE',
    },
  });
  await db.lead.update({ where: { id: leadId }, data: { stato: 'CALL_FISSATA' } });
  await registra('CALL_FISSATA', leadId, inizio.toISOString());

  revalidatePath('/risposte');
  revalidatePath('/');
  revalidatePath(`/lead/${leadId}`);
}

/** «Non mi interessa»: esce dall'elenco e non viene mai piu' riproposta. */
export async function scartaAzienda(form: FormData): Promise<{ ok: true } | { errore: string }> {
  const lead = await db.lead.findUnique({ where: { id: testo(form, 'leadId') } });
  if (!lead) return { errore: 'Azienda non trovata: ricarica la pagina.' };
  await ricorda([lead]);
  await db.bozzaEmail.updateMany({
    where: { leadId: lead.id, stato: { in: ['DA_APPROVARE', 'RISPOSTA_PRONTA', 'IN_CODA'] } },
    data: { stato: 'RIFIUTATA', decisaIl: new Date() },
  });
  await db.lead.update({ where: { id: lead.id }, data: { stato: 'SCARTATO' } });
  await registra('SCARTATO_A_MANO', lead.id);
  return { ok: true };
}

/** «Come mi piace che scriva»: vale dalla prossima email. */
export async function salvaStile(form: FormData) {
  const valore = testo(form, 'stile').slice(0, 2000);
  await db.impostazione.upsert({ where: { chiave: 'stile_mio' }, create: { chiave: 'stile_mio', valore }, update: { valore } });
  revalidatePath('/imparato');
}

/** Una correzione data per sbaglio: non deve piu' contare. */
export async function dimenticaCorrezione(form: FormData) {
  await db.correzione.deleteMany({ where: { id: testo(form, 'id') } });
  revalidatePath('/imparato');
}

/** Spegne o riaccende una regola che il sistema si e' dato da solo. */
export async function cambiaRegola(form: FormData) {
  const attiva = testo(form, 'attiva') === 'si';
  await db.regola.updateMany({ where: { id: testo(form, 'id') }, data: { attiva, annullata: !attiva } });
  revalidatePath('/imparato');
}

// ── Esclusioni ──────────────────────────────────────────────────────────

export async function escludiContatto(form: FormData) {
  const email = testo(form, 'email').toLowerCase();
  const motivo = testo(form, 'motivo') || 'RICHIESTA_CANCELLAZIONE';
  if (!email) return;

  await db.soppressione.upsert({
    where: { email },
    create: { email, motivo, note: testoOpzionale(form, 'note') },
    update: { motivo, note: testoOpzionale(form, 'note') },
  });

  // Qualunque lead con quell'indirizzo smette di essere contattabile
  await db.lead.updateMany({ where: { email }, data: { stato: 'NON_CONTATTABILE' } });
  await db.bozzaEmail.updateMany({
    where: { lead: { email }, stato: { in: ['DA_APPROVARE', 'RISPOSTA_PRONTA', 'IN_CODA'] } },
    data: { stato: 'RIFIUTATA', decisaIl: new Date() },
  });
  await registra('CONTATTO_ESCLUSO', undefined, `${email} (${motivo})`);

  revalidatePath('/');
  revalidatePath('/lead/[id]', 'page');
  revalidatePath('/risposte');
}
