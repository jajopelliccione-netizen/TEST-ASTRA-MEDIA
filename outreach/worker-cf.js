/**
 * Punto d'ingresso su Cloudflare: la dashboard (generata da OpenNext) piu' i
 * lavori pianificati, che chiamano le rotte interne senza passare dalla rete.
 */
import app from './.open-next/worker.js';
import { copiaInviate, leggiPosta } from './posta.js';

const PREPARA_SCHEDE = '4,9,14,19,24,29,34,39,44,49,54,59 * * * *';
// Non in punto: le risposte che partono da qui devono avere orari da persona
const OGNI_CINQUE_MINUTI = '2,7,12,17,22,27,32,37,42,47,52,57 * * * *';

/** Uguali a migrazioni/0003_indici.sql. Se ci sono gia' non succede niente. */
const INDICI = [
  ['EventoLog', 'leadId'],
  ['EventoLog', 'tipo', 'creatoIl'],
  ['BozzaEmail', 'leadId'],
  ['BozzaEmail', 'creataIl'],
  ['Messaggio', 'direzione', 'dataIl'],
];
const creaIndici = (db) =>
  db.batch(
    INDICI.map(([t, ...c]) =>
      db.prepare(`CREATE INDEX IF NOT EXISTS "${t}_${c.join('_')}_idx" ON "${t}"(${c.map((x) => `"${x}"`).join(', ')})`),
    ),
  );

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

    if (evento.cron === PREPARA_SCHEDE) return chiama('/api/schede');
    if (evento.cron !== OGNI_CINQUE_MINUTI) {
      await creaIndici(env.DB).catch((e) => console.error('indici:', String(e)));
      return chiama('/api/ciclo');
    }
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
