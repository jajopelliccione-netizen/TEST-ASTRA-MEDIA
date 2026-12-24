-- CreateTable
CREATE TABLE IF NOT EXISTS "Memoria" (
    "chiave" TEXT NOT NULL PRIMARY KEY,
    "creataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Correzione" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tipo" TEXT NOT NULL,
    "settore" TEXT NOT NULL,
    "prima" TEXT NOT NULL,
    "dopo" TEXT NOT NULL,
    "creataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Regola" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "testo" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "attiva" BOOLEAN NOT NULL DEFAULT true,
    "annullata" BOOLEAN NOT NULL DEFAULT false,
    "creataIl" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Impostazione" (
    "chiave" TEXT NOT NULL PRIMARY KEY,
    "valore" TEXT NOT NULL
);

