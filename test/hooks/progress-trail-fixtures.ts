import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { runLw } from './helpers.js';
import { DEFAULT_BODY, layoutTask, progressOf, startedTask } from './task-file-fixtures.js';

export const SLICES = `## 🧩 Slices

- S1 ⬜ [todo] first slice — AC1
- S2 ⬜ [todo] skills and docs — AC2
`;

/** A started task; `lw` runs a state tool command and returns the progress block lines. */
export function trailSession(settings: Record<string, string | null> = {}, body = DEFAULT_BODY) {
  const { repo, file } = startedTask(layoutTask({ settings, body }));
  const lw = (...args: string[]) => {
    const r = runLw(repo, args);
    expect(r.code, r.stderr).toBe(0);
    return progressOf(readFileSync(file, 'utf8'));
  };
  return { repo, file, lw };
}

export const largeSession = (settings: Record<string, string | null> = {}) =>
  trailSession({ tier: 'large', ...settings }, `${DEFAULT_BODY}\n${SLICES}`);

export const HARD_BREAK = /( {2,}|\\)$/;

export const nowOf = (lines: string[]): string => lines.find((l) => l.includes('Now:'))!.replace(HARD_BREAK, '');

export const sliceLine = (lines: string[], label: string): string => {
  const line = lines.find((l) => l.startsWith(`🧩 **${label}:**`));
  expect(line, `trail line for ${label}`).toBeDefined();
  return line!.replace(HARD_BREAK, '');
};

/** Slice 1 reviewed twice (fail, then pass) and marked passed; slice 2 then starts in Test. */
export function throughSliceOne(lw: (...args: string[]) => string[]) {
  lw('stage', 'test');
  lw('mark', 'S1', 'tested');
  lw('stage', 'build');
  lw('stage', 'review');
  lw('verdict', 'fail', '--round', '1');
  lw('stage', 'build');
  lw('stage', 'review');
  lw('verdict', 'pass', '--round', '2');
  lw('mark', 'S1', 'passed');
  return lw('stage', 'test');
}
