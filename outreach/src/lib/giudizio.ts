/**
 * Come sta andando con un cliente, da freddo ad acquirente.
 *
 * E' una stima fatta con regole fisse e motivi visibili, non una statistica:
 * con pochi clienti chiusi una percentuale "calcolata" sarebbe inventata.
 */
import { leggiJson } from './util';

type Messaggio = {
  direzione: string;
  dataIl: Date;
  estrazione: { interesse: string; riassunto: string; telefono: string | null; disponibilita: string; domande: string } | null;
};

const BASE: Record<string, number> = { ALTO: 55, MEDIO: 40, NON_CHIARO: 25, BASSO: 20, NEGATIVO: 3 };
const ORDINE = ['NEGATIVO', 'BASSO', 'NON_CHIARO', 'MEDIO', 'ALTO'];

export function giudica(stato: string, messaggi: Messaggio[], adesso = Date.now()) {
  const motivi: string[] = [];
  const arrivati = messaggi.filter((m) => m.direzione === 'ENTRATA' && m.estrazione);
  const mandati = messaggi.filter((m) => m.direzione === 'USCITA');
  const ultimo = messaggi.at(-1);
  const fermoDa = ultimo ? Math.floor((adesso - ultimo.dataIl.getTime()) / 86_400_000) : 0;
  let punti: number;

  if (stato === 'CLIENTE') {
    punti = 100;
    motivi.push('È diventato cliente.');
  }
  else if (stato === 'NON_CONTATTABILE' || stato === 'SCARTATO') {
    punti = 0;
    motivi.push('Non va più contattato.');
  }
  else if (!arrivati.length) {
    punti = mandati.length ? (fermoDa > 7 ? 5 : 10) : 5;
    motivi.push(mandati.length ? `Non ha ancora risposto (${fermoDa} giorni).` : 'Non gli hai ancora scritto.');
  } else {
    const e = arrivati.at(-1)!.estrazione!;
    const prima = arrivati.at(-2)?.estrazione;
    punti = BASE[e.interesse] ?? 25;
    motivi.push(`Nell’ultima risposta l’interesse è ${e.interesse.toLowerCase().replace('_', ' ')}.`);
    if (e.interesse !== 'NEGATIVO') {
      const tutti = arrivati.map((m) => m.estrazione!);
      if (tutti.some((x) => x.telefono)) {
        motivi.push('Ha lasciato un numero.');
        punti = punti + 15;
      }
      if (tutti.some((x) => leggiJson<unknown[]>(x.disponibilita, []).length)) {
        motivi.push('Ha indicato quando è libero.');
        punti = punti + 10;
      }
      if (tutti.some((x) => leggiJson<unknown[]>(x.domande, []).length)) {
        motivi.push('Fa domande: si sta informando.');
        punti = punti + 5;
      }
      if (ultimo!.direzione === 'USCITA' && fermoDa > 7) {
        motivi.push(`Non risponde da ${fermoDa} giorni.`);
        punti = punti - 15;
      }
    }
    if (prima && prima.interesse !== e.interesse) {
      const sale = ORDINE.indexOf(e.interesse) > ORDINE.indexOf(prima.interesse);
      motivi.push(sale ? 'L’interesse sta crescendo.' : 'L’interesse sta calando.');
      punti += sale ? 5 : -5;
    }
    if (stato === 'CALL_FISSATA') {
        motivi.push('Ha accettato una call.');
        punti = Math.max(punti, 75);
      }
    punti = Math.max(2, Math.min(95, punti));
  }

  const temperatura =
    punti === 100 ? 'Cliente' : punti >= 70 ? 'Pronto a comprare' : punti >= 45 ? 'Caldo' : punti >= 20 ? 'Tiepido' : 'Freddo';
  const colore = punti >= 70 ? 'var(--green)' : punti >= 45 ? 'var(--amber)' : punti >= 20 ? 'var(--cyan, #00F5FF)' : 'var(--muted)';
  return { punti, temperatura, colore, motivi, riassunto: arrivati.at(-1)?.estrazione?.riassunto ?? null };
}
