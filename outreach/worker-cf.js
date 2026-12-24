/**
 * Punto d'ingresso su Cloudflare: la dashboard (generata da OpenNext) piu' il
 * lavoro pianificato, che chiama /api/ciclo senza passare dalla rete.
 */
import app from './.open-next/worker.js';

export default {
  fetch: app.fetch,
  async scheduled(_evento, env, ctx) {
    const risposta = await app.fetch(
      new Request('https://interno/api/ciclo', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.CRON_SEGRETO}` },
      }),
      env,
      ctx,
    );
    console.log('ciclo', risposta.status, await risposta.text());
  },
};
