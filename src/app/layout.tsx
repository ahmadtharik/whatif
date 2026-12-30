import type { Metadata, Viewport } from 'next';
import { DM_Mono, Urbanist } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// Downloaded when the site is built and served from it, so a visitor's browser asks no other site.
const urbanist = Urbanist({ subsets: ['latin'], variable: '--font-urbanist' });
const dmMono = DM_Mono({ subsets: ['latin'], weight: '400', variable: '--font-dm-mono' });

const title = 'WhatIf';
const description = 'Ask a money question in plain English and get real numbers, with a chart. Tested code does the math.';

/** The picture for shared links is `opengraph-image.png`. */
export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: 'website' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#101314' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${urbanist.variable} ${dmMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
