/**
 * Prima di scrivere: quel dominio riceve posta? Ferma i siti scaduti e gli
 * indirizzi scritti male. Non puo' sapere se la singola casella esiste.
 *
 * Chiede il solo dominio al DNS pubblico di Cloudflare, che gia' ci ospita.
 * Se il DNS non risponde non si blocca niente.
 */
type Risposta = { Status: number; Answer?: Array<{ type: number; data: string }> };
const MX = 15;
const A = 1;
const NON_ESISTE = 3;

async function chiediDns(dominio: string, tipo: number): Promise<Risposta> {
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(dominio)}&type=${tipo}`, {
    headers: { accept: 'application/dns-json' },
    signal: AbortSignal.timeout(4_000),
  });
  if (!r.ok) throw new Error(`DNS ${r.status}`);
  return (await r.json()) as Risposta;
}

export async function dominioRicevePosta(email: string, chiedi = chiediDns): Promise<boolean> {
  const dominio = email.split('@').pop()!.toLowerCase();
  try {
    const mx = await chiedi(dominio, MX);
    if (mx.Status === NON_ESISTE) return false;
    if (mx.Status !== 0) return true;
    const server = (mx.Answer ?? []).filter((a) => a.type === MX);
    // «0 .» vuol dire «qui non si riceve posta»
    if (server.length) return server.some((a) => !/^\d+\s+\.$/.test(a.data.trim()));
    // Senza MX la posta va al server del sito, se c'e'
    const a = await chiedi(dominio, A);
    return a.Status !== 0 || (a.Answer ?? []).some((x) => x.type === A);
  } catch {
    return true;
  }
}
