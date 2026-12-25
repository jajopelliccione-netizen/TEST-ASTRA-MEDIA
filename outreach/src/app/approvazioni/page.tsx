import { db } from '@/lib/db';
import { leggiJson } from '@/lib/util';
import { ChiediAdattamento } from '@/componenti/Sfondo';
import { ProvaVera } from '@/componenti/ProvaVera';
import { ListaSchede } from '@/componenti/ListaSchede';
import type { DatiScheda } from '@/componenti/SchedaInvio';
import { serveAdattare } from '@/worker/adatta';
import { motiviPerNonInviare, inviateOggi } from '@/worker/invio';

export const dynamic = 'force-dynamic';

/** Poche per volta: il server gratuito ha poco tempo per disegnare la pagina. */
const PER_PAGINA = 5;

export default async function DaInviare() {
  const dove = { stato: 'DA_APPROVARE' };
  const [bozze, inTutto, partiteOggi, serve] = await Promise.all([
    db.bozzaEmail.findMany({
      where: dove,
      orderBy: { creataIl: 'asc' },
      take: PER_PAGINA,
      include: { lead: { include: { analisi: true } } },
    }),
    db.bozzaEmail.count({ where: dove }),
    inviateOggi(),
    serveAdattare(),
  ]);

  // Una lettura sola per tutte le schede. L'elenco del sito si riallinea al
  // momento dell'invio, che e' quando conta.
  const email = bozze.map((b) => b.lead.email?.toLowerCase()).filter((e): e is string => Boolean(e));
  const soppressi = new Map(
    (await db.soppressione.findMany({ where: { email: { in: email } } })).map((s) => [s.email, s.motivo]),
  );
  const contesto = { soppressi, giaOggi: partiteOggi };

  // I motivi di blocco si calcolano qui, una volta: cosi' il tasto arriva gia'
  // spento e con la spiegazione, invece di fallire dopo il click.
  const schede: DatiScheda[] = await Promise.all(
    bozze.map(async (b) => ({
      bozzaId: b.id,
      leadId: b.leadId,
      ragioneSociale: b.lead.ragioneSociale,
      settore: b.lead.settore,
      citta: b.lead.citta,
      email: b.lead.email,
      riassuntoAttivita: b.lead.analisi?.riassuntoAttivita ?? null,
      riassuntoSito: b.lead.analisi?.riassuntoSito ?? null,
      punteggio: b.lead.analisi?.punteggio ?? null,
      sitoEsiste: b.lead.analisi?.sitoEsiste ?? null,
      urlSito: b.lead.analisi?.urlAnalizzato ?? null,
      problemi: leggiJson<string[]>(b.lead.analisi?.problemi, []),
      oggetto: b.oggetto,
      corpo: b.corpo,
      bloccanti: await motiviPerNonInviare(b.lead.email, b.corpo, { allinea: false, contesto }),
    })),
  );

  const tetto = Number(process.env.INVII_MAX_GIORNO) || 25;
  const invioVero = String(process.env.INVIO_ATTIVO).toLowerCase() === 'true';

  return (
    <>
      <header className="testata">
        <h1>Da inviare</h1>
        <p className="sottotitolo">
          Approva, e da lì scrive e risponde lui. Oggi partite {partiteOggi} su {tetto}.
        </p>
      </header>

      <ChiediAdattamento serve={serve} />

      <div className="pila">
        {!invioVero && (
          <div className="avviso">
            <strong>Invio vero spento.</strong> Le aziende non ricevono niente.
          </div>
        )}
        {!invioVero && schede.length > 0 && (
          <ProvaVera bozze={schede.map((d) => ({ id: d.bozzaId, nome: d.ragioneSociale }))} />
        )}

        {schede.length === 0 ? (
          <div className="riquadro">
            <div className="vuoto">
              <strong>Tutto fatto</strong>
              Le prossime attività arrivano da sole.
            </div>
          </div>
        ) : (
          <ListaSchede schede={schede} altre={inTutto - schede.length} />
        )}
        {inTutto > schede.length && (
          <p className="tenue" style={{ textAlign: 'center' }}>
            Altre {inTutto - schede.length} dopo queste
          </p>
        )}
      </div>
    </>
  );
}
