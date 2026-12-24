import { timingSafeEqual } from 'node:crypto';

/** Le rotte interne accettano solo chi ha CRON_SEGRETO. */
export function segretoGiusto(intestazione: string | null): boolean {
  const atteso = process.env.CRON_SEGRETO;
  // Senza segreto configurato la rotta resta chiusa: meglio un lavoro
  // pianificato che non parte di una rotta aperta a chiunque.
  if (!atteso || atteso.length < 24) return false;

  const ricevuto = intestazione?.replace(/^Bearer\s+/i, '').trim() ?? '';
  const a = Buffer.from(ricevuto);
  const b = Buffer.from(atteso);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
