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
      modello: b.modelloLlm,
      bloccanti: await motiviPerNonInviare(b.lead.email, b.corpo, { allinea: false, contesto }),
    })),
  );

  const tetto = Number(process.env.INVII_MAX_GIORNO) || 25;
  const invioVero = String(process.env.INVIO_ATTIVO).toLowerCase() === 'true';

  return (
    <>
      <h1>Da inviare</h1>
      <p className="sottotitolo">
        Per ogni attività: cosa fa, com&apos;è messo il sito e l&apos;email già scritta. La approvi e da lì ci
        pensa lui.
      </p>

      {!invioVero && (
        <div className="avviso info">
          <strong>Invio vero spento.</strong> Se premi «Invia subito io» l&apos;azienda risulta contattata ma{' '}
          <strong>non riceve niente</strong>. Per vedere un&apos;email arrivare davvero usa il riquadro qui sotto.
        </div>
      )}

      {!invioVero && schede.length > 0 && (
        <ProvaVera bozze={schede.map((d) => ({ id: d.bozzaId, nome: d.ragioneSociale }))} />
      )}

      <ChiediAdattamento serve={serve} />

      <div className="contatore-invii">
        <span>
          Oggi: <strong>{partiteOggi}</strong> / {tetto}
        </span>
        <div className="barretta">
          <div
            className="riempimento"
            style={{
              width: `${Math.min(100, (partiteOggi / tetto) * 100)}%`,
              background: partiteOggi >= tetto ? 'var(--pink)' : 'var(--green)',
            }}
          />
        </div>
      </div>

      {schede.length === 0 ? (
        <div className="riquadro">
          <div className="vuoto">
            Niente pronto da inviare.
            <br />
            Apri un lead e premi «Analizza e scrivi l&apos;email» per riempire questa coda.
          </div>
        </div>
      ) : (
        <>
          <ListaSchede schede={schede} altre={inTutto - schede.length} />
          {inTutto > schede.length && (
            <p className="secondario" style={{ marginTop: 14 }}>
              Altre {inTutto - schede.length} dopo queste: arrivano da sole man mano che decidi.
            </p>
          )}
        </>
      )}
    </>
  );
}
