/**
 * Passo 3: scrive l'email su misura per il lead.
 *
 * Due strade:
 *  - con GROQ_API_KEY scrive l'LLM, a cui passo i problemi concreti trovati
 *    sul sito cosi' non puo' inventarseli;
 *  - senza chiave usa un modello di testo costruito sugli stessi dati.
 *
 * La seconda non e' un ripiego triste: produce email sensate e permette di
 * lavorare (e di fare prove) senza dipendere da un servizio esterno. Se l'LLM
 * non risponde o scrive qualcosa di inutilizzabile, si ricade li' invece di
 * bloccare tutto.
 */

import type { EsitoAnalisi } from './analisi';

export type DatiEmail = {
  ragioneSociale: string;
  settore: string;
  citta: string;
  email?: string | null;
};

export type EmailGenerata = {
  oggetto: string;
  corpo: string;
  modello: string;
};

const MODELLI_GROQ = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'openai/gpt-oss-20b',
];

/** Come smettere di ricevere: una frase, non un link. */
const FRASE_BASTA = 'Se non le interessa, mi risponda "no" e non la ricontatto.';

/**
 * Pie' di pagina: chi scrive e come dire basta.
 *
 * Senza link all'informativa e alla disiscrizione, per scelta del titolare
 * sentito un legale. La disiscrizione resta nell'intestazione
 * List-Unsubscribe (vedi invio.ts), da cui Gmail ricava il suo pulsante.
 */
export function piePagina(): string {
  const piva = process.env.AZIENDA_PIVA;
  const contatto = process.env.REPLY_TO || process.env.MITTENTE_EMAIL;
  return [
    '—',
    process.env.AZIENDA_RAGIONE_SOCIALE || 'Astra Agency',
    piva ? `P.IVA ${piva}` : '',
    [contatto, 'astragency.it'].filter(Boolean).join(' · '),
    '\n' + FRASE_BASTA,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Cosa manca perche' l'email possa partire (vuoto = niente): chi riceve deve
 * sapere chi scrive, poter rispondere e poter dire basta.
 */
export function cosaMancaPerLegge(corpo: string): string[] {
  const manca: string[] = [];
  if (!corpo.includes(FRASE_BASTA))
    manca.push('nel testo manca la frase per non essere ricontattati (rigenera l’email)');
  if (!process.env.URL_DISISCRIZIONE || !process.env.UNSUBSCRIBE_SECRET)
    manca.push('URL_DISISCRIZIONE o UNSUBSCRIBE_SECRET non configurati: il pulsante «Annulla iscrizione» non funzionerebbe');
  if (!process.env.AZIENDA_RAGIONE_SOCIALE) manca.push('AZIENDA_RAGIONE_SOCIALE non configurata');
  if (!process.env.REPLY_TO && !process.env.MITTENTE_EMAIL)
    manca.push('manca un indirizzo a cui il destinatario possa rispondere');
  return manca;
}

// ── Modello di testo (sempre disponibile) ──────────────────────────────────

function oggettoDaProblemi(lead: DatiEmail, a: EsitoAnalisi): string {
  if (!a.sitoEsiste) return `${lead.ragioneSociale} non si trova su Google`;
  if (a.mobileOk === false) return `Il sito di ${lead.ragioneSociale} non si apre bene dal telefono`;
  if (a.tempoMs && a.tempoMs > 3000)
    return `Il sito di ${lead.ragioneSociale} ci mette ${(a.tempoMs / 1000).toFixed(1)} secondi ad aprirsi`;
  if (a.httpsOk === false) return `Il sito di ${lead.ragioneSociale} risulta «non sicuro»`;
  return `Due cose sul sito di ${lead.ragioneSociale}`;
}

async function generaDaModello(lead: DatiEmail, a: EsitoAnalisi): Promise<EmailGenerata> {
  const apertura = a.sitoEsiste
    ? `ho dato un'occhiata al sito di ${lead.ragioneSociale} e ho notato alcune cose che probabilmente vi stanno costando clienti.`
    : `cercavo ${lead.settore} a ${lead.citta} e sono arrivato a ${lead.ragioneSociale}, ma non ho trovato un sito: solo la scheda Google.`;

  const elenco = a.problemi
    .slice(0, 3)
    .map((p) => `· ${p}`)
    .join('\n');

  const chiusura = a.sitoEsiste
    ? `Se le va, in una call di venti minuti le mostro cosa cambierei e quanto costerebbe. Senza impegno: se poi decide di lasciare tutto com'è, nessun problema.`
    : `Se le va, in una call di venti minuti le faccio vedere cosa servirebbe davvero per un'attività come la sua e quanto costerebbe. Senza impegno.`;

  const corpo = `Buongiorno,

${apertura}

${elenco}

${chiusura}

Mi dica un paio di momenti in cui le è comodo e mi organizzo io.

${piePagina()}`;

  return { oggetto: oggettoDaProblemi(lead, a), corpo, modello: 'modello-interno' };
}

// ── Generazione con LLM ────────────────────────────────────────────────────

async function generaConGroq(lead: DatiEmail, a: EsitoAnalisi): Promise<EmailGenerata | null> {
  const chiave = process.env.GROQ_API_KEY;
  if (!chiave) return null;

  const istruzioni = `Sei chi scrive le email commerciali di Astra Agency, un'agenzia italiana che fa siti web per piccole attività.

Scrivi UNA email a freddo, in italiano, dando del lei.

Regole non negoziabili:
- Parti da un problema CONCRETO fra quelli elencati. Non inventarne altri e non usarne di generici.
- Niente frasi da brochure ("soluzioni innovative", "siamo leader", "nell'era digitale").
- Niente complimenti falsi e niente urgenza inventata ("solo per oggi").
- Massimo 160 parole, corpo incluso. Frasi corte.
- Chiudi proponendo una call di venti minuti, senza impegno, e chiedendo quando gli è comodo.
- Non promettere risultati numerici che non possiamo garantire.
- Non scrivere la firma né il piè di pagina: li aggiungo io.

Rispondi SOLO con JSON valido: {"oggetto": "...", "corpo": "..."}
L'oggetto deve essere specifico e non sembrare pubblicità: massimo 60 caratteri.`;

  const contesto = `Attività: ${lead.ragioneSociale}
Settore: ${lead.settore}
Città: ${lead.citta}
Cosa fa: ${a.riassuntoAttivita}
Ha un sito: ${a.sitoEsiste ? `sì (${a.urlAnalizzato})` : 'no'}
Problemi trovati (usa SOLO questi):
${a.problemi.map((p) => `- ${p}`).join('\n')}`;

  for (const modello of MODELLI_GROQ) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chiave}` },
        body: JSON.stringify({
          model: modello,
          temperature: 0.7,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: istruzioni },
            { role: 'user', content: contesto },
          ],
        }),
      });

      // 400 e 404 vogliono dire "modello non piu' disponibile": provo il prossimo
      if (r.status === 400 || r.status === 404) continue;
      if (!r.ok) continue;

      const dati = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const grezzo = dati?.choices?.[0]?.message?.content;
      if (!grezzo) continue;

      const { oggetto, corpo } = JSON.parse(grezzo);
      if (typeof oggetto !== 'string' || typeof corpo !== 'string') continue;
      if (oggetto.trim().length < 5 || corpo.trim().length < 80) continue;

      return {
        oggetto: oggetto.trim(),
        corpo: `${corpo.trim()}\n\n${piePagina()}`,
        modello,
      };
    } catch {
      // rete, JSON malformato, modello che non collabora: passo al prossimo
    }
  }
  return null;
}

/** Scrive l'email. Con l'LLM se possibile, altrimenti col modello interno. */
export async function generaEmail(lead: DatiEmail, a: EsitoAnalisi): Promise<EmailGenerata> {
  return (await generaConGroq(lead, a)) ?? (await generaDaModello(lead, a));
}

/**
 * Email per i lead trovati in automatico su OpenStreetMap. Nessuno ha
 * verificato che il sito manchi davvero, quindi il testo dice solo quello che
 * sappiamo. Niente LLM: qui non rilegge nessuno, e un modello potrebbe
 * trasformare "non e' indicato" in "non avete".
 */
export async function generaEmailDaOsm(lead: DatiEmail): Promise<EmailGenerata> {
  const corpo = `Buongiorno,

ho trovato ${lead.ragioneSociale} su OpenStreetMap, la mappa libera usata da molte app, e nella scheda non è indicato un sito web.

Se il sito ce l'avete già, ignori pure questa email. Se invece non c'è, è quello di cui mi occupo: faccio siti per attività come la sua.

Se le va, in una call di venti minuti le faccio vedere cosa servirebbe e quanto costerebbe. Senza impegno.

${piePagina()}`;

  return { oggetto: `Una domanda sul sito di ${lead.ragioneSociale}`, corpo, modello: 'modello-osm' };
}
