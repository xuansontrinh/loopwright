import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { QUESTION, ask, context, expectParts } from './context-fixtures.js';
import { blockReason } from './helpers.js';
import { finding, lw, nextRound, saveFindings, savingTask } from './lw-save-helpers.js';
import { refused, write, writerTask } from './lw-write-helpers.js';
import { bodyWithLog, logOf, sectionLines, unreviewedTask } from './origin-label-fixtures.js';
import { failedReview, inBuild, nowOf, SLICES, throughSliceOne, trailSession } from './progress-trail-fixtures.js';

const MIXED_LOG = [
  '- R5 S2: fail — 2 blocking',
  '  - U1 src/a.ts:1: fix — one',
  '  - U2 src/a.ts:2: fix — two',
  '- R2 whole: fail — 1 blocking',
  '- S2 R6: fail — 1 blocking',
  '  - U1 src/b.ts:1: fix — three',
  '- whole R3: fail — 1 blocking',
  '  - U3 src/c.ts:1: fix — four',
];
const mixedTask = () => writerTask(bodyWithLog(...MIXED_LOG)).repo;

const addRound = (repo: string, ...scope: string[]) => write(repo, ['add', 'round', ...scope], 'pass — 0 blocking\n');

describe('add round', () => {
  it.each([
    ['S2', '- S2 R1: pass — 0 blocking'],
    ['S1,S2', '- S1,S2 R1: pass — 0 blocking'],
    ['whole', '- whole R1: pass — 0 blocking'],
  ])('writes the scope %s before the round', (scope, expected) => {
    const repo = unreviewedTask();
    addRound(repo, '--scope', scope);
    expect(sectionLines(repo, 'Review log')).toEqual([expected]);
  });

  it('puts findings, siblings and minor findings under the round without a label, and numbers each scope alone', () => {
    const repo = unreviewedTask();
    addRound(repo);
    addRound(repo, '--scope', 'S2');
    write(repo, ['add', 'finding'], 'src/a.ts:1: fix — one\n');
    write(repo, ['add', 'finding'], 'src/a.ts:2: fix — two\n');
    write(repo, ['add', 'sibling'], 'src/b.ts:1 — same pattern\n');
    write(repo, ['add', 'minor'], 'src/b.ts:2 — unlikely\n');
    write(repo, ['add', 'scope-change'], 'docs included\n');
    addRound(repo, '--scope', 'S2');
    expect(sectionLines(repo, 'Review log')).toEqual([
      '- R1: pass — 0 blocking',
      '- S2 R1: pass — 0 blocking',
      '  - U1 src/a.ts:1: fix — one',
      '  - U2 src/a.ts:2: fix — two',
      '  - Sibling src/b.ts:1 — same pattern',
      '  - Minor src/b.ts:2 — unlikely',
      '- Scope change: docs included',
      '- S2 R2: pass — 0 blocking',
    ]);
  });

  it.each([
    ['S2', '- S2 R7: pass — 0 blocking'],
    ['whole', '- whole R4: pass — 0 blocking'],
    ['S1', '- S1 R1: pass — 0 blocking'],
  ])('keeps counting for %s over rounds written either way', (scope, expected) => {
    const repo = mixedTask();
    addRound(repo, '--scope', scope);
    expect(sectionLines(repo, 'Review log')).toEqual([...MIXED_LOG, expected]);
  });

  it('counts on when only the older form is there', () => {
    const { repo } = writerTask(bodyWithLog(...MIXED_LOG.slice(0, 4)));
    addRound(repo, '--scope', 'S2');
    expect(sectionLines(repo, 'Review log').at(-1)).toBe('- S2 R6: pass — 0 blocking');
  });
});

describe('fix round count', () => {
  const session = (...log: string[]) =>
    trailSession(
      { tier: 'large' },
      `${bodyWithLog(...log)}\n`.replace(/## 🧩 Slices[\s\S]*?(?=\n## 🔁)/, () => SLICES),
    );

  it('counts failed rounds named slice first', () => {
    const s = session();
    inBuild(s);
    failedReview(s, 1);
    s.lw('stage', 'build');
    failedReview(s, 2);
    expect(logOf(s.file)).toEqual(['- S1 R1: fail — 1 blocking', '- S1 R2: fail — 1 blocking']);
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 2 of 3');
  });

  it('counts failed rounds written either way together', () => {
    const s = session('- R1 S1: fail — 1 blocking', '- R1 S2: fail — 1 blocking');
    inBuild(s);
    failedReview(s, 2);
    expect(logOf(s.file).at(-1)).toBe('- S1 R2: fail — 1 blocking');
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 2 of 3');
  });

  it('names how many fix rounds the passed slice took', () => {
    const s = session();
    const progress = throughSliceOne(s);
    expect(lw(s.repo, ['log', 'rounds'])).toBe('- S1 R1: fail — 1 blocking\n');
    expect(nowOf(progress)).toMatch(/slice 1 passed after 1 fix round(?!s)/);
  });
});

describe('edit U<k> --round', () => {
  const [oldRound, one, two, oldWhole, newRound, three, newWhole, four] = MIXED_LOG;

  it('moves a finding between rounds named slice first', () => {
    const repo = mixedTask();
    write(repo, ['edit', 'U3', '--round', 'S2 R6']);
    expect(sectionLines(repo, 'Review log')).toEqual([oldRound, one, two, oldWhole, newRound, three, four, newWhole]);
  });

  it('finds an older round by its slice-first name, as the target and as the source', () => {
    const repo = mixedTask();
    write(repo, ['edit', 'U3', '--round', 'S2 R5']);
    write(repo, ['edit', 'U2', '--from', 'S2 R5', '--round', 'S2 R6']);
    expect(sectionLines(repo, 'Review log')).toEqual([oldRound, one, four, oldWhole, newRound, three, two, newWhole]);
  });

  it('names the rounds slice first when it refuses', () => {
    const repo = mixedTask();
    refused(repo, ['edit', 'U3', '--round', 'S2 R9'], /no round S2 R9/);
    refused(repo, ['edit', 'U3', '--round', 'whole R3'], /already in whole R3/);
    refused(repo, ['edit', 'U9', '--round', 'S2 R6'], /U9.*whole R3/);
  });
});

describe('show', () => {
  it('prints a round and its findings whichever way its line is written', () => {
    const repo = mixedTask();
    expect(lw(repo, ['show', 'R6']).trim().split('\n')).toEqual(MIXED_LOG.slice(4, 6));
    expect(lw(repo, ['show', 'R3']).trim().split('\n')).toEqual(MIXED_LOG.slice(6));
    expect(lw(repo, ['show', 'R5']).trim().split('\n')).toEqual(MIXED_LOG.slice(0, 3));
  });
});

describe('saved findings and the starting context', () => {
  const blocking = finding('src/a.ts:3', 'alpha');
  const undecided = finding('src/b.ts:7', 'bravo');

  /** Slice 2 back in Build after a failed review whose undecided finding the user wants fixed. */
  function approvedFinding() {
    const task = savingTask();
    lw(task.repo, ['stage', 'review']);
    saveFindings(task.repo, [blocking], [undecided]);
    nextRound(task.repo);
    lw(task.repo, ['add', 'finding'], `${undecided.location}: fix — the user wants it\n`);
    expect(logOf(task.file)).toContain('- S2 R1: fail — 1 blocking, 0 undecided, 0 dropped — x');
    return task;
  }

  it('gives the implementer an undecided finding the user approved', () => {
    expectParts(context(approvedFinding().repo, 'implementer'), [blocking.proof, undecided.proof]);
  });

  it('finds the approval in a round written the older way', () => {
    const { repo, file } = approvedFinding();
    writeFileSync(file, readFileSync(file, 'utf8').replace('- S2 R1:', '- R1 S2:'));
    expectParts(context(repo, 'implementer'), [blocking.proof, undecided.proof]);
  });

  it('marks saved findings with the round that follows the last one', () => {
    const { repo } = writerTask(bodyWithLog('- S1 R1: pass — 0 blocking', '- S2 R4: fail — 1 blocking'));
    lw(repo, ['mark', 'S2', 'tested']);
    lw(repo, ['stage', 'review']);
    saveFindings(repo, [blocking]);
    expect(lines(context(repo, 'main'), /^## Saved findings/)).toEqual(['## Saved findings (S2, review round 5)']);
  });

  it('lists the rounds of the review log among what it left out', () => {
    const listed = lines(context(mixedTask(), 'main'), '- review rounds:').join();
    for (const id of ['R5', 'R2', 'R6', 'R3']) expect(listed).toMatch(new RegExp(`\\b${id}\\b`));
  });
});

describe('question check', () => {
  const asked = (question: string) => blockReason(ask(mixedTask(), { ...QUESTION, question })) ?? '';

  it('sends back a question that names a round without brackets, whichever way its line is written', () => {
    for (const id of ['R6', 'R3', 'R5']) expect(asked(`Should the problem from ${id} be fixed?`)).toContain(id);
  });

  it('lets the round through in brackets, and an id the task file does not define', () => {
    expect(asked('Should the problem from R6 be fixed?')).toContain('R6');
    expect(asked('Should the problem from the last review (S2 R6) be fixed?')).toBe('');
    expect(asked('Should the R9 adapter be supported?')).toBe('');
  });
});
