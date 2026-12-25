/**
 * Punto d'ingresso su Cloudflare: la dashboard (generata da OpenNext) piu' i
 * lavori pianificati, che chiamano le rotte interne senza passare dalla rete.
 */
import app from './.open-next/worker.js';
import { leggiPosta } from './posta.js';

const OGNI_DIECI_MINUTI = '*/10 * * * *';

export default {
  fetch: app.fetch,
  async scheduled(evento, env, ctx) {
    const chiama = async (rotta, corpo) => {
      const r = await app.fetch(
        new Request(`https://interno${rotta}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${env.CRON_SEGRETO}` },
          body: corpo,
        }),
        env,
        ctx,
      );
      const testo = await r.text();
      console.log(rotta, r.status, testo);
      if (!r.ok) throw new Error(`${rotta}: ${r.status}`);
    };

    if (evento.cron !== OGNI_DIECI_MINUTI) return chiama('/api/ciclo');
    // Le bozze seguono le correzioni; se non riesce, la posta si legge lo stesso
    ctx.waitUntil(chiama('/api/stile').catch((e) => console.error(String(e))));
    const esito = await leggiPosta(env, (grezza) =>
      chiama('/api/posta', Uint8Array.from(grezza, (c) => c.charCodeAt(0))),
    );
    console.log('posta:', esito);
  },
};
