import { dirname, posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { expectParts } from './context-fixtures.js';
import { makeRepo } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { TASK, sectionOf, taskText } from './lw-write-helpers.js';
import { expectReplaced } from './replaced-entry-fixtures.js';
import { DETAILS, PLANNED, decide, folderOf, listed, mainDetails, newTask } from './task-folder-fixtures.js';

/** The files the Markdown links of `task` lead to, as paths from .loopwright/. */
const linkedFrom = (task: string, text: string): string[] =>
  [...text.matchAll(/\]\(<?([^\s>]+?)>?\)(?=\s|$|[.,;])/gm)].map((m) =>
    posix.join(dirname(task), decodeURIComponent(m[1]!)),
  );

const STARTS: [string, (repo: string) => string][] = [
  ['a task path', (repo) => lw(repo, ['start', TASK], 'Add a widget\n')],
  ['a title alone', (repo) => lw(repo, ['start'], 'Add a widget\n')],
  ['a proposed stub', (repo) => lw(repo, ['start', JSON.parse(lw(repo, ['park', 'Add a widget'])).stub])],
];

describe('a decision of a new task', () => {
  it.each(STARTS)('started from %s is one line there, with its sub-lines in the linked decisions.md', (_, start) => {
    const repo = makeRepo();
    const task: string = JSON.parse(start(repo)).task;
    lw(repo, ['section', 'Slices', '--set'], '- S1 ⬜ [todo] first\n- S2 ⬜ [todo] second\n');
    decide(repo, 'a choice for both\n');
    decide(repo, 'the choice\nreason: it is faster\nrejected: x, because y\n', '--slice', 'S1', '--replaces', 'D1');

    const main = taskText(repo, task);
    expect(lines(sectionOf(main, 'Decisions')!, /^\s*- D\d/)).toEqual([
      `- D1 🙋 [asked] ${PLANNED} a choice for both`,
      `- D2 🙋 [asked] ${PLANNED} the choice`,
    ]);
    const subLines = ['reason: it is faster', 'rejected: x, because y', 'slice: S1', 'replaces: D1'];
    expectParts(main, [], subLines);
    const details = `${folderOf(task)}/decisions.md`;
    expectParts(taskText(repo, details), ['D2', ...subLines]);
    expect(linkedFrom(task, main)).toContain(details);
  });
});

describe('a replaced decision of a new task', () => {
  function twoDecisions(): string {
    const repo = newTask();
    decide(repo, 'old choice\nreason: old reason\n');
    decide(repo, 'other choice\n');
    return repo;
  }

  function expectOnlyInDetails(repo: string, id: string, text: string, by: string): void {
    const main = taskText(repo);
    expect(listed(main, id)).toEqual([]);
    expectParts(main, [], [text]);
    const crossed = listed(taskText(repo, DETAILS), id);
    expect(crossed).toHaveLength(1);
    expectReplaced(crossed[0]!, id, text, by, ['[asked]', PLANNED]);
  }

  it('is only in decisions.md, crossed out with the id of the newer one', () => {
    const repo = twoDecisions();
    decide(repo, 'newer choice\n', '--replaces', 'D1');
    expectOnlyInDetails(repo, 'D1', 'old choice', 'D3');
    expect(taskText(repo, DETAILS)).toContain('reason: old reason');
    expect(listed(taskText(repo), 'D3')).toEqual([`- D3 🙋 [asked] ${PLANNED} newer choice`]);
  });

  it('is only in decisions.md when an edit of a recorded decision replaces it', () => {
    const repo = twoDecisions();
    lw(repo, ['edit', 'D2', '--replaces', 'D1'], '');
    expectOnlyInDetails(repo, 'D1', 'old choice', 'D2');
  });

  it('stays in the main file while it still applies to another slice', () => {
    const repo = twoDecisions();
    lw(repo, ['section', 'Slices', '--set'], '- S1 ⬜ [todo] first\n- S2 ⬜ [todo] second\n');
    const [line] = listed(taskText(repo), 'D1');
    decide(repo, 'newer choice\n', '--slice', 'S1', '--replaces', 'D1');
    expect(listed(taskText(repo), 'D1')).toEqual([line]);
    expect(mainDetails(repo)).toEqual([]);
    decide(repo, 'newest choice\n', '--replaces', 'D1');
    expectOnlyInDetails(repo, 'D1', 'old choice', 'D4');
  });

  it('is back in the main file once no decision replaces it anymore', () => {
    const repo = twoDecisions();
    const [line] = listed(taskText(repo), 'D1');
    decide(repo, 'newer choice\n', '--replaces', 'D1');
    expectOnlyInDetails(repo, 'D1', 'old choice', 'D3');
    lw(repo, ['edit', 'D3', '--replaces', 'D2'], '');
    expect(listed(taskText(repo), 'D1')).toEqual([line]);
    expectParts(taskText(repo, DETAILS), ['reason: old reason'], ['~~old choice~~']);
    expectOnlyInDetails(repo, 'D2', 'other choice', 'D3');
  });
});
