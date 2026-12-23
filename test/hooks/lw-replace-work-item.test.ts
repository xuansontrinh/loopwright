import { describe, expect, it } from 'vitest';
import { lw } from './lw-save-helpers.js';
import { refused, write } from './lw-write-helpers.js';
import { label, sectionLines } from './origin-label-fixtures.js';
import { expectReplaced, returnToPlan } from './replaced-entry-fixtures.js';
import { flatTask, slicedTask } from './work-items-fixtures.js';

const PLANNED = label('Planner', 'first plan');
const REVIEWED = label('Reviewer', 'after S1 R1');
const NEW = `⬜ ${label('Planner', 'before the first review')} new version [src/n.ts]`;

function slicedInPlan(): string {
  const { repo } = slicedTask([
    [
      '- S1 ⬜ [todo] first — AC1',
      `- W1 ⬜ ${PLANNED} open item [src/a.ts]`,
      `- W2 ✅ ${REVIEWED} done item [src/b.ts]`,
      '- W3 ⬜ unlabelled `x` with $& [src/c.ts]',
    ],
    ['- S2 ⬜ [todo] second — AC1', '- W4 ⬜ other slice'],
  ]);
  returnToPlan(repo);
  return repo;
}

const replace = (repo: string, id: string, ...flags: string[]) =>
  write(repo, ['add', 'work-item', ...flags, '--replaces', id], 'new version [src/n.ts]\n');

describe('add work-item --replaces', () => {
  it.each([
    ['an item that is not done', 'W1', 'open item [src/a.ts]', [PLANNED]],
    ['a done item', 'W2', 'done item [src/b.ts]', [REVIEWED]],
    ['an item without a label', 'W3', 'unlabelled `x` with $& [src/c.ts]', []],
  ])('strikes through %s in place and adds the new one at the end of the slice', (_name, id, text, keeps) => {
    const repo = slicedInPlan();
    const before = sectionLines(repo, 'Slices');
    replace(repo, id, '--slice', 'S1');
    const after = sectionLines(repo, 'Slices');
    const at = before.findIndex((l) => l.startsWith(`  - ${id} `));
    expectReplaced(after[at]!, id, text, 'W5', keeps);
    const expected = [...before.slice(0, 4), `  - W5 ${NEW}`, ...before.slice(4)];
    expected[at] = after[at]!;
    expect(after).toEqual(expected);
  });

  it('works in a task without slices', () => {
    const { repo } = flatTask([`- W1 ✅ ${PLANNED} first`, '- W2 ⬜ second']);
    returnToPlan(repo);
    replace(repo, 'W1');
    const [old, ...rest] = sectionLines(repo, 'Work items');
    expectReplaced(old!, 'W1', 'first', 'W3', [PLANNED]);
    expect(rest).toEqual(['- W2 ⬜ second', `- W3 ${NEW}`]);
  });

  it('works under the Whole branch line', () => {
    const repo = slicedInPlan();
    write(repo, ['add', 'work-item', '--slice', 'whole'], 'whole item\n');
    replace(repo, 'W5', '--slice', 'whole');
    const [heading, old, added] = sectionLines(repo, 'Slices').slice(-3);
    expect(heading).toBe('- Whole branch');
    expectReplaced(old!, 'W5', 'whole item', 'W6');
    expect(added).toBe(`  - W6 ${NEW}`);
  });

  it.each([
    ['the first slice', 'W1', 4],
    ['a later slice', 'W4', 6],
  ])('without a slice adds the new item at the end of the slice of the old one: %s', (_name, id, end) => {
    const repo = slicedInPlan();
    const before = sectionLines(repo, 'Slices');
    replace(repo, id);
    const after = sectionLines(repo, 'Slices');
    expect(after).toHaveLength(before.length + 1);
    expect(after.find((l) => l.startsWith(`  - ${id} `))).toContain('replaced by W5');
    expect(after[end]).toBe(`  - W5 ${NEW}`);
  });

  it('without a slice adds the new item under the Whole branch line when the old one is there', () => {
    const repo = slicedInPlan();
    write(repo, ['add', 'work-item', '--slice', 'whole'], 'whole item\n');
    replace(repo, 'W5');
    expect(sectionLines(repo, 'Slices').at(-1)).toBe(`  - W6 ${NEW}`);
  });

  it('adds the new item to the slice the command names, not the one of the old item', () => {
    const repo = slicedInPlan();
    replace(repo, 'W1', '--slice', 'S2');
    const lines = sectionLines(repo, 'Slices');
    expectReplaced(lines[1]!, 'W1', 'open item [src/a.ts]', 'W5', [PLANNED]);
    expect(lines.slice(-2)).toEqual(['  - W4 ⬜ other slice', `  - W5 ${NEW}`]);
  });

  it('can replace the new item in turn, leaving the first one as it was', () => {
    const repo = slicedInPlan();
    replace(repo, 'W1', '--slice', 'S1');
    const first = sectionLines(repo, 'Slices')[1];
    replace(repo, 'W5', '--slice', 'S1');
    const lines = sectionLines(repo, 'Slices');
    expect(lines[1]).toBe(first);
    expectReplaced(lines[4]!, 'W5', 'new version [src/n.ts]', 'W6');
    expect(lines[5]).toBe(`  - W6 ${NEW}`);
  });

  it('leaves the replaced line alone when the stage changes', () => {
    const repo = slicedInPlan();
    replace(repo, 'W2', '--slice', 'S1');
    const before = sectionLines(repo, 'Slices');
    for (const stage of ['test', 'build', 'review']) lw(repo, ['stage', stage]);
    expect(sectionLines(repo, 'Slices')).toEqual(before);
  });
});

describe('add work-item --replaces is refused with nothing written', () => {
  const ADD = ['add', 'work-item', '--slice', 'S1', '--replaces'];

  it.each(['W9', 'D1'])('for %s, which is no work item of the task', (id) => {
    refused(slicedInPlan(), [...ADD, id], new RegExp(`\\b${id}\\b`), 'new version\n');
  });

  it('for an item that is already replaced', () => {
    const repo = slicedInPlan();
    replace(repo, 'W1', '--slice', 'S1');
    refused(repo, [...ADD, 'W1'], /(?=.*\bW1\b).*replaced/s, 'another version\n');
  });
});
