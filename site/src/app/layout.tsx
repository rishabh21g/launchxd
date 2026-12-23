import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Rethink_Sans } from 'next/font/google';
import { SITE } from '@/lib/site';
import './globals.css';

const rethink = Rethink_Sans({ subsets: ['latin'], variable: '--font-rethink' });
const geist = Geist({ subsets: ['latin'], variable: '--font-geist' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

const image = { url: '/og.png', width: 1200, height: 630, alt: 'LaunchXd: Launch films made by agents, changed by you, above a frame from the LaunchXd trailer' };

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: '%s · LaunchXd' },
  description: SITE.description,
  alternates: { canonical: '/' },
  icons: { icon: { url: '/mark-light.svg', type: 'image/svg+xml' } },
  openGraph: { type: 'website', siteName: 'LaunchXd', url: '/', title: SITE.title, description: SITE.short, images: [image] },
  twitter: { card: 'summary_large_image', images: [image] },
};
export const viewport: Viewport = { themeColor: '#FF5B2E' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${rethink.variable} ${geist.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
