/**
 * La casella via IMAP: legge le risposte e salva in «Inviati» una copia di
 * quello che mandiamo da Brevo. Non apre mai niente in scrittura (EXAMINE +
 * BODY.PEEK): non segna come letto, non sposta e non cancella; aggiunge e basta.
 *
 * Di tutte le email guarda solo mittente e "in risposta a". Scarica per intero
 * soltanto quelle dei contatti a cui abbiamo scritto; il resto non viene ne'
 * aperto ne' salvato. La prima volta parte da adesso: la posta vecchia resta
 * fuori.
 */
import { connect } from 'cloudflare:sockets';

const MAX_PER_GIRO = 100;
const MAX_BYTE = 200_000;
const COPIE_PER_GIRO = 5;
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
  /** Aggiunge un'email in fondo a una cartella. */
  async aggiungi(cartella, email, data) {
    const byte = new TextEncoder().encode(email);
    const tag = `A${++this.n}`;
    const scrivi = (t) => this.scrittore.write(typeof t === 'string' ? new TextEncoder().encode(t) : t);
    await scrivi(`${tag} APPEND ${cartella} (\\Seen) "${data}" {${byte.length}}\r\n`);
    for (let inviata = false; ; ) {
      const { testo } = await this.riga();
      if (testo.startsWith(`${tag} OK`)) return;
      if (testo.startsWith(`${tag} `)) throw new Error('copia rifiutata dalla casella');
      if (testo.startsWith('+') && !inviata) {
        inviata = true;
        await scrivi(byte);
        await scrivi('\r\n');
      }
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

async function conCasella(env, apri, lavoro) {
  const socket = apri({ hostname: env.IMAP_HOST, port: Number(env.IMAP_PORT) || 993 }, { secureTransport: 'on' });
  const scadenza = setTimeout(() => socket.close().catch(() => {}), 25_000);
  try {
    const imap = new Imap(socket);
    await imap.riga(); // saluto
    await imap.comando(`LOGIN ${tra(env.IMAP_USER)} ${tra(env.IMAP_PASSWORD)}`, 'LOGIN');
    const esito = await lavoro(imap);
    await imap.comando('LOGOUT').catch(() => {});
    return esito;
  } finally {
    clearTimeout(scadenza);
    await socket.close().catch(() => {});
  }
}
const configurata = (env) => env.IMAP_HOST && env.IMAP_USER && env.IMAP_PASSWORD;

/** @param consegna funzione che riceve l'email grezza (stringa di byte) */
export async function leggiPosta(env, consegna, apri = connect) {
  if (!configurata(env)) return 'casella non configurata';
  return conCasella(env, apri, async (imap) => {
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
    return `${a - da + 1} nuove, ${nostre} dai nostri contatti`;
  });
}

const base64 = (byte) => btoa(latin1(byte));
/** Testo in un'intestazione: niente a capo, e gli accenti codificati a pezzi corti. */
function intestazione(testo) {
  const t = testo.replace(/[\r\n]+/g, ' ');
  if (/^[\x20-\x7e]*$/.test(t)) return t;
  const pezzi = [''];
  for (const c of t) {
    if (new TextEncoder().encode(pezzi.at(-1) + c).length > 42) pezzi.push('');
    pezzi[pezzi.length - 1] += c;
  }
  return pezzi.map((p) => `=?UTF-8?B?${base64(new TextEncoder().encode(p))}?=`).join('\r\n ');
}
const conId = (id) => `<${id.replace(/[<>\s"\\]/g, '')}>`;

export function comeEmail(m) {
  const [, nome, indirizzo] = m.mittente.match(/^(.*?)\s*<([^>]+)>$/) ?? [null, '', m.mittente];
  return [
    `From: ${nome ? `${intestazione(nome)} ` : ''}${conId(indirizzo)}`,
    `To: ${conId(m.destinatario)}`,
    `Subject: ${intestazione(m.oggetto)}`,
    `Date: ${new Date(m.dataIl).toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${conId(m.messageId ?? `${m.id}@astragency.it`)}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${conId(m.inReplyTo)}`, `References: ${conId(m.inReplyTo)}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...(base64(new TextEncoder().encode(m.corpo.replace(/\r?\n/g, '\r\n'))).match(/.{1,76}/g) ?? []),
    '',
  ].join('\r\n');
}

/** La cartella degli inviati, scritta come la vuole la casella. */
function cartellaInviati(righe) {
  const cartelle = righe.flatMap((r) => {
    const m = r.testo.match(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/i);
    if (!m || /\\Noselect/i.test(m[1])) return [];
    const nome = r.blocchi[0] !== undefined ? tra(r.blocchi[0]) : m[2];
    return [{ nome, segnata: /\\Sent\b/i.test(m[1]) }];
  });
  const perNome = /^"?(?:INBOX[./])?(?:sent(?: items| messages)?|inviati|inviata|posta inviata)"?$/i;
  return (cartelle.find((c) => c.segnata) ?? cartelle.find((c) => perNome.test(c.nome)))?.nome;
}

/** Copia in «Inviati» le email partite davvero, dalla piu' vecchia, una volta sola. */
export async function copiaInviate(env, apri = connect) {
  if (!configurata(env)) return 'casella non configurata';
  const [data, id] = ((await impostazione(env, 'copiate')) ?? '|').split('|');
  // Quelle dell'ultimo minuto aspettano il giro dopo: potrebbero essere ancora in scrittura
  const { results: nuove } = await env.DB.prepare(
    `SELECT id, mittente, destinatario, oggetto, corpo, messageId, inReplyTo, dataIl FROM Messaggio
     WHERE direzione='USCITA' AND corpo NOT LIKE '[SIMULATO%' AND dataIl < ?3 AND (dataIl > ?1 OR (dataIl = ?1 AND id > ?2))
     ORDER BY dataIl, id LIMIT ${COPIE_PER_GIRO}`,
  ).bind(data, id, new Date(Date.now() - 60_000).toISOString()).all();
  if (!nuove.length) return 'nessuna copia da fare';

  return conCasella(env, apri, async (imap) => {
    const cartella = cartellaInviati(await imap.comando('LIST "" "*"'));
    if (!cartella) throw new Error('non trovo la cartella degli inviati');
    await imap.comando(`EXAMINE ${cartella}`);
    let fatte = 0;
    for (const m of nuove) {
      const email = comeEmail(m);
      const suo = campo(email, 'Message-ID');
      // Se un giro si e' interrotto a meta', la copia potrebbe esserci gia'
      const trovate = await imap.comando(`UID SEARCH HEADER Message-ID ${tra(suo)}`);
      if (!trovate.some((r) => /^\* SEARCH .*\d/.test(r.testo))) {
        const [, g, mese, a, ora] = new Date(m.dataIl).toUTCString().match(/, (\d+) (\w+) (\d+) ([\d:]+)/);
        await imap.aggiungi(cartella, email, `${g}-${mese}-${a} ${ora} +0000`);
        fatte++;
      }
      await impostazione(env, 'copiate', `${m.dataIl}|${m.id}`);
    }
    return `${fatte} copie in «Inviati»`;
  });
}
