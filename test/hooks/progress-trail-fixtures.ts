import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { runLw } from './helpers.js';
import { write } from './lw-write-helpers.js';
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

type Session = ReturnType<typeof largeSession>;

export function inBuild(s: Session, slice = 1) {
  s.lw('stage', 'test');
  s.lw('mark', `S${slice}`, 'tested');
  s.lw('stage', 'build');
}

export function failedReview(s: Session, round: number) {
  s.lw('stage', 'review');
  s.lw('verdict', 'fail', '--round', String(round));
  write(s.repo, ['add', 'round', '--scope', 'S1'], 'fail — 1 blocking\n');
}

/** Slice 1 reviewed twice (fail, then pass) and marked passed; slice 2 then starts in Test. */
export function throughSliceOne(s: Session) {
  inBuild(s);
  failedReview(s, 1);
  s.lw('stage', 'build');
  s.lw('stage', 'review');
  s.lw('verdict', 'pass', '--round', '2');
  s.lw('mark', 'S1', 'passed');
  return s.lw('stage', 'test');
}
