import { describe, expect, it } from 'vitest';
import { refused, sectionOf, write, writerTask } from './lw-write-helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'after R1');

const ADD = ['add', 'decision', '--tag', 'asked'];
const REJECTED = '  - rejected: x, because y';

/** The decision's own line, then its sub-lines sorted: their order is not fixed. */
function decision(text: string, id: string): string[] {
  const lines = sectionOf(text, 'Decisions')!.split('\n');
  const at = lines.findIndex((l) => l.startsWith(`- ${id} `));
  const next = lines.findIndex((l, i) => i > at && !l.startsWith('  '));
  return [lines[at]!, ...lines.slice(at + 1, next === -1 ? lines.length : next).sort()];
}

const noSlice = (id: string) => new RegExp(`no slice '?${id}|${id} (is )?(not|unknown)`, 'i');
const noDecision = (id: string) => new RegExp(`no decision '?${id}|${id} (is )?(not|unknown)`, 'i');

describe('add decision with a slice and a replaced decision', () => {
  it('writes both as indented lines under the new decision', () => {
    const { repo } = writerTask();
    const text = write(repo, [...ADD, '--slice', 'S2', '--replaces', 'D1'], 'newer choice\n');
    expect(decision(text, 'D5')).toEqual([`- D5 🙋 [asked] ${FROM} newer choice`, '  - replaces: D1', '  - slice: S2']);
  });

  it.each([
    ['--slice', 'S1', '  - slice: S1'],
    ['--replaces', 'D4', '  - replaces: D4'],
  ])('writes only the line for %s when it is the one flag given', (flag, id, line) => {
    const { repo } = writerTask();
    const text = write(repo, [...ADD, flag, id], 'newer choice\n');
    expect(decision(text, 'D5')).toEqual([`- D5 🙋 [asked] ${FROM} newer choice`, line]);
  });

  it('keeps the sub-lines given with the text', () => {
    const { repo } = writerTask();
    const text = write(repo, [...ADD, '--slice', 'S2', '--replaces', 'D1'], 'newer choice\nrejected: x, because y\n');
    expect(decision(text, 'D5')).toEqual([
      `- D5 🙋 [asked] ${FROM} newer choice`,
      REJECTED,
      '  - replaces: D1',
      '  - slice: S2',
    ]);
  });
});

describe('edit a decision slice and replaced decision', () => {
  it('sets both on an existing decision and leaves its text and other sub-lines', () => {
    const { repo } = writerTask();
    const text = write(repo, ['edit', 'D1', '--slice', 'S2', '--replaces', 'D4']);
    expect(decision(text, 'D1')).toEqual(['- D1 🙋 [asked] first', REJECTED, '  - replaces: D4', '  - slice: S2']);
    expect(decision(text, 'D4')).toEqual(['- D4 ☑️ [batch-confirmed] fourth']);
  });

  it('sets one without removing the other', () => {
    const { repo } = writerTask();
    write(repo, ['edit', 'D4', '--slice', 'S1']);
    const text = write(repo, ['edit', 'D4', '--replaces', 'D1']);
    expect(decision(text, 'D4')).toEqual(['- D4 ☑️ [batch-confirmed] fourth', '  - replaces: D1', '  - slice: S1']);
  });

  it('changes the values already set, keeping one line of each', () => {
    const { repo } = writerTask();
    write(repo, ADD, 'another choice\n');
    write(repo, ['edit', 'D4', '--slice', 'S1', '--replaces', 'D1']);
    const text = write(repo, ['edit', 'D4', '--slice', 'S2', '--replaces', 'D5']);
    expect(decision(text, 'D4')).toEqual(['- D4 ☑️ [batch-confirmed] fourth', '  - replaces: D5', '  - slice: S2']);
  });

  it.each([
    ['its text is edited', [], 'reworded\n', '- D1 🙋 [asked] reworded', [REJECTED]],
    ['its tag is changed', ['--tag', 'overridden'], '', '- D1 ✏️ [overridden] first', [REJECTED]],
    [
      'its other sub-lines are replaced',
      ['--sub-lines'],
      'rejected: c, because d\n',
      '- D1 🙋 [asked] first',
      ['  - rejected: c, because d'],
    ],
    ['its other sub-lines are removed', ['--sub-lines'], '', '- D1 🙋 [asked] first', []],
  ])('keeps them when %s', (_name, flags, input, line, others) => {
    const { repo } = writerTask();
    write(repo, ['edit', 'D1', '--slice', 'S2', '--replaces', 'D4']);
    const text = write(repo, ['edit', 'D1', ...flags], input);
    expect(decision(text, 'D1')).toEqual([line, ...others, '  - replaces: D4', '  - slice: S2']);
  });
});

describe('an unknown slice or decision id is refused with nothing written', () => {
  it.each([
    ['an unknown slice', ['--slice', 'S9'], noSlice('S9')],
    ['an unknown decision', ['--replaces', 'D9'], noDecision('D9')],
    ['the id of an assumption as the replaced decision', ['--replaces', 'A1'], noDecision('A1')],
    ['a known slice with an unknown decision', ['--slice', 'S1', '--replaces', 'D9'], noDecision('D9')],
    ['an unknown slice on a call that answers a question', ['--slice', 'S9', '--resolves', 'Which cache?'], /S9/],
  ])('when adding with %s', (_name, flags, message) => {
    const { repo } = writerTask();
    refused(repo, [...ADD, ...flags], message, 'newer choice\n');
  });

  it.each([
    ['an unknown slice', ['--slice', 'S9'], noSlice('S9')],
    ['an unknown decision', ['--replaces', 'D9'], noDecision('D9')],
    ['a known slice with an unknown decision', ['--slice', 'S1', '--replaces', 'D9'], noDecision('D9')],
  ])('when editing with %s', (_name, flags, message) => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'D1', ...flags], message, 'reworded\n');
  });

  it('refuses a slice in a task that has no slices', () => {
    const { repo } = startedTask(layoutTask());
    refused(repo, [...ADD, '--slice', 'S1'], noSlice('S1'), 'newer choice\n');
    refused(repo, ['edit', 'D1', '--slice', 'S1'], noSlice('S1'));
  });
});
