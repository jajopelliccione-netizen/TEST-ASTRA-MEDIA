/**
 * Passo 1: trova le attivita' da contattare, senza inserirle a mano.
 *
 * La fonte e' OpenStreetMap, interrogato con Overpass. La scelta non e' di
 * ripiego: i dati sono liberi (licenza ODbL), l'interrogazione e' gratuita e
 * nessuno vieta di usarla, mentre raschiare Google Maps o Pagine Gialle
 * violerebbe i loro termini e prima o poi si paga.
 *
 * Si tengono solo le attivita' con un'email pubblicata: misurato su Bari, sei
 * settori, sono 12 su 390 senza sito indicato (3%). Delle altre non si salva
 * niente, perche' non potremmo usarle e sarebbero dati raccolti per nulla.
 *
 * ATTENZIONE: "su OpenStreetMap non e' indicato un sito" NON vuol dire "non ha
 * un sito". E' un indizio, e l'email deve dire solo quello che sappiamo.
 *
 * Non inventa mai un indirizzo. Tirare a indovinare "info@nomeattivita.it"
 * manda email a caselle che non esistono, fa salire i bounce e brucia il
 * dominio: e' il modo piu' veloce per finire nello spam per mesi.
 */

import { db } from '@/lib/db';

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

/**
 * Per ogni settore, i tag con cui OpenStreetMap descrive quelle attivita'.
 * Sono scelti fra quelli davvero usati in Italia: "shop=hairdresser" per i
 * parrucchieri, non "shop=barber", che da noi e' raro.
 */
export const SETTORI_OSM: Record<string, { etichetta: string; tag: string[] }> = {
  parrucchieri: { etichetta: 'Parrucchieri', tag: ['shop=hairdresser'] },
  estetica: { etichetta: 'Centri estetici', tag: ['shop=beauty'] },
  ristoranti: { etichetta: 'Ristoranti', tag: ['amenity=restaurant'] },
  pizzerie: { etichetta: 'Pizzerie', tag: ['cuisine=pizza'] },
  bar: { etichetta: 'Bar e caffetterie', tag: ['amenity=cafe', 'amenity=bar'] },
  dentisti: { etichetta: 'Dentisti', tag: ['amenity=dentist', 'healthcare=dentist'] },
  officine: { etichetta: 'Officine e gommisti', tag: ['shop=car_repair', 'shop=tyres'] },
  palestre: { etichetta: 'Palestre', tag: ['leisure=fitness_centre'] },
  hotel: { etichetta: 'Hotel e B&B', tag: ['tourism=hotel', 'tourism=guest_house'] },
  avvocati: { etichetta: 'Studi legali', tag: ['office=lawyer'] },
  immobiliari: { etichetta: 'Agenzie immobiliari', tag: ['office=estate_agent'] },
  fiorai: { etichetta: 'Fiorai', tag: ['shop=florist'] },
};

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

/**
 * Caselle generiche. Un'email su un dominio proprio (info@nomeattivita.it) fa
 * pensare che un sito ci sia, quindi quelle attivita' non si contattano.
 */
const CASELLE_GENERICHE =
  /@(gmail|googlemail|libero|hotmail|yahoo|ymail|outlook|live|msn|virgilio|tiscali|tiscalinet|alice|tin|icloud|me|inwind|iol|email|fastwebnet)\.(com|it|net)$/i;

const EMAIL_VALIDA = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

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
  email: string;
  fonteUrl: string;
  tipoSoggetto: 'SOCIETA' | 'DITTA_INDIVIDUALE' | 'SCONOSCIUTO';
};

/** Il lead, oppure null se manca qualcosa o se un sito c'e' (o e' probabile). */
export function daElemento(el: ElementoOsm, settore: string, cittaCercata: string): LeadTrovato | null {
  const tags = el.tags ?? {};
  const nome = tags.name?.trim();
  const email = primoTag(tags, TAG_EMAIL)?.toLowerCase();

  if (!nome || !email || !EMAIL_VALIDA.test(email)) return null;
  if (primoTag(tags, TAG_SITO) || !CASELLE_GENERICHE.test(email)) return null;

  return {
    ragioneSociale: nome,
    settore,
    citta: tags['addr:city']?.trim() || cittaCercata,
    provincia: tags['addr:province']?.trim() || null,
    telefono: primoTag(tags, TAG_TELEFONO),
    email,
    fonteUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    tipoSoggetto: indovinaTipoSoggetto(nome),
  };
}

export type EsitoRicerca = { conEmail: number; lead: LeadTrovato[] };

/** Cerca senza scrivere sul database. */
export async function cerca(settore: string, citta: string, scadenza = Date.now() + 60_000): Promise<EsitoRicerca> {
  const def = SETTORI_OSM[settore];
  if (!def) throw new Error(`Settore sconosciuto: «${settore}». Validi: ${Object.keys(SETTORI_OSM).join(', ')}`);

  const r = await riquadroDi(citta);
  const area = `(${r.sud},${r.ovest},${r.nord},${r.est})`;
  // Il filtro sull'email lo fa il server: risposta piccola e veloce
  const righe = def.tag.map((t) => {
    const [chiave, valore] = t.split('=');
    return `  nwr["${chiave}"="${valore}"][~"^(contact:)?email$"~"@"]${area};`;
  });
  const elementi = await interrogaOverpass(
    `[out:json][timeout:25];\n(\n${righe.join('\n')}\n);\nout tags;`,
    scadenza,
  );

  const lead = elementi
    .map((el) => daElemento(el, settore, citta))
    .filter((l): l is LeadTrovato => l !== null);
  return { conEmail: elementi.length, lead };
}

/** Salva i lead nuovi, saltando i gia' noti e chi e' nella lista di esclusione. */
export async function salva(lead: LeadTrovato[]) {
  const conti = { salvati: 0, giaPresenti: 0, esclusi: 0 };

  for (const l of lead) {
    if (await db.soppressione.findUnique({ where: { email: l.email } })) {
      conti.esclusi++;
      continue;
    }
    const esistente = await db.lead.findFirst({
      where: {
        OR: [
          { email: { equals: l.email, mode: 'insensitive' } },
          { ragioneSociale: l.ragioneSociale, citta: l.citta },
        ],
      },
      select: { id: true },
    });
    if (esistente) {
      conti.giaPresenti++;
      continue;
    }
    await db.lead.create({
      data: {
        ...l,
        fonte: 'OSM',
        eventi: { create: { tipo: 'TROVATO', dettaglio: `Da OpenStreetMap: ${l.fonteUrl}` } },
      },
    });
    conti.salvati++;
  }
  return conti;
}
