import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const src = path.resolve(import.meta.dirname, '..');
const panel = path.join(src, 'panel');
const core = path.join(src, 'core');

const inside = (folder: string, file: string) => !path.relative(folder, file).startsWith('..');
const isPackage = (name: string, pkg: string) => name === pkg || name.startsWith(`${pkg}/`);

/** `src/panel/` may only import its own files, `src/core/`, React and Recharts. */
function forbiddenImports(file: string, source: string): string[] {
  return ts
    .preProcessFile(source, true, true)
    .importedFiles.map((entry) => entry.fileName)
    .filter((name) => {
      if (isPackage(name, 'react') || isPackage(name, 'recharts')) return false;
      if (name.startsWith('@/')) return !inside(core, path.join(src, name.slice(2)));
      if (name.startsWith('.')) {
        const target = path.resolve(path.dirname(file), name);
        return !inside(panel, target) && !inside(core, target);
      }
      return true;
    });
}

it('src/panel imports only its own files, src/core, React and Recharts', () => {
  const files = fs.readdirSync(panel, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name));
  expect(files.length).toBeGreaterThan(0);
  const problems = files.flatMap((name) => {
    const file = path.join(panel, name);
    return forbiddenImports(file, fs.readFileSync(file, 'utf8')).map((found) => `${name}: ${found}`);
  });
  expect(problems).toEqual([]);
});

it('allows its own files, src/core, React and Recharts, and catches everything else', () => {
  const source = `
    import type { Question } from './types.ts';
    import { compare } from '../core/compare.ts';
    import type { Query } from '@/core/types';
    import { useState } from 'react';
    import { jsx } from 'react/jsx-runtime';
    import { LineChart } from 'recharts';
    import Link from 'next/link';
    import { createRoot } from 'react-dom/client';
    export { sam } from '../snapshot/sam.ts';
    const later = import('@/agent/model');
    const old = require('node:fs');
    import '../core-extra/thing';
  `;
  expect(forbiddenImports(path.join(panel, 'example.ts'), source).sort()).toEqual(
    ['../core-extra/thing', '../snapshot/sam.ts', '@/agent/model', 'next/link', 'node:fs', 'react-dom/client'].sort(),
  );
});
