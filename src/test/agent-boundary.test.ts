import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const src = path.resolve(import.meta.dirname, '..');
const agent = path.join(src, 'agent');
const FORBIDDEN_FOLDERS = ['panel', 'app'].map((name) => path.join(src, name));
const FORBIDDEN_PACKAGES = ['react', 'react-dom', 'next'];

const inside = (folder: string, file: string) => !path.relative(folder, file).startsWith('..');
const isPackage = (name: string, pkg: string) => name === pkg || name.startsWith(`${pkg}/`);

/** `src/agent/` and `src/evals/` run without a page, so they may not import React, Next.js, `src/panel/` or `src/app/`. */
function forbiddenImports(file: string, source: string): string[] {
  return ts
    .preProcessFile(source, true, true)
    .importedFiles.map((entry) => entry.fileName)
    .filter((name) => {
      if (FORBIDDEN_PACKAGES.some((pkg) => isPackage(name, pkg))) return true;
      let target: string | undefined;
      if (name.startsWith('@/')) target = path.join(src, name.slice(2));
      if (name.startsWith('.')) target = path.resolve(path.dirname(file), name);
      return target !== undefined && FORBIDDEN_FOLDERS.some((folder) => inside(folder, target));
    });
}

it.each(['agent', 'evals'])('src/%s imports no React, Next.js, src/panel or src/app', (folder) => {
  const root = path.join(src, folder);
  const files = fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name));
  expect(files.length).toBeGreaterThan(0);
  const problems = files.flatMap((name) => {
    const file = path.join(root, name);
    return forbiddenImports(file, fs.readFileSync(file, 'utf8')).map((found) => `${name}: ${found}`);
  });
  expect(problems).toEqual([]);
});

it('allows src/core and node modules, and catches every forbidden import', () => {
  const source = `
    import type { QueryError } from '../core/query.ts';
    import { sam } from '@/snapshot/sam';
    import { spawn } from 'node:child_process';
    import { useState } from 'react';
    import { jsx } from 'react/jsx-runtime';
    import { createRoot } from 'react-dom/client';
    import type { Metadata } from 'next';
    import Link from 'next/link';
    export { Panel } from '../panel/Panel';
    const later = import('@/app/page');
    const old = require('@/panel/types');
  `;
  expect(forbiddenImports(path.join(agent, 'example.ts'), source).sort()).toEqual(
    ['../panel/Panel', '@/app/page', '@/panel/types', 'next', 'next/link', 'react', 'react-dom/client', 'react/jsx-runtime'].sort(),
  );
});
