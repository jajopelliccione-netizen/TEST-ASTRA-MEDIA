-- Solo indici, per non rileggere tabelle intere a ogni giro. Li crea da solo
-- worker-cf.js: eseguire questo file a mano non serve, ma non fa danni.
CREATE INDEX IF NOT EXISTS "EventoLog_leadId_idx" ON "EventoLog"("leadId");
CREATE INDEX IF NOT EXISTS "EventoLog_tipo_creatoIl_idx" ON "EventoLog"("tipo", "creatoIl");
CREATE INDEX IF NOT EXISTS "BozzaEmail_leadId_idx" ON "BozzaEmail"("leadId");
CREATE INDEX IF NOT EXISTS "BozzaEmail_creataIl_idx" ON "BozzaEmail"("creataIl");
CREATE INDEX IF NOT EXISTS "Messaggio_direzione_dataIl_idx" ON "Messaggio"("direzione", "dataIl");
