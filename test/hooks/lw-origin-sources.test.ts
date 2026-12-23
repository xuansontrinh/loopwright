import { describe, expect, it } from 'vitest';
import { write, writerTask } from './lw-write-helpers.js';
import {
  bodyWithLog,
  decisionLine,
  label,
  refusedByEntry,
  sectionLines,
  unreviewedTask,
} from './origin-label-fixtures.js';

const reviewedTask = () =>
  writerTask(
    bodyWithLog(
      '- R1: fail — before the slices',
      '- S1 R1: fail — 1 blocking',
      '- Scope change: siblings included',
      '- S1 R2: pass — 0 blocking',
      '- S2 R1: fail — 1 blocking',
      '- whole R1: fail — 1 blocking',
      '- S2 R2: fail — 1 blocking',
    ),
  ).repo;

describe('add --from', () => {
  it.each(['Reviewer', 'Tester', 'Implementer', 'User', 'Main thread'])('names %s as the source', (name) => {
    expect(decisionLine(reviewedTask(), '--from', name)).toContain(` ${label(name, 'after S2 R2')} the choice`);
    expect(decisionLine(unreviewedTask(), '--from', name)).toContain(` ${label(name, 'first plan')} the choice`);
  });

  it.each([
    ['assumption', ['--tag', 'confirmed'], 'Assumptions'],
    ['ac', [], 'Acceptance criteria'],
    ['slice', [], 'Slices'],
    ['work-item', ['--slice', 'S2'], 'Slices'],
    ['question', [], 'Open questions'],
    ['followup', [], 'Follow-ups'],
  ])('%s takes it too', (type, flags, section) => {
    const repo = reviewedTask();
    write(repo, ['add', type, ...flags, '--from', 'Reviewer'], 'the text\n');
    expect(sectionLines(repo, section).at(-1)).toContain(` ${label('Reviewer', 'after S2 R2')} the text`);
  });

  it.each(['S1 R1', 'S1 R2', 'S2 R1', 'whole R1', 'R1'])('--round names the earlier review %s', (round) => {
    expect(decisionLine(reviewedTask(), '--from', 'Reviewer', '--round', round)).toContain(
      ` ${label('Reviewer', `after ${round}`)} the choice`,
    );
  });
});

describe('add refuses a source it cannot write', () => {
  const add = ['add', 'decision', '--tag', 'asked', '--from'];

  it('an unknown name', () => {
    refusedByEntry(reviewedTask(), [...add, 'Robot'], 'Robot', 'x\n');
  });

  it.each(['S1 R3', 'S3 R1', 'whole R2', 'R2'])('the round %s, which the review log does not hold', (round) => {
    refusedByEntry(reviewedTask(), [...add, 'Reviewer', '--round', round], round, 'x\n');
  });

  it('any round while the review log is empty', () => {
    refusedByEntry(unreviewedTask(), [...add, 'Reviewer', '--round', 'S1 R1'], 'S1 R1', 'x\n');
  });

  it.each(['round', 'finding', 'sibling', 'minor', 'scope-change'])('a source on a %s, which gets no label', (type) => {
    refusedByEntry(reviewedTask(), ['add', type, '--from', 'Reviewer'], `add ${type} does not take --from`, 'x\n');
  });
});
