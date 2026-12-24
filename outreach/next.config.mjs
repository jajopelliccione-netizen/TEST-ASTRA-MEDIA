import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Prisma sceglie da solo la versione adatta al motore di Cloudflare
  serverExternalPackages: ['@prisma/client', '.prisma/client'],
  // Strumento interno: non deve essere indicizzato ne' raggiungibile da fuori.
  async headers() {
    return [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }];
  },
};
export default nextConfig;

// Con `npm run dev` usa un D1 locale, nella cartella .wrangler
if (process.env.NODE_ENV === 'development') initOpenNextCloudflareForDev();
