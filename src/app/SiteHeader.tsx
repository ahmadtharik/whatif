import Link from 'next/link';
import { LINKS } from './links';

/** The name, what it does, and the way between the two pages. */
export function SiteHeader({ page }: { page: 'demo' | 'accuracy' }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-4">
      <p className="flex flex-wrap items-baseline gap-x-4">
        <strong className="text-2xl font-bold tracking-tight">WhatIf</strong>
        <span className="text-base text-mute">Claude reads the question. Tested code does the math.</span>
      </p>
      <nav aria-label="Site" className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link
          href={page === 'demo' ? '/accuracy' : '/'}
          className="rounded border-2 border-ink px-3.5 py-1.5 font-semibold no-underline transition-colors hover:bg-ink hover:text-ground"
        >
          {page === 'demo' ? 'Accuracy' : 'Back to the demo'}
        </Link>
        <a href={LINKS.video}>Video</a>
        <a href={LINKS.code}>Code on GitHub</a>
      </nav>
    </header>
  );
}
