import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { context, contextTask, expectParts } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { sectionOf, taskText, write } from './lw-write-helpers.js';
import { nowOf } from './progress-trail-fixtures.js';
import { expectReplaced, returnToPlan } from './replaced-entry-fixtures.js';
import { progressOf } from './task-file-fixtures.js';
import { flatTask, slicedTask } from './work-items-fixtures.js';

/** Each replaced entry with its old text: work items done, open and of a later slice, a criterion and a decision. */
const REPLACED = {
  W2: 'second-done-item',
  W3: 'second-open-item',
  W4: 'third-open-item',
  AC2: 'second-slice-behavior',
  D2: 'unlabeled-choice',
};
const NEW_TEXTS = ['new-first-item', 'new-second-item', 'new-behavior', 'new-choice'];

/** The large context task after a return to Plan replaced entries of its second and third slice, brought to `stage`. */
function replacedTask(stage: 'test' | 'build' | 'review', whole = false): string {
  const { repo } = contextTask('build', { whole });
  lw(repo, ['reopen', 'plan', 'the plan changed']);
  lw(repo, ['add', 'work-item', '--slice', 'S2', '--replaces', 'W2'], 'new-first-item\n');
  lw(repo, ['add', 'work-item', '--slice', 'S2', '--replaces', 'W3'], 'new-second-item\n');
  lw(repo, ['add', 'work-item', '--slice', 'S3', '--replaces', 'W4'], 'later-slice-item\n');
  lw(repo, ['add', 'ac', '--replaces', 'AC2'], 'new-behavior\n');
  lw(repo, ['add', 'decision', '--tag', 'asked', '--replaces', 'D2'], 'new-choice\n');
  lw(repo, ['set', 'plan', 'confirmed']);
  lw(repo, ['stage', 'test']);
  if (stage === 'test') return repo;
  if (!whole) lw(repo, ['mark', 'S2', 'tested']);
  lw(repo, ['stage', 'build']);
  if (stage === 'review') lw(repo, ['stage', 'review']);
  return repo;
}

describe('replaced entries in the starting context', () => {
  it.each([
    ['main', 'test', false],
    ['main', 'build', false],
    ['tester', 'test', false],
    ['implementer', 'build', false],
    ['reviewer', 'review', false],
    ['main', 'review', true],
    ['implementer', 'build', true],
    ['reviewer', 'review', true],
  ] as const)('of %s in %s (whole branch: %s) are only listed by id as left out', (role, stage, whole) => {
    const out = context(replacedTask(stage, whole), role);
    expectParts(out, NEW_TEXTS, Object.values(REPLACED));
    const left = sectionOf(out, 'Left out')!;
    for (const id of Object.keys(REPLACED)) {
      const listed = lines(left, new RegExp(`\\b${id}\\b`));
      expect(listed, `${id} is listed`).not.toEqual([]);
      expect(listed.join('\n')).not.toMatch(/open work items/);
    }
  });
});

it('show prints replaced entries in full', () => {
  const repo = replacedTask('build');
  const show = (id: string) => lw(repo, ['show', id]).trimEnd().split('\n');
  const [decision, ...options] = show('D2');
  expectReplaced(decision!, 'D2', REPLACED.D2, 'D7');
  expect(options).toEqual(['  - rejected: rejected-option-text, because it is slower']);
  const [criterion, ...subLines] = show('AC2');
  expectReplaced(criterion!, 'AC2', REPLACED.AC2, 'AC5');
  expect(subLines).toEqual(['  - interface: src/two.ts', '  - test: test/two.test.ts']);
  const [item, ...more] = show('W3');
  expectReplaced(item!, 'W3', REPLACED.W3, 'W6');
  expect(more).toEqual([]);
});

describe('the work item count leaves replaced items out', () => {
  const ITEMS = ['- W1 ✅ first', '- W2 ✅ second', '- W3 ⬜ third'];

  function countAfterReplacing(repo: string, ...slice: string[]): string {
    returnToPlan(repo);
    for (const id of ['W1', 'W3']) write(repo, ['add', 'work-item', ...slice, '--replaces', id], 'new version\n');
    lw(repo, ['stage', 'build']);
    return nowOf(progressOf(taskText(repo)));
  }

  it('in a task without slices', () => {
    expect(countAfterReplacing(flatTask(ITEMS).repo)).toContain(' · 1 of 3 work items done');
  });

  it('in the slice being built', () => {
    const { repo } = slicedTask([
      ['- S1 🧪 [tested] first — AC1', ...ITEMS],
      ['- S2 ⬜ [todo] second — AC1', '- W4 ⬜ other'],
    ]);
    expect(countAfterReplacing(repo, '--slice', 'S1')).toContain(' · 1 of 3 work items done in this slice');
  });
});
