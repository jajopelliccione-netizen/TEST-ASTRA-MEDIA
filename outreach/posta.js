/**
 * Legge la casella via IMAP, in SOLA LETTURA (EXAMINE + BODY.PEEK): non segna
 * niente come letto, non sposta e non cancella.
 *
 * Di tutte le email guarda solo mittente e "in risposta a". Scarica per intero
 * soltanto quelle dei contatti a cui abbiamo scritto; il resto non viene ne'
 * aperto ne' salvato. La prima volta parte da adesso: la posta vecchia resta
 * fuori.
 */
import { connect } from 'cloudflare:sockets';

const MAX_PER_GIRO = 100;
const MAX_BYTE = 200_000;
const latin1 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };

class Imap {
  constructor(socket) {
    this.lettore = socket.readable.getReader();
    this.scrittore = socket.writable.getWriter();
    this.buffer = '';
    this.n = 0;
  }
  async altro() {
    const { value, done } = await this.lettore.read();
    if (done) throw new Error('la casella ha chiuso il collegamento');
    this.buffer += latin1(value);
  }
  /** Una riga logica: se contiene un blocco {123}, lo mette in `blocchi`. */
  async riga() {
    let testo = '';
    const blocchi = [];
    for (;;) {
      let fine;
      while ((fine = this.buffer.indexOf('\r\n')) < 0) await this.altro();
      const pezzo = this.buffer.slice(0, fine);
      this.buffer = this.buffer.slice(fine + 2);
      testo += pezzo;
      const m = pezzo.match(/\{(\d+)\}$/);
      if (!m) return { testo, blocchi };
      const quanti = Number(m[1]);
      while (this.buffer.length < quanti) await this.altro();
      blocchi.push(this.buffer.slice(0, quanti));
      this.buffer = this.buffer.slice(quanti);
    }
  }
  async comando(testo, nome = testo.split(' ')[0]) {
    const tag = `A${++this.n}`;
    await this.scrittore.write(new TextEncoder().encode(`${tag} ${testo}\r\n`));
    const righe = [];
    for (;;) {
      const r = await this.riga();
      if (r.testo.startsWith(`${tag} `)) {
        // Mai il comando intero nell'errore: LOGIN contiene la password
        if (!r.testo.startsWith(`${tag} OK`)) throw new Error(`${nome} rifiutato dalla casella`);
        return righe;
      }
      righe.push(r);
    }
  }
}

const tra = (s) => `"${s.replace(/[\r\n]/g, '').replace(/[\\"]/g, '\\$&')}"`;
const campo = (intestazioni, nome) =>
  intestazioni.replace(/\r\n[ \t]+/g, ' ').match(new RegExp(`^${nome}:\\s*(.*)$`, 'im'))?.[1]?.trim() ?? '';

async function impostazione(env, chiave, valore) {
  if (valore === undefined)
    return (await env.DB.prepare('SELECT valore FROM Impostazione WHERE chiave=?').bind(chiave).first())?.valore;
  await env.DB.prepare('INSERT INTO Impostazione(chiave,valore) VALUES(?1,?2) ON CONFLICT(chiave) DO UPDATE SET valore=?2')
    .bind(chiave, valore).run();
}

/** @param consegna funzione che riceve l'email grezza (stringa di byte) */
export async function leggiPosta(env, consegna, apri = connect) {
  if (!env.IMAP_HOST || !env.IMAP_USER || !env.IMAP_PASSWORD) return 'casella non configurata';

  const socket = apri({ hostname: env.IMAP_HOST, port: Number(env.IMAP_PORT) || 993 }, { secureTransport: 'on' });
  const scadenza = setTimeout(() => socket.close().catch(() => {}), 25_000);
  try {
    const imap = new Imap(socket);
    await imap.riga(); // saluto
    await imap.comando(`LOGIN ${tra(env.IMAP_USER)} ${tra(env.IMAP_PASSWORD)}`, 'LOGIN');
    const stato = (await imap.comando('EXAMINE INBOX')).map((r) => r.testo).join('\n');
    const validita = stato.match(/UIDVALIDITY (\d+)/)?.[1] ?? '0';
    const prossimo = Number(stato.match(/UIDNEXT (\d+)/)?.[1] ?? 0);
    if (!prossimo) throw new Error('la casella non dice a che punto è');

    const [vecchia, letto] = ((await impostazione(env, 'posta')) ?? '').split(':');
    if (vecchia !== validita) {
      await impostazione(env, 'posta', `${validita}:${prossimo - 1}`);
      return 'prima lettura: si parte da adesso';
    }
    const da = Number(letto) + 1;
    if (da >= prossimo) return 'niente di nuovo';
    const a = Math.min(prossimo - 1, da + MAX_PER_GIRO - 1);

    const righe = await imap.comando(`UID FETCH ${da}:${a} (UID BODY.PEEK[HEADER.FIELDS (FROM IN-REPLY-TO)])`);
    let nostre = 0;
    for (const r of righe) {
      const uid = Number(r.testo.match(/\bUID (\d+)/)?.[1]);
      if (!uid || !r.blocchi[0]) continue;
      const mittente = (campo(r.blocchi[0], 'From').match(/([^\s<>"]+@[^\s<>"]+)>?\s*$/)?.[1] ?? '').toLowerCase();
      const inRisposta = campo(r.blocchi[0], 'In-Reply-To').match(/<[^>]+>/)?.[0] ?? '';
      const nostro = await env.DB.prepare(
        `SELECT 1 AS si FROM Messaggio m JOIN Lead l ON l.id=m.leadId
         WHERE m.direzione='USCITA' AND (l.email=?1 OR (?2<>'' AND m.messageId=?2)) LIMIT 1`,
      ).bind(mittente, inRisposta).first();
      if (!nostro) continue;
      const intera = await imap.comando(`UID FETCH ${uid} (UID BODY.PEEK[]<0.${MAX_BYTE}>)`);
      const grezza = intera.find((x) => x.blocchi[0])?.blocchi[0];
      if (grezza) { await consegna(grezza); nostre++; }
      await impostazione(env, 'posta', `${validita}:${uid}`);
    }
    await impostazione(env, 'posta', `${validita}:${a}`);
    await imap.comando('LOGOUT').catch(() => {});
    return `${a - da + 1} nuove, ${nostre} dai nostri contatti`;
  } finally {
    clearTimeout(scadenza);
    await socket.close().catch(() => {});
  }
}
