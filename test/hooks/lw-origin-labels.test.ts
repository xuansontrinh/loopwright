import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lw } from './lw-save-helpers.js';
import {
  TASK,
  TAG_ICONS,
  layoutTask,
  sectionOf,
  startedTask,
  taskText,
  write,
  writerTask,
} from './lw-write-helpers.js';
import { bodyWithLog, decisionLine, label, sectionLines, unreviewedTask } from './origin-label-fixtures.js';
import { flatTask } from './work-items-fixtures.js';

const PLANNED = label('Planner', 'first plan');

describe('a new entry shows its origin after its icon and tag', () => {
  it.each([
    ['decision', ['--tag', 'asked'], 'Decisions', `- D5 ${TAG_ICONS.asked} [asked] ${PLANNED} the text`],
    [
      'assumption',
      ['--tag', 'confirmed'],
      'Assumptions',
      `- A2 ${TAG_ICONS.confirmed} [confirmed] ${PLANNED} the text`,
    ],
    ['ac', [], 'Acceptance criteria', `- AC3 ${PLANNED} the text`],
    ['ac', ['--tag', 'repro'], 'Acceptance criteria', `- AC3 [repro] ${PLANNED} the text`],
    ['slice', [], 'Slices', `- S3 ${TAG_ICONS.todo} [todo] ${PLANNED} the text`],
    ['work-item', ['--slice', 'S2'], 'Slices', `  - W1 ${TAG_ICONS.todo} ${PLANNED} the text`],
    ['question', [], 'Open questions', `- ${PLANNED} the text — pending`],
    ['followup', [], 'Follow-ups', `- ${PLANNED} the text`],
  ])('%s %j', (type, flags, section, expected) => {
    const repo = unreviewedTask();
    write(repo, ['add', type, ...flags], 'the text\n');
    expect(sectionLines(repo, section).at(-1)).toBe(expected);
  });

  it('a work item of a task without slices', () => {
    const { repo } = flatTask();
    write(repo, ['add', 'work-item'], 'the text\n');
    expect(sectionLines(repo, 'Work items')).toEqual([`- W1 ${TAG_ICONS.todo} ${PLANNED} the text`]);
  });

  it('keeps the sub-lines of the entry without a label', () => {
    const repo = unreviewedTask();
    write(repo, ['add', 'decision', '--tag', 'asked', '--slice', 'S2'], 'the text\nrejected: the other, slower\n');
    expect(sectionLines(repo, 'Decisions').slice(-3)).toEqual([
      `- D5 ${TAG_ICONS.asked} [asked] ${PLANNED} the text`,
      '  - rejected: the other, slower',
      '  - slice: S2',
    ]);
  });

  it('a file with plain settings gets the label without icons', () => {
    const { repo } = startedTask(layoutTask({ plainSettings: true, body: '## Decisions\n\n- D1 [asked] old\n' }));
    expect(decisionLine(repo)).toBe(`- D2 [asked] ${PLANNED} the choice`);
  });

  it('a follow-up written by park', () => {
    const repo = unreviewedTask();
    lw(repo, ['stage', 'build']);
    const { stub } = JSON.parse(lw(repo, ['park', 'Cache the thing']));
    expect(sectionLines(repo, 'Follow-ups')).toEqual([
      `- ${label('Main thread', 'first build')} Cache the thing — ${stub}`,
    ]);
  });
});

describe('without a named source', () => {
  it.each([
    ['plan', 'Planner', 'first plan'],
    ['test', 'Main thread', 'first test'],
    ['build', 'Main thread', 'first build'],
  ])('an entry added in the first %s is from %s', (stage, name, point) => {
    const repo = unreviewedTask();
    lw(repo, ['stage', stage]);
    expect(decisionLine(repo)).toContain(` ${label(name, point)} the choice`);
  });

  it.each([
    [
      'a slice',
      [
        ['--scope', 'S1'],
        ['--scope', 'S1'],
        ['--scope', 'S2'],
      ],
      'after S2 R1',
    ],
    [
      'a later round of a slice',
      [
        ['--scope', 'S2'],
        ['--scope', 'S1'],
        ['--scope', 'S2'],
      ],
      'after S2 R2',
    ],
    [
      'the whole branch',
      [
        ['--scope', 'S2'],
        ['--scope', 'S2'],
        ['--scope', 'whole'],
      ],
      'after whole R1',
    ],
    ['a task without slices', [[], []], 'after R2'],
  ])('the point is the last round of the review log: %s', (_name, rounds, point) => {
    const repo = unreviewedTask();
    for (const scope of rounds) write(repo, ['add', 'round', ...scope], 'fail — 1 blocking\n');
    write(repo, ['add', 'finding'], 'src/a.ts:3: fix — real\n');
    expect(decisionLine(repo)).toContain(` ${label('Planner', point)} the choice`);
    lw(repo, ['stage', 'build']);
    expect(decisionLine(repo)).toContain(` ${label('Main thread', point)} the choice`);
  });

  it('after a go-back the point stays the last review round', () => {
    const { repo } = writerTask(bodyWithLog('- S2 R4: fail — 1 blocking'));
    lw(repo, ['stage', 'build']);
    write(repo, ['add', 'scope-change'], 'docs included\n');
    lw(repo, ['reopen', 'plan', 'docs were missing']);
    expect(decisionLine(repo)).toContain(` ${label('Planner', 'after S2 R4')} the choice`);
  });

  it('after a go-back without any review the point is before the first review', () => {
    const repo = unreviewedTask();
    lw(repo, ['stage', 'build']);
    lw(repo, ['reopen', 'plan', 'the build showed a gap']);
    expect(decisionLine(repo)).toContain(` ${label('Planner', 'before the first review')} the choice`);
    lw(repo, ['stage', 'test']);
    expect(decisionLine(repo)).toContain(` ${label('Main thread', 'before the first review')} the choice`);
  });

  it('a file named with --file gives the point from its own stage and review log', () => {
    const repo = unreviewedTask();
    lw(repo, ['stage', 'build']);
    const added = (body: string) => {
      writeFileSync(join(repo, '.loopwright/tasks/other.md'), layoutTask({ settings: { stage: 'plan' }, body }));
      lw(repo, ['add', 'decision', '--tag', 'asked', '--file', 'tasks/other.md'], 'the choice\n');
      return sectionOf(taskText(repo, 'tasks/other.md'), 'Decisions')!;
    };
    const before = taskText(repo, TASK);
    expect(added(bodyWithLog())).toContain(', first plan] the choice');
    expect(added(bodyWithLog('- S1 R3: pass — 0 blocking'))).toContain(', after S1 R3] the choice');
    expect(taskText(repo, TASK)).toBe(before);
  });
});
