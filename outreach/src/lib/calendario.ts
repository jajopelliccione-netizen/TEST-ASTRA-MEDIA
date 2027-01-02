/** Quando si puo' scrivere a un cliente: giorni feriali, mai nei festivi, 9-18 ora italiana. */

const FISSI = new Set([
  '01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '10-04', '11-01', '12-08', '12-24', '12-25', '12-26', '12-31',
]);

/** Pasquetta: il lunedi' dopo la Pasqua (algoritmo gregoriano anonimo). */
function pasquetta(anno: number): string {
  const a = anno % 19, b = Math.floor(anno / 100), c = anno % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31), giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(anno, mese - 1, giorno + 1)).toISOString().slice(0, 10);
}

/** `giorno` nel formato AAAA-MM-GG. */
export function festivo(giorno: string): boolean {
  return FISSI.has(giorno.slice(5)) || giorno === pasquetta(Number(giorno.slice(0, 4)));
}

/** 0 = domenica … 6 = sabato */
export const giornoSettimana = (giorno: string) => new Date(`${giorno}T00:00:00Z`).getUTCDay();

/** L'ora che segnano gli orologi in Italia: il server vive in UTC. */
export function adessoInItalia(ora = new Date()): { giorno: string; ora: string } {
  const [giorno, orario] = ora.toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).split(' ');
  return { giorno, ora: orario.slice(0, 5) };
}

export function feriale(giorno: string): boolean {
  const g = giornoSettimana(giorno);
  return g >= 1 && g <= 5 && !festivo(giorno);
}

export function momentoAdatto(quando = new Date()): boolean {
  const { giorno, ora } = adessoInItalia(quando);
  return feriale(giorno) && ora >= '09:00' && ora < '18:00';
}
