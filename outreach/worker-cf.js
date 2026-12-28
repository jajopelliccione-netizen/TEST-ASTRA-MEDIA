/**
 * Punto d'ingresso su Cloudflare: la dashboard (generata da OpenNext) piu' i
 * lavori pianificati, che chiamano le rotte interne senza passare dalla rete.
 */
import app from './.open-next/worker.js';
import { copiaInviate, leggiPosta } from './posta.js';

// Non in punto: le risposte che partono da qui devono avere orari da persona
const OGNI_CINQUE_MINUTI = '2,7,12,17,22,27,32,37,42,47,52,57 * * * *';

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

    if (evento.cron !== OGNI_CINQUE_MINUTI) return chiama('/api/ciclo');
    // Prima la posta: se il cliente ha riscritto, la vecchia replica non parte piu'
    let esito;
    try {
      esito = await leggiPosta(env, (grezza) =>
        chiama('/api/posta', Uint8Array.from(grezza, (c) => c.charCodeAt(0))),
      );
    } finally {
      await chiama('/api/stile').catch((e) => console.error(String(e)));
      console.log('inviate:', await copiaInviate(env).catch((e) => String(e)));
    }
    console.log('posta:', esito);
  },
};
