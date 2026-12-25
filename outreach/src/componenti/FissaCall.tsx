import { fissaCall } from '@/app/azioni';
import type { Fascia } from '@/lib/tipi';
import { dataLeggibile, orariProposti } from '@/lib/util';

/** Valore per <input type="datetime-local">, in ora locale. */
function perInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Fissa una call: gli orari proposti dal cliente, oppure uno a scelta. */
export function FissaCall({ leadId, fasce }: { leadId: string; fasce: Fascia[] }) {
  const proposte = orariProposti(fasce);
  return (
    <details className="piega">
      <summary>
        Fissa una call
        {proposte.length > 0 && <span className="tenue">ha dato degli orari</span>}
      </summary>
      <div className="pila">
        {proposte.length > 0 && (
          <div className="tasti">
            {proposte.map((d) => (
              <form action={fissaCall} key={d.toISOString()}>
                <input type="hidden" name="leadId" value={leadId} />
                <input type="hidden" name="inizio" value={perInput(d)} />
                <button className="btn piccolo" type="submit">
                  {dataLeggibile(d)}
                </button>
              </form>
            ))}
          </div>
        )}
        <form action={fissaCall} className="pila">
          <input type="hidden" name="leadId" value={leadId} />
          <div className="riga-campi">
            <div className="campo">
              <label htmlFor={`quando-${leadId}`}>Giorno e ora</label>
              <input id={`quando-${leadId}`} type="datetime-local" name="inizio" required />
            </div>
            <div className="campo">
              <label htmlFor={`meet-${leadId}`}>Link Meet, se ce l’hai</label>
              <input id={`meet-${leadId}`} name="meetUrl" placeholder="https://meet.google.com/…" />
            </div>
          </div>
          <div>
            <button className="btn" type="submit">
              Fissa la call
            </button>
          </div>
        </form>
      </div>
    </details>
  );
}
