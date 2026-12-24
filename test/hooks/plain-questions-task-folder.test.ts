import { expect, it } from 'vitest';
import { QUESTION, ask } from './context-fixtures.js';
import { blockReason } from './helpers.js';
import { folderTask } from './task-folder-fixtures.js';

const askAbout = (repo: string, id: string) =>
  blockReason(ask(repo, { ...QUESTION, question: `Is ${id} still what you want?` }));

it.each([
  ['only in the folder', 'D1'],
  ['in the main file', 'D2'],
])('a question with the bare id of a decision that is %s is sent back', (_where, id) => {
  expect(askAbout(folderTask(), id)).toContain(id);
});

it('a question with an id that neither the main file nor the folder defines passes', () => {
  expect(askAbout(folderTask(), 'D9')).toBeNull();
});
