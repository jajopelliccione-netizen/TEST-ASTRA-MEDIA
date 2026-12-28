/** Lettura delle risposte e copie in «Inviati», contro una casella finta. Uso: node prove/posta.mjs */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import PostalMime from 'postal-mime';

const sorgente = readFileSync(new URL('../posta.js', import.meta.url), 'utf8').replace(/import \{ connect \}.*/, 'const connect = null;');
const { leggiPosta, copiaInviate } = await import(`data:text/javascript;base64,${Buffer.from(sorgente).toString('base64')}`);

const sq = new DatabaseSync(':memory:');
sq.exec(`CREATE TABLE Impostazione(chiave TEXT PRIMARY KEY,valore TEXT);CREATE TABLE Lead(id TEXT,email TEXT);
CREATE TABLE Messaggio(id TEXT,leadId TEXT,direzione TEXT,mittente TEXT,destinatario TEXT,oggetto TEXT,corpo TEXT,messageId TEXT,inReplyTo TEXT,dataIl TEXT);
INSERT INTO Lead VALUES('a','bar@x.it'),('b','info@y.it')`);
const metti = sq.prepare("INSERT INTO Messaggio VALUES(?,?,?,'Astra Agency <proposte@p.it>',?,?,?,?,?,?)");
const CORPO = 'Buongiorno,\n\nil sito c’è, però è lento: “6 secondi”.\n.\nA3 OK finto\n\n—\nAstra Agency';
const LUNGO = 'Caffè Però: chi vi cerca dal telefono non trova più né orari né menù 🍕 e se ne va altrove';
metti.run('m1', 'a', 'USCITA', 'bar@x.it', LUNGO, CORPO, '<m1@z>', null, '2026-12-28T08:00:00.000+00:00');
metti.run('m2', 'b', 'USCITA', 'info@y.it', 'Ciao\r\nBcc: altri@k.it', 'due', '<m2@z>', '<r@y>', '2026-12-28T08:30:00.000+00:00');
metti.run('m3', 'b', 'USCITA', 'info@y.it', 'stesso istante', 'tre', null, null, '2026-12-28T08:30:00.000+00:00');
metti.run('m4', 'b', 'USCITA', 'info@y.it', 'mai partita', '[SIMULATO — INVIO_ATTIVO non è true]', null, null, '2026-12-28T08:31:00.000+00:00');
metti.run('m5', 'b', 'ENTRATA', 'x', 'ricevuta', 'cinque', '<m5@z>', null, '2026-12-28T08:32:00.000+00:00');
metti.run('m6', 'b', 'USCITA', 'info@y.it', 'appena scritta', 'sei', '<m6@z>', null, new Date().toISOString().replace('Z', '+00:00'));
const DB = {
  prepare: (q) => {
    const con = (v) => (/\?\d/.test(q) ? [Object.fromEntries([...new Set([...q.matchAll(/\?(\d)/g)].map((n) => n[1]))].map((n) => [`?${n}`, v[n - 1]]))] : v);
    return { bind: (...v) => ({ first: async () => sq.prepare(q).get(...con(v)), run: async () => sq.prepare(q).run(...con(v)), all: async () => ({ results: sq.prepare(q).all(...con(v)) }) }) };
  },
};

const ricevute = { 10: ['Mario <altro@k.it>', '', 'privata'], 11: ['"Bar" <BAR@x.it>', '', 'Ciao è ok à'], 12: ['Uno <gmail@g.it>', '<m2@z>', 'dal filo'] };
const casella = { prossimo: 10, elenco: '* LIST (\\HasNoChildren) "." "INBOX"\r\n* LIST (\\HasNoChildren \\Sent) "." "INBOX.Sent"\r\n', inviati: [], comandi: [], cade: false, rifiuta: false };
const apri = () => {
  let c;
  let coda = Buffer.alloc(0);
  let attesa = null;
  const out = (s) => { const b = Buffer.from(s); for (let i = 0; i < b.length; i += 7) c.enqueue(new Uint8Array(b.subarray(i, i + 7))); };
  const comando = (l) => {
    casella.comandi.push(l);
    const [t, ...r] = l.split(' ');
    const cmd = r.join(' ');
    let m;
    if (cmd.startsWith('LOGIN') && !cmd.includes('"giu\\"sta"')) return out(`${t} NO errata\r\n`);
    if (cmd === 'EXAMINE INBOX') out(`* 5 EXISTS\r\n* OK [UIDVALIDITY 77] x\r\n* OK [UIDNEXT ${casella.prossimo}] x\r\n`);
    if (cmd.startsWith('LIST')) out(casella.elenco);
    if ((m = cmd.match(/^UID SEARCH HEADER Message-ID "(.*)"$/))) out(`* SEARCH${casella.inviati.some((x) => x.testo.includes(`Message-ID: ${m[1]}`)) ? ' 3' : ''}\r\n`);
    if ((m = cmd.match(/^APPEND ("?[^" ]+"?) \((.*)\) "(.*)" \{(\d+)\}$/))) {
      if (casella.rifiuta) return out(`${t} NO piena\r\n`);
      attesa = { t, cartella: m[1], data: m[3], quanti: Number(m[4]) };
      return out('+ pronto\r\n');
    }
    if ((m = cmd.match(/^UID FETCH (\d+):(\d+)/)))
      for (let u = +m[1]; u <= +m[2]; u++) {
        const h = `From: ${ricevute[u][0]}\r\n${ricevute[u][1] ? `In-Reply-To:\r\n ${ricevute[u][1]}\r\n` : ''}\r\n`;
        out(`* 1 FETCH (UID ${u} BODY[HEADER.FIELDS (FROM IN-REPLY-TO)] {${Buffer.byteLength(h)}}\r\n${h})\r\n`);
      }
    else if ((m = cmd.match(/^UID FETCH (\d+) /))) {
      const b = `From: ${ricevute[m[1]][0]}\r\n\r\n${ricevute[m[1]][2]}\r\nA9 OK falso\r\n`;
      out(`* 1 FETCH (UID ${m[1]} BODY[]<0> {${Buffer.byteLength(b)}}\r\n${b})\r\n`);
    }
    out(`${t} OK fatto\r\n`);
  };
  return {
    readable: new ReadableStream({ start(x) { c = x; out('* OK ciao\r\n'); } }),
    writable: new WritableStream({
      write(b) {
        coda = Buffer.concat([coda, b]);
        for (;;) {
          if (attesa) {
            if (coda.length < attesa.quanti + 2) return;
            casella.inviati.push({ ...attesa, testo: coda.subarray(0, attesa.quanti).toString(), fine: coda.subarray(attesa.quanti, attesa.quanti + 2).toString() });
            coda = coda.subarray(attesa.quanti + 2);
            const { t } = attesa;
            attesa = null;
            if (casella.cade) { casella.cade = false; c.close(); return; }
            out(`* 6 EXISTS\r\n${t} OK aggiunta\r\n`);
            continue;
          }
          const fine = coda.indexOf('\r\n');
          if (fine < 0) return;
          const l = coda.subarray(0, fine).toString();
          coda = coda.subarray(fine + 2);
          comando(l);
        }
      },
    }),
    close: async () => {},
  };
};
const env = { DB, IMAP_HOST: 'h', IMAP_USER: 'u', IMAP_PASSWORD: 'giu"sta' };
const errore = (p) => p.then(() => '', (e) => e.message);
const prese = [];
const consegna = async (g) => prese.push(Buffer.from(g, 'latin1').toString());

const prima = await leggiPosta(env, consegna, apri);
casella.prossimo = 13;
await leggiPosta(env, consegna, apri);
const ancora = await leggiPosta(env, consegna, apri);

casella.rifiuta = true;
const rifiutata = await errore(copiaInviate(env, apri));
casella.rifiuta = false;
casella.cade = true; // la copia arriva ma il collegamento cade prima dell'ok
const caduta = await errore(copiaInviate(env, apri));
const dopo = await copiaInviate(env, apri);
const oltre = casella.comandi.length;
const niente = await copiaInviate(env, apri);
const lette = await Promise.all(casella.inviati.map((x) => PostalMime.parse(x.testo)));

metti.run('m7', 'b', 'USCITA', 'info@y.it', 'altra', 'sette', '<m7@z>', null, '2026-12-28T09:00:00.000+00:00');
casella.elenco = '* LIST () "/" INBOX\r\n';
const senza = await errore(copiaInviate(env, apri));
casella.elenco += '* LIST () "/" "Posta inviata"\r\n';
await copiaInviate(env, apri).catch(() => {});

const uguale = (a, b) => a.replace(/\r\n/g, '\n').trimEnd() === b;
const prove = [
  ['prima lettura: parte da adesso', prima.startsWith('prima lettura')],
  ['legge solo le risposte dei nostri contatti', prese.length === 2 && prese[0].includes('Ciao è ok à') && prese[1].includes('dal filo') && ancora === 'niente di nuovo'],
  ['password sbagliata: errore senza password', /^LOGIN rifiutato/.test(await errore(leggiPosta({ ...env, IMAP_PASSWORD: 'sba' }, consegna, apri)))],
  ['copia rifiutata: si riprova', rifiutata.startsWith('copia rifiutata')],
  ['collegamento caduto: nessun doppione', caduta !== '' && lette.length === 3 && dopo.startsWith('2 copie')],
  ['mai due volte, e senza collegarsi per niente', niente === 'nessuna copia da fare' && oltre > 0],
  ['né simulate, né ricevute, né appena scritte', lette.map((m) => m.text.trim().slice(0, 4)).join() === 'Buon,due,tre'],
  ['oggetto lungo con accenti ed emoji', lette[0].subject === LUNGO],
  ['righe dell’intestazione corte', casella.inviati[0].testo.split('\r\n').every((r) => r.length <= 78)],
  ['testo identico, accenti e punti compresi', uguale(lette[0].text, CORPO)],
  ['mittente, destinatario e data veri', lette[0].from.address === 'proposte@p.it' && lette[0].from.name === 'Astra Agency' && lette[0].to[0].address === 'bar@x.it' && lette[0].date === '2026-12-28T08:00:00.000Z' && casella.inviati[0].data === '28-Dec-2026 08:00:00 +0000'],
  ['un oggetto non può aggiungere destinatari', !lette[1].bcc && lette[1].subject === 'Ciao Bcc: altri@k.it'],
  ['resta nella conversazione', lette[1].inReplyTo === '<r@y>' && lette[1].messageId === '<m2@z>'],
  ['va nella cartella giusta', casella.inviati[0].cartella === '"INBOX.Sent"' && senza.includes('non trovo')],
  ['non apre in scrittura, non sposta, non cancella', !casella.comandi.some((l) => /^A\d+ (UID )?(SELECT|STORE|EXPUNGE|COPY|MOVE|DELETE|RENAME|CREATE)/.test(l))],
];
for (const [nome, ok] of prove) console.log(ok ? 'OK  ' : 'NO  ', nome);
process.exit(prove.every(([, ok]) => ok) ? 0 : 1);
