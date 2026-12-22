import { readFileSync } from 'node:fs';
import { runLw } from './helpers.js';
import { inBuild, trailSession } from './progress-trail-fixtures.js';
import { DEFAULT_BODY } from './task-file-fixtures.js';

const FOUR_SLICES = `## 🧩 Slices

- S1 ⬜ [todo] first slice — AC1
- S2 ⬜ [todo] second slice — AC1
- S3 ⬜ [todo] third slice — AC1
- S4 ⬜ [todo] fourth slice — AC1
`;

export const fourSliceSession = () => trailSession({ tier: 'large' }, `${DEFAULT_BODY}\n${FOUR_SLICES}`);

type Session = ReturnType<typeof fourSliceSession>;

function takeToReview(s: Session, n: number) {
  inBuild(s, n);
  s.lw('stage', 'review');
}

/** Slice `n` goes through Test, Build and a passing Review, then is marked passed. */
export function passSlice(s: Session, n: number) {
  takeToReview(s, n);
  s.lw('verdict', 'pass', '--round', '1');
  s.lw('mark', `S${n}`, 'passed');
}

/** Slices 1 to `n - 1` passed, slice `n` tested and in Review. */
export function reviewingSlice(s: Session, n: number) {
  for (let i = 1; i < n; i++) passSlice(s, i);
  takeToReview(s, n);
}

/** Every slice passed and the task moved on to Done. */
export function doneSession() {
  const s = fourSliceSession();
  for (const n of [1, 2, 3, 4]) passSlice(s, n);
  s.lw('stage', 'done');
  return s;
}

export const history = (repo: string): Record<string, unknown>[] =>
  JSON.parse(runLw(repo, ['status', '--history']).stdout).history;

export const lastEvent = (repo: string, event: string, detail?: string) =>
  history(repo)
    .filter((e) => e.event === event && (detail === undefined || e.detail === detail))
    .at(-1);

export const marksOf = (file: string): string[] =>
  [...readFileSync(file, 'utf8').matchAll(/^- (S\d+) \S+ \[(\w+)\]/gm)].map((m) => `${m[1]} ${m[2]}`);

export const briefSlice = (repo: string, role: string) => JSON.parse(runLw(repo, ['brief', role]).stdout).slice;
