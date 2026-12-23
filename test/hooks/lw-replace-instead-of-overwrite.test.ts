import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lw } from './lw-save-helpers.js';
import { layoutTask, refused, taskText, write } from './lw-write-helpers.js';
import { returnToPlan } from './replaced-entry-fixtures.js';
import { slicedTask } from './work-items-fixtures.js';

const ENTRIES = [
  ['W1', 'work-item'],
  ['W2', 'work-item'],
  ['D1', 'decision'],
  ['AC1', 'ac'],
] as const;

const inFirstPlan = () =>
  slicedTask([
    ['- S1 ⬜ [todo] first — AC1', '- W1 ✅ done item', '- W2 ⬜ open item'],
    ['- S2 ⬜ [todo] second — AC1'],
  ]).repo;

function inPlanAgain(): string {
  const repo = inFirstPlan();
  returnToPlan(repo);
  return repo;
}

const replacingCommand = (type: string) => new RegExp(`add ${type}\\b.*--replaces`, 's');

describe('on a return to Plan', () => {
  it.each(ENTRIES)('new text for %s is refused and the message names the replacing command', (id, type) => {
    refused(inPlanAgain(), ['edit', id], replacingCommand(type), 'reworded\n');
  });

  it.each([
    ['a tag', ['edit', 'D1', '--tag', 'overridden'], 'decision'],
    ['a test file', ['edit', 'AC1', '--test', 'test/n.test.ts'], 'ac'],
    ['a move to another slice', ['edit', 'W2', '--slice', 'S2'], 'work-item'],
  ])('new text is refused together with %s, which is accepted alone', (_name, args, type) => {
    const repo = inPlanAgain();
    refused(repo, args, replacingCommand(type), 'reworded\n');
    write(repo, args);
  });

  it('a done work item cannot be set back to todo', () => {
    refused(inPlanAgain(), ['mark', 'W1', 'todo'], replacingCommand('work-item'));
  });

  it('a slice line and an entry of another task file are still edited in place', () => {
    const repo = inPlanAgain();
    refused(repo, ['edit', 'D1'], replacingCommand('decision'), 'reworded\n');
    expect(write(repo, ['edit', 'S1'], 'reworded — AC1\n')).toContain('[todo] reworded — AC1\n');
    const other = 'tasks/other.md';
    writeFileSync(join(repo, '.loopwright', other), layoutTask());
    expect(write(repo, ['edit', 'D1', '--file', other], 'reworded\n', other)).toContain('[asked] reworded\n');
  });
});

describe('an entry added during a return to Plan', () => {
  it.each([
    ['work item', 'work-item', ['--slice', 'S1'], 'W3'],
    ['replacing work item', 'work-item', ['--slice', 'S1', '--replaces', 'W1'], 'W3'],
    ['decision', 'decision', ['--tag', 'asked'], 'D3'],
    ['replacing decision', 'decision', ['--tag', 'asked', '--replaces', 'D1'], 'D3'],
    ['criterion', 'ac', [], 'AC2'],
    ['replacing criterion', 'ac', ['--replaces', 'AC1'], 'AC2'],
  ])('is edited in place until the next Build starts, then replaced like any other: %s', (_name, type, flags, id) => {
    const repo = inPlanAgain();
    write(repo, ['add', type, ...flags], 'add a retry\n');
    const line = () => taskText(repo).match(new RegExp(`^ *- ${id} .*$`, 'm'))![0];
    const added = line();
    write(repo, ['edit', id], 'add a retry with a limit\n');
    expect(line()).toBe(added.replace('add a retry', 'add a retry with a limit'));
    write(repo, ['edit', id], 'add two retries\n');
    expect(line()).toBe(added.replace('add a retry', 'add two retries'));
    returnToPlan(repo);
    refused(repo, ['edit', id], replacingCommand(type), 'add three retries\n');
  });

  it('does not open the entries from before the return for new text', () => {
    const repo = inPlanAgain();
    write(repo, ['add', 'decision', '--tag', 'asked'], 'new choice\n');
    refused(repo, ['edit', 'D1'], replacingCommand('decision'), 'reworded\n');
  });
});

it.each(ENTRIES)('%s is edited in place in the first Plan, in every Build and on a return to Test', (id, type) => {
  const repo = inFirstPlan();
  const edited = (text: string) => expect(write(repo, ['edit', id], `${text}\n`)).toMatch(new RegExp(` ${text}$`, 'm'));
  edited('worded in Plan');
  lw(repo, ['stage', 'build']);
  edited('worded in Build');
  lw(repo, ['reopen', 'plan', 'the plan changed']);
  refused(repo, ['edit', id], replacingCommand(type), 'worded again\n');
  lw(repo, ['stage', 'build']);
  edited('worded in the next Build');
  lw(repo, ['reopen', 'test', 'the tester found a gap']);
  edited('worded in Test');
  expect(taskText(repo)).not.toContain('~~');
});

describe('a replaced entry', () => {
  function inBuildWithReplaced(): string {
    const repo = inPlanAgain();
    write(repo, ['add', 'work-item', '--slice', 'S1', '--replaces', 'W1'], 'new item\n');
    write(repo, ['add', 'decision', '--tag', 'asked', '--replaces', 'D1'], 'new choice\n');
    write(repo, ['add', 'ac', '--replaces', 'AC1'], 'new behavior\n');
    lw(repo, ['stage', 'build']);
    return repo;
  }

  it.each([
    ['W1', ['edit', 'W1'], 'reworded\n'],
    ['W1', ['edit', 'W1', '--slice', 'S2'], ''],
    ['W1', ['mark', 'W1', 'done'], ''],
    ['W1', ['mark', 'W1', 'todo'], ''],
    ['D1', ['edit', 'D1'], 'reworded\n'],
    ['D1', ['edit', 'D1', '--tag', 'overridden'], ''],
    ['D1', ['edit', 'D1', '--sub-lines'], 'rejected: c, because d\n'],
    ['AC1', ['edit', 'AC1'], 'reworded\n'],
    ['AC1', ['edit', 'AC1', '--test', 'test/n.test.ts'], ''],
  ])('%s refuses %j', (id, args, input) => {
    refused(inBuildWithReplaced(), args, new RegExp(`(?=.*\\b${id}\\b).*replaced`, 's'), input);
  });
});
