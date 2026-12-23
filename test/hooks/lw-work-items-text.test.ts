import { describe, expect, it } from 'vitest';
import { layoutTask, sectionOf, startedTask, taskText, write } from './lw-write-helpers.js';
import { flatBody, flatTask } from './work-items-fixtures.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'first plan');

const items = (repo: string) => sectionOf(taskText(repo), 'Work items')!.split('\n');

describe('work items in an older task file without a settings block', () => {
  it('are written with their icon', () => {
    const { repo } = startedTask(layoutTask({ plainSettings: true, body: flatBody(['- W1 ⬜ first']) }));
    write(repo, ['add', 'work-item'], 'second\n');
    expect(items(repo)).toEqual(['- W1 ⬜ first', `- W2 ⬜ ${FROM} second`]);
    write(repo, ['mark', 'W2', 'done']);
    expect(items(repo)).toEqual(['- W1 ⬜ first', `- W2 ✅ ${FROM} second`]);
    write(repo, ['mark', 'W2', 'todo']);
    expect(items(repo)).toEqual(['- W1 ⬜ first', `- W2 ⬜ ${FROM} second`]);
  });
});

describe('a work item whose text starts with a non-ASCII word', () => {
  it('keeps its first word through add, mark and edit', () => {
    const { repo } = flatTask();
    write(repo, ['add', 'work-item'], 'Élan of the parser\n');
    expect(items(repo)).toEqual([`- W1 ⬜ ${FROM} Élan of the parser`]);
    write(repo, ['mark', 'W1', 'done']);
    expect(items(repo)).toEqual([`- W1 ✅ ${FROM} Élan of the parser`]);
    write(repo, ['mark', 'W1', 'todo']);
    expect(items(repo)).toEqual([`- W1 ⬜ ${FROM} Élan of the parser`]);
    write(repo, ['edit', 'W1'], 'Ünïcode names\n');
    expect(items(repo)).toEqual([`- W1 ⬜ ${FROM} Ünïcode names`]);
  });

  it('keeps the first word when the item has no icon yet', () => {
    const { repo } = flatTask(['- W1 Élan of the parser']);
    write(repo, ['mark', 'W1', 'done']);
    expect(items(repo)).toEqual(['- W1 ✅ Élan of the parser']);
  });

  it('replaces the whole text of an item with no icon yet when it is edited', () => {
    const { repo } = flatTask(['- W1 Élan of the parser']);
    write(repo, ['edit', 'W1'], 'new text\n');
    expect(items(repo)).toEqual(['- W1 ⬜ new text']);
  });

  it('keeps the icon of an item edited while its old text starts that way', () => {
    const { repo } = flatTask(['- W1 ✅ Élan of the parser']);
    write(repo, ['edit', 'W1'], 'Élan again\n');
    expect(items(repo)).toEqual(['- W1 ✅ Élan again']);
  });
});
