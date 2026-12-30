import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

const title = 'WhatIf';
const description = 'Ask a money question in plain English and get real numbers, with a chart. Tested code does the math.';

/** The picture for shared links is `opengraph-image.png`. */
export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: 'website' },
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
