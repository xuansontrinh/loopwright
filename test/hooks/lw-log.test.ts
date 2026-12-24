import { describe, expect, it } from 'vitest';
import { expectParts } from './context-fixtures.js';
import {
  LARGE_BODY,
  bothTasks,
  built,
  passed,
  pickMinor,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
} from './finished-work-fixtures.js';
import { runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { EXTRA, taskRepo } from './refusal-helpers.js';

const LONG = { timeout: 60_000 };

const MINORS = {
  first: 'src/one.ts:9 — first-minor; proof',
  second: 'src/two.ts:5 — second-minor; proof',
  whole: 'src/one.ts:30 — whole-minor; proof',
};

/** Two slices passed, the first one again after a go-back, the whole branch passed and one minor finding picked. */
function reviewedTask(): string {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  built(run, 'S1');
  reviewed(
    run,
    'fail',
    'S1',
    ['finding', 'src/one.ts:3: fix — first-finding'],
    ['sibling', 'src/two.ts:7 — first-sibling'],
    ['minor', MINORS.first],
  );
  run(['stage', 'build']);
  passed(run, 'S1');
  built(run, 'S2');
  passed(run, 'S2', ['sibling', 'src/three.ts:8 — second-sibling'], ['minor', MINORS.second]);
  run(['reopen', 'test', 'one more case', '--slice', 'S1']);
  built(run, 'S1');
  passed(run, 'S1');
  reviewed(run, 'pass', 'whole', ['minor', MINORS.whole]);
  pickMinor(run, MINORS.second);
  return repo;
}

const ROUNDS = [
  '- S1 R1: fail — reviewed',
  '- S1 R2: pass — reviewed',
  '- S2 R1: pass — reviewed',
  '- S1 R3: pass — reviewed',
  '- whole R1: pass — reviewed',
];

const ANSWER = ['- Minor findings answered: 1 to fix', `  - ${MINORS.second}`];

const logLines = (repo: string, ...args: string[]) =>
  lw(repo, ['log', ...args])
    .trimEnd()
    .split('\n');

describe('log of a task whose work is in several files', () => {
  it('prints the whole review log in its original order', LONG, () => {
    const repo = reviewedTask();
    for (const name of ['S1.md', 'S2.md', 'whole-branch.md']) pieceText(repo, name);
    expect(logLines(repo)).toEqual([
      ROUNDS[0],
      '  - U1 src/one.ts:3: fix — first-finding',
      '  - Sibling src/two.ts:7 — first-sibling',
      `  - Minor ${MINORS.first}`,
      ROUNDS[1],
      ROUNDS[2],
      '  - Sibling src/three.ts:8 — second-sibling',
      `  - Minor ${MINORS.second}`,
      '- Back to Test after S2 R1: one more case',
      ROUNDS[3],
      ROUNDS[4],
      `  - Minor ${MINORS.whole}`,
      ...ANSWER,
    ]);
  });

  it('prints only the lines asked for, each finding with its round', LONG, () => {
    const repo = reviewedTask();
    expect(logLines(repo, 'rounds')).toEqual(ROUNDS);
    expect(logLines(repo, 'answer')).toEqual(ANSWER);

    const findings = {
      minor: [
        ['S1 R1', MINORS.first],
        ['S2 R1', MINORS.second],
        ['whole R1', MINORS.whole],
      ],
      sibling: [
        ['S1 R1', 'src/two.ts:7 — first-sibling'],
        ['S2 R1', 'src/three.ts:8 — second-sibling'],
      ],
    };
    for (const [word, expected] of Object.entries(findings)) {
      const printed = logLines(repo, word);
      expect(printed).toHaveLength(expected.length);
      expected.forEach((parts, i) => expectParts(printed[i]!, parts));
    }
  });
});

it('log prints the same for a task in a single file', () => {
  const { folder, run, same } = bothTasks(LARGE_BODY);
  built(run, 'S1');
  reviewed(run, 'fail', 'S1', ['sibling', 'src/two.ts:7 — first-sibling'], ['minor', MINORS.first]);
  run(['stage', 'build']);
  passed(run, 'S1');
  pieceText(folder, 'S1.md');
  for (const args of [[], ['rounds'], ['minor'], ['sibling']])
    same(`log ${args.join(' ')}`, (repo) => lw(repo, ['log', ...args]));
});

describe('log refuses', () => {
  it.each([[[EXTRA]], [['rounds', EXTRA]]])('%j and names the word it does not know', (words) => {
    const r = runLw(taskRepo(), ['log', ...words]);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(new RegExp(`^loopwright: log\\b.*${EXTRA}`));
    expect(r.stdout).toBe('');
  });
});
