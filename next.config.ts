import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Without this, Next.js can pick a parent folder that has its own lockfile, as in Foreman's worktrees.
  turbopack: { root: import.meta.dirname },
};

export default nextConfig;
