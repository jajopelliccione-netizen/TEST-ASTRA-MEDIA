/**
 * Chi scrive. Le email ai clienti nuovi le scrive Groq, se c'e' GROQ_API_KEY;
 * altrimenti, o se Groq non risponde, l'AI di Cloudflare.
 * Le risposte dei clienti le legge solo Cloudflare: non escono da li'.
 */
import { getCloudflareContext } from '@opennextjs/cloudflare';

const MODELLO = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

type Ai = { run(modello: string, dati: unknown): Promise<{ response?: unknown }> };

/** Il JSON scritto da un modello: spesso ha veri "a capo" dentro le stringhe, che JSON non ammette. */
export function leggiRisposta<T>(risposta: unknown): T {
  if (risposta && typeof risposta === 'object') return risposta as T;
  const testo = String(risposta ?? '');
  const inizio = testo.indexOf('{'), fine = testo.lastIndexOf('}');
  if (inizio < 0 || fine < inizio) throw new Error('risposta senza dati');
  const json = testo.slice(inizio, fine + 1);
  try {
    return JSON.parse(json) as T;
  } catch {
    const riparato = json.replace(/"(?:[^"\\]|\\[\s\S])*"/g, (s) =>
      s.replace(/\r/g, '').replace(/\n/g, '\\n').replace(/\t/g, ' '),
    );
    return JSON.parse(riparato) as T;
  }
}

export type Scrittore = 'Groq' | 'Cloudflare';
export type EsitoAi<T> = { dati: T; con: Scrittore; nota?: string } | { errore: string };

const messaggi = (sistema: string, dati: unknown) => [
  { role: 'system', content: `${sistema}\n\nRispondi SOLO con un oggetto JSON valido, senza altro testo.` },
  { role: 'user', content: JSON.stringify(dati) },
];

export const LIMITE_GROQ = 'limite di Groq raggiunto';
const MODELLO_GROQ = 'openai/gpt-oss-120b';

export async function chiediGroq<T>(sistema: string, dati: unknown, ritenta = true): Promise<EsitoAi<T>> {
  const chiave = process.env.GROQ_API_KEY?.trim();
  if (!chiave) return { errore: 'manca GROQ_API_KEY' };
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${chiave}` },
      body: JSON.stringify({
        model: MODELLO_GROQ,
        messages: messaggi(sistema, dati),
        temperature: 0.4,
        // Comprende anche il ragionamento. Basso perche' conta nel limite al
        // minuto del piano gratuito, che altrimenti si esaurisce in due email
        max_completion_tokens: 2000,
        reasoning_effort: 'medium',
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (r.status === 401) return { errore: 'la chiave Groq non è valida' };
    if (r.status === 429) return { errore: LIMITE_GROQ };
    // 400: di solito il modello ha sbagliato il JSON, e al secondo colpo riesce
    if (r.status === 400 && ritenta) return chiediGroq<T>(sistema, dati, false);
    if (!r.ok) return { errore: `Groq ha risposto ${r.status}` };
    const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return { dati: leggiRisposta<T>(j.choices?.[0]?.message?.content), con: 'Groq' };
  } catch (e) {
    return { errore: e instanceof Error ? e.message : String(e) };
  }
}

/** Per scrivere le email: Groq, con Cloudflare di riserva. */
export async function scrivi<T>(sistema: string, dati: unknown, puoAspettare = false): Promise<EsitoAi<T>> {
  const groq = await chiediGroq<T>(sistema, dati);
  if ('dati' in groq || (puoAspettare && groq.errore === LIMITE_GROQ)) return groq;
  const riserva = await chiedi<T>(sistema, dati);
  return 'dati' in riserva ? { ...riserva, nota: groq.errore } : { errore: `Groq: ${groq.errore}. Cloudflare: ${riserva.errore}` };
}

/** Come `chiediJson`, ma dice perche' non ha funzionato. */
export async function chiedi<T>(sistema: string, dati: unknown, maxToken = 1200): Promise<EsitoAi<T>> {
  const ai = (getCloudflareContext().env as unknown as { AI?: Ai }).AI;
  if (!ai) return { errore: 'l’AI non è collegata' };
  const richiesta = {
    messages: messaggi(sistema, dati),
    max_tokens: maxToken,
    temperature: 0.4,
  };
  let errore = '';
  // La modalita' JSON a volte fallisce: in quel caso si riprova senza
  for (const extra of [{ response_format: { type: 'json_object' } }, {}]) {
    try {
      return { dati: leggiRisposta<T>((await ai.run(MODELLO, { ...richiesta, ...extra })).response), con: 'Cloudflare' };
    } catch (e) {
      errore = e instanceof Error ? e.message : String(e);
      console.error('AI non disponibile:', errore);
    }
  }
  return { errore };
}

/** null se non risponde: chi chiama deve sempre avere un'alternativa. */
export async function chiediJson<T>(sistema: string, dati: unknown): Promise<T | null> {
  const r = await chiedi<T>(sistema, dati);
  return 'dati' in r ? r.dati : null;
}
