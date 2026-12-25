import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import {
  KINDS,
  filesHolding,
  finding,
  logRound,
  lw,
  saveEach,
  saveFindings,
  savedEach,
  savingTask,
} from './lw-save-helpers.js';
import { EXTRA, refusesWith } from './refusal-helpers.js';
import { layoutTask } from './task-file-fixtures.js';

describe('save and saved refuse input they cannot use', () => {
  it.each([
    [['save', 'note', EXTRA], 'text\n', new RegExp(EXTRA)],
    [['saved', 'note', EXTRA], undefined, new RegExp(EXTRA)],
    [['save', 'summary'], 'text\n', /usage: save <report\|findings\|note\|answer>/],
    [['saved'], undefined, /usage: saved <report\|findings\|note\|answers>/],
    [['save', 'report'], '\n\n', /save report takes its text on stdin/],
  ])('%j says why and changes nothing', (args, input, message) => {
    refusesWith(savingTask().repo, args, message, input);
  });

  it('says that nothing is saved yet', () => {
    expect(lw(savingTask().repo, ['saved', 'report'])).toBe('no saved report\n');
  });
});

describe('saved texts belong to their task', () => {
  const loseState = (repo: string) => rmSync(join(repo, '.loopwright/state'), { recursive: true });

  it.each([
    ['a forced start', (repo: string) => lw(repo, ['start', 'tasks/other.md', '--force'])],
    [
      'a start after the state was lost',
      (repo: string) => {
        loseState(repo);
        lw(repo, ['start', 'tasks/other.md']);
      },
    ],
  ])('are not read or added to by another task after %s', (_name, startOther) => {
    const { repo, file } = savingTask();
    saveEach(repo);
    // The copy has the same slice and next review round as the task the texts were saved for.
    writeFileSync(join(repo, '.loopwright/tasks/other.md'), readFileSync(file, 'utf8'));
    startOther(repo);
    lw(repo, ['stage', 'build']);
    for (const kind of KINDS) expect(lw(repo, ['saved', kind])).toBe(`no saved ${kind}\n`);
    saveFindings(repo, [finding('src/b.ts:7', 'bravo')]);
    const printed = lw(repo, ['saved', 'findings']);
    expect(printed).toContain('proof-bravo');
    expect(printed).not.toContain('marker-findings');
  });

  it('are kept when the same task starts again after the state was lost', () => {
    const { repo } = savingTask();
    saveEach(repo);
    const before = savedEach(repo);
    loseState(repo);
    lw(repo, ['start', 'tasks/t.md']);
    expect(savedEach(repo)).toEqual(before);
  });

  it('are still there after another task saved its own texts and finished', () => {
    const { repo } = savingTask();
    saveEach(repo);
    const before = savedEach(repo);
    writeFileSync(join(repo, '.loopwright/tasks/other.md'), layoutTask());
    lw(repo, ['start', 'tasks/other.md', '--force']);
    saveEach(repo);
    lw(repo, ['done']);
    lw(repo, ['start', 'tasks/t.md']);
    expect(savedEach(repo)).toEqual(before);
  });

  it('are deleted at done without the files loopwright did not write', () => {
    const { repo } = savingTask();
    saveEach(repo);
    const others = ['saved/report.json', 'saved/t/notes.txt'].map((path) => join(repo, '.loopwright', path));
    for (const file of others) writeFileSync(file, 'mine\n');
    lw(repo, ['done']);
    for (const file of others) expect(readFileSync(file, 'utf8')).toBe('mine\n');
    expect(filesHolding(repo, 'marker-')).toEqual([]);
  });

  it('leave no empty folder behind at done', () => {
    const { repo } = savingTask();
    saveEach(repo);
    lw(repo, ['done']);
    expect(existsSync(join(repo, '.loopwright/saved/t'))).toBe(false);
  });
});

describe('a dismissal', () => {
  const dismiss = 'src/a.ts:3: dismissed — the user keeps it\n';

  it('marks a finding that two passes reported', () => {
    const { repo } = savingTask();
    lw(repo, ['stage', 'review']);
    saveFindings(repo, [finding('src/a.ts:3', 'alpha')]);
    saveFindings(repo, [finding('src/a.ts:3', 'alpha')]);
    logRound(repo);
    expect(runLw(repo, ['add', 'finding'], dismiss).stderr).toBe('');
    expect(lw(repo, ['saved', 'findings'])).not.toContain('proof-alpha');
  });

  it('logged in another task file leaves the saved findings alone', () => {
    const { repo } = savingTask();
    saveFindings(repo, [finding('src/a.ts:3', 'alpha')]);
    writeFileSync(join(repo, '.loopwright/tasks/other.md'), layoutTask());
    lw(repo, ['add', 'round', '--file', 'tasks/other.md'], 'fail\n');
    lw(repo, ['add', 'finding', '--file', 'tasks/other.md'], dismiss);
    expect(lw(repo, ['saved', 'findings'])).toContain('proof-alpha');
  });
});
