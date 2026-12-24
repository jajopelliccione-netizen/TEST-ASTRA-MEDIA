/** L'AI di Cloudflare (Workers AI). */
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

/** Come `chiediJson`, ma dice perche' non ha funzionato. */
export async function chiedi<T>(sistema: string, dati: unknown, maxToken = 1200): Promise<{ dati: T } | { errore: string }> {
  const ai = (getCloudflareContext().env as unknown as { AI?: Ai }).AI;
  if (!ai) return { errore: 'l’AI non è collegata' };
  const richiesta = {
    messages: [
      { role: 'system', content: `${sistema}\n\nRispondi SOLO con un oggetto JSON valido, senza altro testo.` },
      { role: 'user', content: JSON.stringify(dati) },
    ],
    max_tokens: maxToken,
    temperature: 0.4,
  };
  let errore = '';
  // La modalita' JSON a volte fallisce: in quel caso si riprova senza
  for (const extra of [{ response_format: { type: 'json_object' } }, {}]) {
    try {
      return { dati: leggiRisposta<T>((await ai.run(MODELLO, { ...richiesta, ...extra })).response) };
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
