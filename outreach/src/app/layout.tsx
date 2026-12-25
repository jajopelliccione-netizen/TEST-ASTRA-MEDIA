import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Sfondo } from '@/componenti/Sfondo';
import { Nav } from '@/componenti/Nav';

export const metadata: Metadata = {
  title: 'Astra Outreach',
  description: 'Strumento interno: ricerca lead, email su misura, gestione risposte e call.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f4f7' },
    { media: '(prefers-color-scheme: dark)', color: '#0c0c0f' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>
        <Nav />
        <main className="contenuto">{children}</main>
        <Sfondo />
      </body>
    </html>
  );
}
