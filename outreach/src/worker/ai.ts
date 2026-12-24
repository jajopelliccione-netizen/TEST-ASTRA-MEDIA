/** L'AI di Cloudflare (Workers AI). Se non risponde si torna null: chi chiama
 *  deve sempre avere un'alternativa. */
import { getCloudflareContext } from '@opennextjs/cloudflare';

const MODELLO = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

type Ai = { run(modello: string, dati: unknown): Promise<{ response?: unknown }> };

export async function chiediJson<T>(sistema: string, dati: unknown, maxToken = 900): Promise<T | null> {
  try {
    const ai = (getCloudflareContext().env as unknown as { AI?: Ai }).AI;
    if (!ai) return null;
    const { response } = await ai.run(MODELLO, {
      messages: [
        { role: 'system', content: `${sistema}\n\nRispondi SOLO con un oggetto JSON valido, senza altro testo.` },
        { role: 'user', content: JSON.stringify(dati) },
      ],
      max_tokens: maxToken,
      temperature: 0.4,
    });
    if (response && typeof response === 'object') return response as T;
    const testo = String(response ?? '');
    return JSON.parse(testo.slice(testo.indexOf('{'), testo.lastIndexOf('}') + 1)) as T;
  } catch (e) {
    console.error('AI non disponibile:', e instanceof Error ? e.message : e);
    return null;
  }
}
