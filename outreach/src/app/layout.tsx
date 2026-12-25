import './globals.css';
import localFont from 'next/font/local';
import type { Metadata, Viewport } from 'next';
import { Sfondo } from '@/componenti/Sfondo';
import { Nav } from '@/componenti/Nav';

const syne = localFont({ src: './marchio/syne.woff2', weight: '400 800', variable: '--font-syne' });
const grotesk = localFont({ src: './marchio/space-grotesk.woff2', weight: '300 700', variable: '--font-grotesk' });

export const metadata: Metadata = {
  title: 'Astra Outreach',
  description: 'Strumento interno: ricerca lead, email su misura, gestione risposte e call.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: '#07060f',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className={`${syne.variable} ${grotesk.variable}`}>
      <body>
        <Nav />
        <main className="contenuto">{children}</main>
        <Sfondo />
      </body>
    </html>
  );
}
