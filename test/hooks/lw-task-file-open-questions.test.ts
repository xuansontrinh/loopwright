import { expect, it } from 'vitest';
import { makeRepo } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { headingsOf, taskText } from './lw-write-helpers.js';

const CAUSES = ['Bug report', 'Evidence', 'Root cause'];

/** The section names of the task that `start` with `args` creates or fills. */
function sections(repo: string, args: string[], title?: string): string[] {
  const { task } = JSON.parse(lw(repo, ['start', ...args], title));
  return headingsOf(taskText(repo, task)).map((heading) => heading.replace(/^\S+ /, ''));
}

function expectQuestionsAfter(names: string[], before: string[]): void {
  const at = names.indexOf('Open questions');
  expect(names.slice(0, at).sort()).toEqual([...before, 'Goal'].sort());
  expect(names[at + 1]).toBe('Decisions');
}

it('a new task has its open questions between the goal and the decisions', () => {
  expectQuestionsAfter(sections(makeRepo(), [], 'Title\n'), []);
});

it('a new fix has its open questions between what is known about the bug and the decisions', () => {
  expectQuestionsAfter(sections(makeRepo(), ['--kind', 'fix'], 'Title\n'), CAUSES);
});

it('a started stub of a fix has its open questions between what is known about the bug and the decisions', () => {
  const repo = makeRepo();
  const { stub } = JSON.parse(lw(repo, ['park', 'Title', '--kind', 'fix']));
  expectQuestionsAfter(sections(repo, [stub]), CAUSES);
});
