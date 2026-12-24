import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { taskText } from './lw-write-helpers.js';
import {
  DECISION_IDS,
  bothLayouts,
  decide,
  folderTask,
  listed,
  mainDetails,
  newTask,
  show,
} from './task-folder-fixtures.js';
import { lw } from './lw-save-helpers.js';

type Call = [name: string, args: string[], input?: string];

/** Runs the call on both layouts of one task, expects the same result, and returns the two repositories. */
function sameResult(code: number, args: string[], input = ''): [folder: string, oneFile: string] {
  const [folder, oneFile] = bothLayouts();
  const result = runLw(folder, args, input);
  expect(result.code, result.stderr).toBe(code);
  expect(result).toEqual(runLw(oneFile, args, input));
  return [folder, oneFile];
}

describe('a task with a folder gives the same output as one file', () => {
  it.each<Call>([
    ['show of a decision with a reason and a rejected option', ['show', 'D2']],
    ['show of a replaced decision', ['show', 'D1']],
    ['show of several entries', ['show', 'D3', 'D1', 'AC1', 'S1', 'D5']],
    ['edit of the text', ['edit', 'D2'], 'reworded-choice\n'],
    ['edit of the tag', ['edit', 'D2', '--tag', 'overridden']],
    ['edit of the sub-lines', ['edit', 'D2', '--sub-lines'], 'reason: other-reason\n'],
    ['edit that removes the sub-lines', ['edit', 'D4', '--sub-lines']],
    ['edit of the slice', ['edit', 'D4', '--slice', 'S2']],
    ['edit that replaces another decision', ['edit', 'D6', '--replaces', 'D2']],
    ['edit that replaces a different decision than before', ['edit', 'D3', '--replaces', 'D2']],
    ['mark of a work item', ['mark', 'W1', 'done']],
    ['mark of a slice', ['mark', 'S1', 'tested']],
    ['a new decision that replaces one', ['add', 'decision', '--tag', 'asked', '--replaces', 'D2'], 'newest\n'],
  ])('for %s', (_name, args, input) => {
    const [folder, oneFile] = sameResult(0, args, input);
    const ids = [...DECISION_IDS, 'S1', 'S2'];
    expect(show(folder, ...ids)).toBe(show(oneFile, ...ids));
    expect(mainDetails(folder)).toEqual([]);
  });

  it.each<Call>([
    ['show of an unknown decision', ['show', 'D1', 'D9']],
    ['edit of a replaced decision', ['edit', 'D1'], 'reworded-choice\n'],
    ['edit that replaces an already replaced decision', ['edit', 'D6', '--replaces', 'D1']],
    ['edit of an unknown decision', ['edit', 'D9'], 'reworded-choice\n'],
    ['mark of a replaced decision', ['mark', 'D1', 'done']],
    [
      'a new decision for an already replaced one',
      ['add', 'decision', '--tag', 'asked', '--replaces', 'D1'],
      'newest\n',
    ],
    ['a new decision for an unknown one', ['add', 'decision', '--tag', 'asked', '--replaces', 'D9'], 'newest\n'],
  ])('when it refuses %s', (_name, args, input) => {
    sameResult(1, args, input);
  });
});

it('show prints the reasons of a decision whose main line has none', () => {
  expect(show(folderTask(), 'D2').trimEnd().split('\n').slice(1)).toEqual([
    '  - reason: kept-reason',
    '  - rejected: kept-option, because it is slow',
  ]);
});

it('a new decision does not get the id of a newer one that is only in the folder', () => {
  const repo = newTask();
  for (const text of ['first choice\n', 'second choice\n']) decide(repo, text);
  lw(repo, ['edit', 'D1', '--replaces', 'D2'], '');
  expect(listed(taskText(repo), 'D2')).toEqual([]);
  expect(decide(repo, 'third choice\n')).toBe('D3');
  expect(show(repo, 'D2')).toContain('~~second choice~~');
});
