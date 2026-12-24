/**
 * Passo 1: trova le attivita' da contattare, senza inserirle a mano.
 *
 * La fonte e' OpenStreetMap, interrogato con Overpass. La scelta non e' di
 * ripiego: i dati sono liberi (licenza ODbL), l'interrogazione e' gratuita e
 * nessuno vieta di usarla, mentre raschiare Google Maps o Pagine Gialle
 * violerebbe i loro termini e prima o poi si paga.
 *
 * Si tengono solo le attivita' con un'email o un sito (da cui leggere
 * l'email): a Bari, su sei settori, sono circa 100 su 480.
 *
 * ATTENZIONE: "su OpenStreetMap non e' indicato un sito" NON vuol dire "non ha
 * un sito". E' un indizio, e l'email deve dire solo quello che sappiamo.
 *
 * Non inventa mai un indirizzo. Tirare a indovinare "info@nomeattivita.it"
 * manda email a caselle che non esistono, fa salire i bounce e brucia il
 * dominio: e' il modo piu' veloce per finire nello spam per mesi.
 */

import { db } from '@/lib/db';
import { maiViste, ricorda } from './memoria';

// ── Interrogazione di Overpass ─────────────────────────────────────────────

/**
 * Piu' di un mirror perche' Overpass e' spesso sovraccarico: durante lo
 * sviluppo il server principale ha risposto "server overloaded" per minuti di
 * fila mentre un mirror rispondeva al primo colpo. Con un solo indirizzo il
 * worker sembrerebbe rotto quando invece va solo aspettato.
 */
const MIRROR = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

/** Nome generico: ai servizi esterni non diciamo chi siamo. */
const AGENTE = 'ricerca-attivita/1.0';

/**
 * Un solo passaggio sui mirror, entro la scadenza: la funzione che ci ospita
 * viene interrotta dopo pochi secondi. Se sono tutti sovraccarichi si riprova
 * al giro dopo.
 */
async function interrogaOverpass(query: string, scadenza: number): Promise<ElementoOsm[]> {
  let ultimoErrore = 'tempo esaurito prima di iniziare';

  for (const mirror of MIRROR) {
    const resta = scadenza - Date.now();
    if (resta < 2_000) break;
    try {
      const risposta = await fetch(mirror, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain', 'User-Agent': AGENTE },
        body: query,
        signal: AbortSignal.timeout(Math.min(resta, 12_000)),
      });
      if (!risposta.ok) {
        ultimoErrore = `${mirror} ha risposto ${risposta.status}`;
        continue;
      }
      const dati = (await risposta.json()) as { elements?: ElementoOsm[]; remark?: string };
      // Overpass segnala i propri timeout con 200 e un "remark"
      if (!Array.isArray(dati.elements) || dati.remark) {
        ultimoErrore = `${mirror}: ${dati.remark ?? 'risposta senza elementi'}`;
        continue;
      }
      return dati.elements;
    } catch (e) {
      ultimoErrore = `${mirror}: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  throw new Error(`Overpass non raggiungibile (${ultimoErrore})`);
}

type ElementoOsm = {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Record<string, string>;
};

// ── Settori ────────────────────────────────────────────────────────────────

/** Per ogni settore, come lo chiamiamo e i tag con cui la mappa lo descrive. */
export const SETTORI_OSM: Record<string, { singolare: string; tag: string[] }> = {
  // Le pizzerie prima dei ristoranti: molte hanno tutti e due i tag
  pizzerie: { singolare: 'una pizzeria', tag: ['cuisine=pizza'] },
  ristoranti: { singolare: 'un ristorante', tag: ['amenity=restaurant'] },
  parrucchieri: { singolare: 'un salone di parrucchiere', tag: ['shop=hairdresser'] },
  estetica: { singolare: 'un centro estetico', tag: ['shop=beauty'] },
  bar: { singolare: 'un bar', tag: ['amenity=cafe', 'amenity=bar'] },
  dentisti: { singolare: 'uno studio dentistico', tag: ['amenity=dentist', 'healthcare=dentist'] },
  officine: { singolare: "un'officina", tag: ['shop=car_repair', 'shop=tyres'] },
  palestre: { singolare: 'una palestra', tag: ['leisure=fitness_centre'] },
  hotel: { singolare: 'una struttura ricettiva', tag: ['tourism=hotel', 'tourism=guest_house'] },
  avvocati: { singolare: 'uno studio legale', tag: ['office=lawyer'] },
  immobiliari: { singolare: "un'agenzia immobiliare", tag: ['office=estate_agent'] },
  fiorai: { singolare: 'un fioraio', tag: ['shop=florist'] },
};

function settoreDi(tags: Record<string, string>): string | null {
  for (const [settore, { tag }] of Object.entries(SETTORI_OSM))
    for (const t of tag) {
      const [chiave, valore] = t.split('=');
      if (tags[chiave]?.split(';').includes(valore)) return settore;
    }
  return null;
}

// ── Dove cercare ───────────────────────────────────────────────────────────

/**
 * Da "Corato" al riquadro di coordinate che lo contiene.
 *
 * Si usa un riquadro e non l'area amministrativa di Overpass perche' la
 * ricerca per area fallisce in silenzio quando il livello amministrativo non
 * corrisponde: "Bari" a livello 6 e' la citta' metropolitana e restituisce
 * zero risultati senza dire perche'. Il riquadro non ha questo problema.
 */
export async function riquadroDi(
  citta: string,
): Promise<{ sud: number; ovest: number; nord: number; est: number; nomeCompleto: string }> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', `${citta}, Italia`);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '1');
  url.searchParams.set('featureType', 'settlement');

  const risposta = await fetch(url, {
    headers: { 'User-Agent': AGENTE },
    signal: AbortSignal.timeout(8_000),
  });
  if (!risposta.ok) throw new Error(`Nominatim ha risposto ${risposta.status} cercando «${citta}»`);

  const esiti = (await risposta.json()) as Array<{
    boundingbox: [string, string, string, string];
    display_name: string;
  }>;
  if (!esiti.length) throw new Error(`Non trovo nessun comune italiano di nome «${citta}»`);

  const [sud, nord, ovest, est] = esiti[0].boundingbox.map(Number);
  return { sud, ovest, nord, est, nomeCompleto: esiti[0].display_name };
}

// ── Lettura dei tag ────────────────────────────────────────────────────────

/** I tag con cui OSM registra un sito web, in ordine di affidabilita'. */
const TAG_SITO = ['website', 'contact:website', 'url', 'website:official'];
const TAG_EMAIL = ['email', 'contact:email'];
const TAG_TELEFONO = ['phone', 'contact:phone', 'contact:mobile', 'mobile'];

/** Indirizzi che la mappa mette nel campo "sito" ma che un sito proprio non sono. */
const NON_E_UN_SITO =
  /(^|\.)(facebook\.com|fb\.com|instagram\.com|linktr\.ee|paginegialle\.it|tripadvisor\.\w+|thefork\.\w+|justeat\.it|booking\.com|google\.\w+|goo\.gl|pointservice\.net|business\.site)$/i;

function nomeHost(url: string): string {
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export const EMAIL_VALIDA = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

function primoTag(tags: Record<string, string>, chiavi: string[]): string | null {
  for (const k of chiavi) {
    const v = tags[k]?.trim();
    if (v) return v;
  }
  return null;
}

/**
 * Societa' o ditta individuale? Serve al GDPR: per la ditta individuale i
 * contatti sono dati personali a tutti gli effetti.
 *
 * Si guarda la ragione sociale, che e' l'unico indizio che abbiamo. Se non
 * dice niente di chiaro resta SCONOSCIUTO, che e' la risposta onesta: meglio
 * un campo "da verificare" di una classificazione inventata.
 */
function indovinaTipoSoggetto(nome: string): 'SOCIETA' | 'DITTA_INDIVIDUALE' | 'SCONOSCIUTO' {
  const n = nome.toLowerCase();
  if (/\b(s\.?r\.?l\.?|s\.?p\.?a\.?|s\.?n\.?c\.?|s\.?a\.?s\.?|soc\.|societ[aà]|cooperativa|coop\.)\b/.test(n))
    return 'SOCIETA';
  // "Parrucchieria da Anna", "Studio dentistico Dott. Rossi": persona fisica.
  if (/\b(di|da)\s+[A-ZÀ-Ý]/.test(nome) || /\b(dott|dr|avv|geom|ing)\b\.?/i.test(n))
    return 'DITTA_INDIVIDUALE';
  return 'SCONOSCIUTO';
}

export type LeadTrovato = {
  ragioneSociale: string;
  settore: string;
  citta: string;
  provincia: string | null;
  telefono: string | null;
  email: string | null;
  sitoUrl: string | null;
  fonteUrl: string;
  tipoSoggetto: 'SOCIETA' | 'DITTA_INDIVIDUALE' | 'SCONOSCIUTO';
  /** Quello che la mappa sa in piu', una cosa per riga ("Facebook: https://…") */
  note: string | null;
};

const GIORNI: Record<string, string> = {
  Mo: 'lun', Tu: 'mar', We: 'mer', Th: 'gio', Fr: 'ven', Sa: 'sab', Su: 'dom', PH: 'festivi', off: 'chiuso',
};
const orariInItaliano = (o?: string) => o?.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|off)\b/g, (g) => GIORNI[g]);

function cosaSaLaMappa(tags: Record<string, string>, indirizzo: string | null): string | null {
  const social = (nome: 'facebook' | 'instagram') => {
    const v = tags[`contact:${nome}`] || tags[nome] || '';
    if (nomeHost(v).includes(`${nome}.com`)) return v.startsWith('http') ? v : `https://${v}`;
    if (/^@?[\w.]{3,}$/.test(v)) return `https://www.${nome}.com/${v.replace('@', '')}`;
    return indirizzo && nomeHost(indirizzo).endsWith(`${nome}.com`) ? indirizzo : null;
  };
  const via = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const righe = [
    ['Instagram', social('instagram')],
    ['Facebook', social('facebook')],
    ['Indirizzo', via],
    ['Orari', orariInItaliano(tags.opening_hours)],
    ['Tavoli all’aperto', tags.outdoor_seating === 'yes' ? 'sì' : null],
    ['Asporto', tags.takeaway === 'yes' ? 'sì' : null],
    ['Consegna a domicilio', tags.delivery === 'yes' ? 'sì' : null],
  ];
  return righe.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n') || null;
}

/** Il lead, oppure null se non c'e' modo di arrivare a un'email. */
export function daElemento(el: ElementoOsm, cittaCercata: string): LeadTrovato | null {
  const tags = el.tags ?? {};
  const nome = tags.name?.trim();
  const settore = settoreDi(tags);
  const grezza = primoTag(tags, TAG_EMAIL)?.toLowerCase();
  const email = grezza && EMAIL_VALIDA.test(grezza) ? grezza : null;
  const indirizzo = primoTag(tags, TAG_SITO);
  const host = indirizzo ? nomeHost(indirizzo) : '';
  const sitoUrl = host && !NON_E_UN_SITO.test(host) ? indirizzo : null;

  if (!nome || !settore || (!email && !sitoUrl)) return null;

  return {
    ragioneSociale: nome,
    settore,
    citta: tags['addr:city']?.trim() || cittaCercata,
    provincia: tags['addr:province']?.trim() || null,
    telefono: primoTag(tags, TAG_TELEFONO),
    email,
    sitoUrl,
    fonteUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    tipoSoggetto: indovinaTipoSoggetto(nome),
    note: cosaSaLaMappa(tags, indirizzo),
  };
}

/** Tutte le attivita' della citta', nei nostri settori, con un'email o un sito. */
export async function cerca(citta: string, scadenza = Date.now() + 60_000): Promise<LeadTrovato[]> {
  const r = await riquadroDi(citta);
  const area = `(${r.sud},${r.ovest},${r.nord},${r.est})`;
  // Una riga per chiave e campo: molto piu' leggera, per i server della mappa,
  // di un'espressione su tutti i tag
  const valori = new Map<string, string[]>();
  for (const t of Object.values(SETTORI_OSM).flatMap(({ tag }) => tag)) {
    const [chiave, valore] = t.split('=');
    valori.set(chiave, [...(valori.get(chiave) ?? []), valore]);
  }
  const righe = [...valori].flatMap(([chiave, v]) =>
    ['website', 'contact:website', 'email', 'contact:email'].map(
      (campo) => `nwr["${chiave}"~"^(${v.join('|')})$"]["${campo}"]${area};`,
    ),
  );
  const elementi = await interrogaOverpass(
    `[out:json][timeout:25];(${righe.join('')});out tags;`,
    scadenza,
  );

  // Le catene hanno piu' sedi con lo stesso sito o la stessa email: ne basta una
  const visti = new Set<string>();
  const lead: LeadTrovato[] = [];
  for (const el of elementi) {
    const l = daElemento(el, citta);
    if (!l) continue;
    const chiavi = [l.email, l.sitoUrl && nomeHost(l.sitoUrl), `${l.ragioneSociale}|${l.citta}`].filter(
      (k): k is string => Boolean(k),
    );
    if (chiavi.some((k) => visti.has(k))) continue;
    chiavi.forEach((k) => visti.add(k));
    lead.push(l);
  }
  // Prima chi non ha un sito: e' il cliente piu' probabile
  return lead.sort((a, b) => Number(Boolean(a.sitoUrl)) - Number(Boolean(b.sitoUrl)));
}

/** Quanti se ne salvano per volta: il piano gratuito di D1 limita le query. */
const MASSIMO_PER_VOLTA = 30;

/** Salva i lead mai visti. `restano` dice quanti ne avanzano per la prossima volta. */
export async function salva(lead: LeadTrovato[]) {
  const mai = await maiViste(lead);
  const email = mai.map((l) => l.email).filter((e): e is string => Boolean(e));
  const esclusi = new Set<string>();
  for (let i = 0; i < email.length; i += 90)
    (await db.soppressione.findMany({ where: { email: { in: email.slice(i, i + 90) } }, select: { email: true } })).forEach(
      (s) => esclusi.add(s.email),
    );

  const nuovi = mai.filter((l) => !(l.email && esclusi.has(l.email)));
  const ora = nuovi.slice(0, MASSIMO_PER_VOLTA);
  if (ora.length) {
    await db.lead.createMany({ data: ora.map((l) => ({ ...l, fonte: 'OSM' })) });
    await ricorda(ora);
  }
  return { salvati: ora.length, restano: nuovi.length - ora.length };
}
