import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { git, makeBareRepo } from './helpers.js';

const { fingerprint } = await import(pathToFileURL(resolve(__dirname, '../../content/hooks/lib.mjs')).href);

export const allowFile = (cwd: string, args: string[]) => git(cwd, ['-c', 'protocol.file.allow=always', ...args]);
export const addSubmodule = (parent: string, source: string, name: string) =>
  allowFile(parent, ['submodule', 'add', '-q', source, name]);
export const commitAll = (cwd: string, message: string) => {
  git(cwd, ['add', '-A']);
  git(cwd, ['commit', '-q', '-m', message]);
};
export const fp = (repo: string, base: string) => fingerprint(repo, base) as string;

/** Writes `contents` one after another into `file` and returns every fingerprint seen, starting with the one before any write. */
export function fingerprintsAfterEdits(repo: string, base: string, file: string, contents: string[]): string[] {
  const seen = [fp(repo, base)];
  for (const text of contents) {
    writeFileSync(join(repo, file), text);
    seen.push(fp(repo, base));
  }
  return seen;
}

export const allDistinct = (values: string[]) => expect(new Set(values).size).toBe(values.length);

/** A parent repo whose base commit already holds a submodule `sub`; returns the parent and that base commit. */
export function parentWithSubmodule(source = makeBareRepo()) {
  const parent = makeBareRepo();
  addSubmodule(parent, source, 'sub');
  commitAll(parent, 'add sub');
  return { parent, base: git(parent, ['rev-parse', 'HEAD']) };
}
