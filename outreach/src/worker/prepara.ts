/**
 * Da un lead trovato sulla mappa alla sua scheda: cosa fa, cosa ha online, cosa
 * gli manca, e la bozza dell'email. Non manda niente.
 */

import { db } from '@/lib/db';
import { analizzaSito, trovaSito, type EsitoAnalisi } from './analisi';
import { componiEmail, personalizza } from './email';
import { dominioRicevePosta } from './indirizzo';
import { ricorda } from './memoria';
import { EMAIL_VALIDA, SETTORI_OSM } from './ricerca';

/** I problemi che si vedono davvero: gli altri (velocita', moduli) sono indizi. */
export const PROBLEMA_CERTO = /^(Senza HTTPS|Non adatto al telefono|Il piè di pagina)/;

/** Indirizzi che si trovano nelle pagine ma non sono dell'attivita'. */
const EMAIL_FINTE = /\.(png|jpe?g|gif|svg|webp|css|js)$|@(example|sentry|wixpress|domain|email|sito|tuosito)\.|(^|[.@])(pec|legalmail|sentry)\b|^(privacy|dpo|noreply|no-reply)@/i;

export function emailDallaPagina(html: string, hostSito: string): string | null {
  const testo = html.replace(/&#64;|&commat;|%40/gi, '@');
  const trovate = [
    ...[...testo.matchAll(/mailto:\s*([^"'?&\s>]+)/gi)].map((m) => m[1]),
    ...[...testo.matchAll(/[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi)].map((m) => m[0]),
  ]
    .map((e) => e.toLowerCase())
    .filter((e) => EMAIL_VALIDA.test(e) && !EMAIL_FINTE.test(e));
  // Solo indirizzi del loro dominio o caselle comuni: un altro dominio e'
  // quasi sempre quello di chi ha fatto il sito
  const dominio = hostSito.replace(/^www\./, '');
  return (
    trovate.find((e) => e.endsWith(`@${dominio}`)) ??
    trovate.find((e) => /@(gmail|libero|hotmail|yahoo|outlook|virgilio|tiscali|alice|live|icloud)\./.test(e)) ??
    null
  );
}

export function socialDallaPagina(html: string, nome: 'instagram' | 'facebook'): string | null {
  const re = new RegExp(`https?://(?:www\\.|it-it\\.)?${nome}\\.com/[A-Za-z0-9_.\\-]+(?:/[0-9]+)?`, 'gi');
  const escluse = /\.com\/(p|reel|explore|sharer|share|plugins|tr|dialog|wix|2008|profile\.php)(\W|\.php|$)/i;
  return [...html.matchAll(re)].map((m) => m[0]).find((u) => !escluse.test(u)) ?? null;
}

async function contattiDalSito(esito: EsitoAnalisi) {
  const html = esito.html ?? '';
  const url = esito.urlAnalizzato!;
  const host = new URL(url).hostname;
  let email = emailDallaPagina(html, host);
  if (!email) {
    const href = html.match(/<a[^>]+href=["']([^"'#]*conta(?:tt|ct)[^"'#]*)["']/i)?.[1];
    let pagina: URL | null = null;
    try {
      pagina = href ? new URL(href, url) : null;
    } catch {
      /* link scritto male */
    }
    if (pagina && pagina.hostname === host && pagina.href !== url) {
      const r = await trovaSito(pagina.href).catch(() => null);
      if (r) email = emailDallaPagina(await r.risposta.text(), host);
    }
  }
  return {
    email,
    instagram: socialDallaPagina(html, 'instagram'),
    facebook: socialDallaPagina(html, 'facebook'),
  };
}

const cercaSuGoogle = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

export type EsitoPreparazione = 'BOZZA_PRONTA' | 'SCARTATO' | 'NON_CONTATTABILE';

export async function preparaScheda(lead: {
  id: string;
  ragioneSociale: string;
  settore: string;
  citta: string;
  email: string | null;
  sitoUrl: string | null;
  note: string | null;
}): Promise<{ stato: EsitoPreparazione; motivo: string }> {
  const chiudi = async (stato: EsitoPreparazione, motivo: string) => {
    await db.lead.update({ where: { id: lead.id }, data: { stato } });
    await db.eventoLog.create({ data: { leadId: lead.id, tipo: 'SCHEDA', dettaglio: `${stato}: ${motivo}` } });
    return { stato, motivo };
  };

  const dallaMappa = (voce: string) => lead.note?.match(new RegExp(`^${voce}: (.+)$`, 'm'))?.[1] ?? null;
  const esito = lead.sitoUrl ? await analizzaSito(lead) : null;

  // Non risponde a noi, ma potrebbe rispondere a chiunque altro: non si puo'
  // scrivere "il suo sito non funziona" senza averlo visto con gli occhi.
  if (esito && !esito.sitoEsiste)
    return chiudi('SCARTATO', `Il sito ${lead.sitoUrl} non ci risponde: da controllare a mano.`);

  const dalSito = esito ? await contattiDalSito(esito) : null;
  // Quello scritto sul sito e' piu' fresco di quello della mappa, che spesso non esiste piu'
  const email = dalSito?.email ?? lead.email;
  const instagram = dallaMappa('Instagram') ?? dalSito?.instagram ?? null;
  const facebook = dallaMappa('Facebook') ?? dalSito?.facebook ?? null;
  const difetti = esito?.problemi.filter((p) => PROBLEMA_CERTO.test(p)) ?? [];

  // ── Cosa fa ──
  const extra = ['Indirizzo', 'Orari', 'Tavoli all’aperto', 'Asporto', 'Consegna a domicilio']
    .map((v) => [v, dallaMappa(v)])
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}.`);
  const presentazione = esito?.html ? descrizioneDaPagina(esito.html) : null;
  const riassuntoAttivita = [
    `${lead.ragioneSociale} è ${SETTORI_OSM[lead.settore]?.singolare ?? 'un’attività'} a ${lead.citta}.`,
    presentazione ? `Sul sito si presenta così: «${presentazione}».` : '',
    ...extra,
  ]
    .filter(Boolean)
    .join(' ');

  // ── Cosa ha e cosa non ha, una voce per riga ──
  const chi = `${lead.ragioneSociale} ${lead.citta}`;
  const riassuntoSito = [
    esito
      ? difetti.length
        ? `Sito: c’è, ma ha dei problemi. ${esito.urlAnalizzato}`
        : `Sito: c’è e supera i nostri controlli. ${esito.urlAnalizzato}`
      : `Sito: non risulta. Controlla prima di scrivere: ${cercaSuGoogle(chi)}`,
    instagram
      ? `Instagram: c’è, guarda se è curato e quanti follower ha. ${instagram}`
      : `Instagram: non trovato. Cercalo: ${cercaSuGoogle(`${chi} instagram`)}`,
    facebook ? `Facebook: c’è. ${facebook}` : 'Facebook: non trovato.',
    email ? `Email: ${email}` : 'Email: non trovata.',
  ].join('\n');

  const dati = {
    sitoEsiste: Boolean(esito),
    urlAnalizzato: esito?.urlAnalizzato ?? null,
    httpsOk: esito?.httpsOk ?? null,
    mobileOk: esito?.mobileOk ?? null,
    lcpMs: esito?.tempoMs ?? null,
    pesoKb: esito?.pesoKb ?? null,
    punteggio: esito?.punteggio ?? null,
    problemi: JSON.stringify(difetti),
    riassuntoAttivita,
    riassuntoSito,
    titoloSito: esito?.titoloSito ?? null,
    eseguitaIl: new Date(),
  };
  await db.analisiSito.upsert({
    where: { leadId: lead.id },
    create: { leadId: lead.id, ...dati },
    update: dati,
  });

  if (esito && !difetti.length) return chiudi('SCARTATO', 'Ha già un sito senza problemi evidenti.');
  if (!email) return chiudi('NON_CONTATTABILE', 'Nessuna email trovata.');
  if (!(await dominioRicevePosta(email))) return chiudi('NON_CONTATTABILE', `${email}: il dominio non riceve posta.`);

  if (email !== lead.email) {
    const [escluso, doppio] = await Promise.all([
      db.soppressione.findUnique({ where: { email } }),
      db.lead.findFirst({ where: { email, NOT: { id: lead.id } }, select: { id: true } }),
    ]);
    if (escluso) return chiudi('NON_CONTATTABILE', 'È nella lista di esclusione.');
    if (doppio) return chiudi('SCARTATO', 'Stessa email di un altro contatto.');
    await db.lead.update({ where: { id: lead.id }, data: { email } });
    await ricorda([{ ...lead, email }]);
  }

  const base = componiEmail(lead, {
    urlSito: esito?.urlAnalizzato ?? null,
    difetti,
    social: instagram ? 'Instagram' : facebook ? 'Facebook' : null,
  });
  const bozza = await personalizza(
    base,
    lead,
    [riassuntoAttivita, riassuntoSito.replace(/https?:\S+/g, ''), ...difetti].join('\n'),
  );
  await db.bozzaEmail.updateMany({
    where: { leadId: lead.id, stato: 'DA_APPROVARE' },
    data: { stato: 'SOSTITUITA' },
  });
  await db.bozzaEmail.create({
    data: {
      leadId: lead.id,
      versione: (await db.bozzaEmail.count({ where: { leadId: lead.id } })) + 1,
      oggetto: bozza.oggetto,
      corpo: bozza.corpo,
      modelloLlm: bozza.modello,
      stato: 'DA_APPROVARE',
    },
  });
  return chiudi('BOZZA_PRONTA', 'In «Da inviare».');
}

function descrizioneDaPagina(html: string): string | null {
  const tag = html.match(/<meta[^>]+name=["']description["'][^>]*>/i)?.[0];
  const testo = tag?.match(/content="([^"]*)"|content='([^']*)'/i);
  const pulito = (testo?.[1] ?? testo?.[2] ?? '')
    .replace(/&#0?39;|&rsquo;|&#8217;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (pulito.length < 20) return null;
  return pulito.length > 180 ? `${pulito.slice(0, 180).replace(/\s\S*$/, '')}…` : pulito;
}
