import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const core = path.resolve(import.meta.dirname, '../core');

/** `src/core/` may only import its own files, so it can move into the Investment Planner. */
function outsideImports(file: string, source: string): string[] {
  return ts
    .preProcessFile(source, true, true)
    .importedFiles.map((entry) => entry.fileName)
    .filter((name) => {
      const fromCore = path.relative(core, path.resolve(path.dirname(file), name));
      return !name.startsWith('.') || fromCore.startsWith('..');
    });
}

it('src/core imports nothing outside itself', () => {
  const files = fs.readdirSync(core, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name));
  expect(files.length).toBeGreaterThan(0);
  const problems = files.flatMap((name) => {
    const file = path.join(core, name);
    return outsideImports(file, fs.readFileSync(file, 'utf8')).map((found) => `${name}: ${found}`);
  });
  expect(problems).toEqual([]);
});

it('catches every kind of outside import', () => {
  const source = `
    import type { Snapshot } from './types';
    import { useState } from 'react';
    import type { Metadata } from 'next';
    export { sam } from '../snapshot/sam';
    const later = import('@/agent/model');
    const old = require('node:fs');
  `;
  expect(outsideImports(path.join(core, 'example.ts'), source).sort()).toEqual(
    ['../snapshot/sam', '@/agent/model', 'next', 'node:fs', 'react'].sort(),
  );
});
