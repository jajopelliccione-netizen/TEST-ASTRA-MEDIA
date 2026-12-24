import { cache } from 'react';
import { PrismaClient } from '@prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';
import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * Collegamento al database D1 di Cloudflare.
 *
 * Il client si crea a ogni richiesta e non una volta sola: su Cloudflare una
 * connessione aperta in una richiesta non puo' essere usata da un'altra.
 */
const client = cache(() => {
  const { DB } = getCloudflareContext().env as unknown as {
    DB: ConstructorParameters<typeof PrismaD1>[0];
  };
  return new PrismaClient({ adapter: new PrismaD1(DB) });
});

export const db = new Proxy({} as PrismaClient, {
  get: (_vuoto, campo) => Reflect.get(client(), campo),
});
