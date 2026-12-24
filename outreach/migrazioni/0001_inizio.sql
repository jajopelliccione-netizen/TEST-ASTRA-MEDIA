-- CreateTable
CREATE TABLE IF NOT EXISTS "Lead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ragioneSociale" TEXT NOT NULL,
    "settore" TEXT NOT NULL,
    "citta" TEXT NOT NULL,
    "provincia" TEXT,
    "telefono" TEXT,
    "email" TEXT,
    "sitoUrl" TEXT,
    "fonte" TEXT NOT NULL DEFAULT 'MANUALE',
    "fonteUrl" TEXT,
    "tipoSoggetto" TEXT NOT NULL DEFAULT 'SCONOSCIUTO',
    "baseGiuridica" TEXT NOT NULL DEFAULT 'LEGITTIMO_INTERESSE',
    "stato" TEXT NOT NULL DEFAULT 'NUOVO',
    "note" TEXT,
    "creatoIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aggiornatoIl" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AnalisiSito" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "sitoEsiste" BOOLEAN NOT NULL,
    "urlAnalizzato" TEXT,
    "httpsOk" BOOLEAN,
    "mobileOk" BOOLEAN,
    "lcpMs" INTEGER,
    "pesoKb" INTEGER,
    "punteggio" INTEGER,
    "problemi" TEXT NOT NULL DEFAULT '[]',
    "riassuntoAttivita" TEXT,
    "riassuntoSito" TEXT,
    "titoloSito" TEXT,
    "eseguitaIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnalisiSito_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "BozzaEmail" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "versione" INTEGER NOT NULL DEFAULT 1,
    "oggetto" TEXT NOT NULL,
    "corpo" TEXT NOT NULL,
    "modelloLlm" TEXT,
    "stato" TEXT NOT NULL DEFAULT 'DA_APPROVARE',
    "motivoRifiuto" TEXT,
    "creataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decisaIl" DATETIME,
    CONSTRAINT "BozzaEmail_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Messaggio" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "direzione" TEXT NOT NULL,
    "messageId" TEXT,
    "inReplyTo" TEXT,
    "mittente" TEXT NOT NULL,
    "destinatario" TEXT NOT NULL,
    "oggetto" TEXT NOT NULL,
    "corpo" TEXT NOT NULL,
    "bozzaId" TEXT,
    "dataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Messaggio_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Messaggio_bozzaId_fkey" FOREIGN KEY ("bozzaId") REFERENCES "BozzaEmail" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Estrazione" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "messaggioId" TEXT NOT NULL,
    "interesse" TEXT NOT NULL,
    "riassunto" TEXT NOT NULL,
    "telefono" TEXT,
    "disponibilita" TEXT NOT NULL DEFAULT '[]',
    "domande" TEXT NOT NULL DEFAULT '[]',
    "richiedeAttenzione" BOOLEAN NOT NULL DEFAULT false,
    "motivoAttenzione" TEXT,
    "modelloLlm" TEXT,
    "creataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Estrazione_messaggioId_fkey" FOREIGN KEY ("messaggioId") REFERENCES "Messaggio" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Call" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "inizio" DATETIME NOT NULL,
    "durataMin" INTEGER NOT NULL DEFAULT 30,
    "meetUrl" TEXT,
    "stato" TEXT NOT NULL DEFAULT 'DA_CONFERMARE',
    "creataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Call_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Soppressione" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "note" TEXT,
    "creataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "EventoLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT,
    "tipo" TEXT NOT NULL,
    "dettaglio" TEXT,
    "creatoIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventoLog_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_stato_idx" ON "Lead"("stato");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_citta_idx" ON "Lead"("citta");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lead_settore_idx" ON "Lead"("settore");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AnalisiSito_leadId_key" ON "AnalisiSito"("leadId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BozzaEmail_stato_idx" ON "BozzaEmail"("stato");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Messaggio_messageId_key" ON "Messaggio"("messageId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Messaggio_leadId_dataIl_idx" ON "Messaggio"("leadId", "dataIl");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Estrazione_messaggioId_key" ON "Estrazione"("messaggioId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Call_inizio_idx" ON "Call"("inizio");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Soppressione_email_key" ON "Soppressione"("email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EventoLog_creatoIl_idx" ON "EventoLog"("creatoIl");

