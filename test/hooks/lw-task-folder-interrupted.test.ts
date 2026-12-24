import { appendFileSync, chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { context, expectParts } from './context-fixtures.js';
import { runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { TASK, taskText } from './lw-write-helpers.js';
import { canBlockWrites } from './task-file-fixtures.js';
import {
  DECISION_IDS,
  DETAILS,
  DETAIL_LINES,
  decide,
  folderTask,
  listed,
  mainDetails,
  show,
  wholeTask,
} from './task-folder-fixtures.js';

const CHOICES = ['old', 'kept', 'new', 'first-slice', 'second-slice', 'plain'].map((name) => `${name}-choice`);

const REPLACE = ['add', 'decision', '--tag', 'asked', '--replaces', 'D2'];
const NEWEST = 'newest-choice\nreason: newest-reason\n';

const path = (repo: string, rel: string) => join(repo, '.loopwright', rel);

/** Leaves the files as a command that stopped between its last folder write and the write of the main file. */
function stopBeforeMain(repo: string, args: string[], input = ''): void {
  const main = readFileSync(path(repo, TASK));
  lw(repo, args, input);
  writeFileSync(path(repo, TASK), main);
}

const editFile = (repo: string, rel: string, from: string, to: string) => {
  const text = taskText(repo, rel);
  expect(text).toContain(from);
  writeFileSync(path(repo, rel), text.replace(from, to));
};

function expectEachOnce(repo: string): void {
  const [main, details] = [taskText(repo), taskText(repo, DETAILS)];
  const shown = show(repo, ...DECISION_IDS);
  for (const id of DECISION_IDS) {
    expect(listed(shown, id), `${id} shown`).toHaveLength(1);
    expect(listed(main, id).length, `${id} in the main file`).toBeLessThanOrEqual(1);
    expect(listed(details, id).length, `${id} in decisions.md`).toBeLessThanOrEqual(1);
    const crossed = lines(shown, new RegExp(`^- ${id} .*~~`)).length;
    expect(listed(main, id), `${id} in the main file only while it applies`).toHaveLength(1 - crossed);
  }
  expect(mainDetails(repo)).toEqual([]);
}

function expectDetailsOnce(repo: string, details = DETAIL_LINES): void {
  for (const line of details) {
    expect(lines(wholeTask(repo), `- ${line}`), line).toHaveLength(1);
    expect(lines(show(repo, ...DECISION_IDS), `- ${line}`), `${line} shown`).toHaveLength(1);
  }
}

describe('a command that stops before it writes the main file', () => {
  it.each<[string, string[], string?]>([
    ['adds a decision', ['add', 'decision', '--tag', 'asked'], NEWEST],
    ['adds a decision that replaces one', REPLACE, NEWEST],
    ['makes a recorded decision replace one', ['edit', 'D6', '--replaces', 'D2']],
  ])('loses nothing when it %s, and the next command leaves each entry once', (_name, args, input) => {
    const repo = folderTask();
    stopBeforeMain(repo, args, input);
    expectParts(wholeTask(repo), [...CHOICES, ...DETAIL_LINES]);
    for (const id of DECISION_IDS) expect(listed(show(repo, id), id)).toHaveLength(1);
    lw(repo, ['add', 'assumption', '--tag', 'confirmed'], 'a fact\n');
    expectParts(wholeTask(repo), CHOICES);
    expectEachOnce(repo);
    expectDetailsOnce(repo);
  });

  it.each([
    ['with a reason', 'D1'],
    ['without sub-lines', 'D6'],
  ])('loses nothing when it brings a replaced decision %s back to the main file', (_name, id) => {
    const repo = folderTask();
    if (id !== 'D1') lw(repo, ['edit', 'D3', '--replaces', id]);
    expect(listed(taskText(repo), id)).toEqual([]);
    stopBeforeMain(repo, ['edit', 'D3', '--replaces', 'D2']);
    expectParts(wholeTask(repo), CHOICES);
    lw(repo, ['add', 'assumption', '--tag', 'confirmed'], 'a fact\n');
    expectParts(wholeTask(repo), CHOICES);
    expectEachOnce(repo);
    expectDetailsOnce(
      repo,
      DETAIL_LINES.filter((line) => !line.startsWith('replaces:')),
    );
  });

  it.each<[string, string[], string?]>([
    ['set', ['set', 'tier', 'small']],
    ['mark', ['mark', 'W1', 'done']],
    ['edit', ['edit', 'D6'], 'plain-choice, reworded\n'],
    ['section', ['section', 'Goal', '--append'], 'More.\n'],
    ['stage', ['stage', 'test']],
  ])('leaves each entry once when the next command is %s', (_name, args, input) => {
    const repo = folderTask();
    stopBeforeMain(repo, REPLACE, NEWEST);
    lw(repo, args, input);
    expectEachOnce(repo);
    expectDetailsOnce(repo);
  });

  it('leaves either the old or the new decision in force', () => {
    const repo = folderTask();
    stopBeforeMain(repo, REPLACE, NEWEST);
    const inForce = () => ['kept-choice', 'newest-choice'].filter((text) => context(repo, 'main').includes(text));
    expect(inForce()).toHaveLength(1);
    lw(repo, ['set', 'tier', 'small']);
    expect(inForce()).toHaveLength(1);
  });

  it('can be run again, and the decision has its text and reason once', () => {
    const repo = folderTask();
    stopBeforeMain(repo, ['add', 'decision', '--tag', 'asked'], NEWEST);
    const id = decide(repo, NEWEST);
    const [line, ...subLines] = show(repo, id).trimEnd().split('\n');
    expect(line).toMatch(new RegExp(`^- ${id} .* newest-choice$`));
    expect(subLines).toEqual(['  - reason: newest-reason']);
    expectEachOnce(repo);
  });
});

describe.skipIf(!canBlockWrites)('a command that cannot write one of the files', () => {
  let locked = '';
  const makeReadOnly = (dir: string) => chmodSync((locked = dir), 0o555);
  const makeWritable = () => {
    if (locked) chmodSync(locked, 0o755);
    locked = '';
  };
  afterEach(makeWritable);

  it('fails and loses nothing when the main file cannot be written', () => {
    const repo = folderTask();
    const main = taskText(repo);
    makeReadOnly(dirname(path(repo, TASK)));
    const r = runLw(repo, REPLACE, NEWEST);
    makeWritable();
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/EACCES|EPERM|cannot write/);
    expect(taskText(repo)).toBe(main);
    expectParts(wholeTask(repo), [...CHOICES, ...DETAIL_LINES]);
    lw(repo, ['add', 'assumption', '--tag', 'confirmed'], 'a fact\n');
    expectEachOnce(repo);
    expectDetailsOnce(repo);
  });

  it('fails and leaves the main file as it was when the folder cannot be written', () => {
    const repo = folderTask();
    const before = [taskText(repo), taskText(repo, DETAILS)];
    makeReadOnly(dirname(path(repo, DETAILS)));
    const r = runLw(repo, REPLACE, NEWEST);
    makeWritable();
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/EACCES|EPERM|cannot write/);
    expect([taskText(repo), taskText(repo, DETAILS)]).toEqual(before);
  });
});

describe('lines edited by hand', () => {
  it('are kept in the main file and in decisions.md by later commands', () => {
    const repo = folderTask();
    editFile(repo, TASK, 'kept-choice', 'kept-choice, by hand');
    editFile(repo, DETAILS, 'kept-reason', 'kept-reason, by hand');
    editFile(repo, DETAILS, '~~old-choice~~', '~~old-choice, by hand~~');
    editFile(repo, TASK, 'Ship the widget.', 'Ship the widget.\n\nA note in the main file.');
    writeFileSync(path(repo, DETAILS), `A note at the top.\n\n${taskText(repo, DETAILS)}`);
    appendFileSync(path(repo, DETAILS), '\nA note at the end.\n');

    decide(repo, NEWEST, '--replaces', 'D6');
    lw(repo, ['edit', 'D2', '--tag', 'overridden']);
    lw(repo, ['stage', 'test']);

    const notes = ['A note at the top.', 'A note at the end.'];
    for (const note of notes) expect(lines(taskText(repo, DETAILS), note)).toHaveLength(1);
    expect(lines(taskText(repo), 'A note in the main file.')).toHaveLength(1);
    expect(listed(taskText(repo), 'D2')[0]).toMatch(/ kept-choice, by hand$/);
    expect(show(repo, 'D1')).toContain('~~old-choice, by hand~~');
    const [line, reason] = show(repo, 'D2').split('\n');
    expect(line).toMatch(/ kept-choice, by hand$/);
    expect(reason).toBe('  - reason: kept-reason, by hand');
    expectEachOnce(repo);
  });

  it('are kept when they are sub-lines typed under a decision in the main file', () => {
    const repo = folderTask();
    editFile(repo, TASK, 'kept-choice', 'kept-choice\n  - reason: typed-reason');
    expect(show(repo, 'D2')).toContain('- reason: typed-reason');
    lw(repo, ['set', 'tier', 'small']);
    expect(lines(show(repo, 'D2'), 'typed-reason')).toHaveLength(1);
    expectDetailsOnce(repo, [...DETAIL_LINES, 'reason: typed-reason']);
  });

  it('are kept when they are made between a stopped command and the next one', () => {
    const repo = folderTask();
    stopBeforeMain(repo, REPLACE, NEWEST);
    editFile(repo, TASK, 'kept-choice', 'kept-choice, by hand');
    editFile(repo, DETAILS, 'kept-reason', 'kept-reason, by hand');
    lw(repo, ['set', 'tier', 'small']);
    expectParts(show(repo, 'D2'), ['kept-choice, by hand', 'kept-reason, by hand']);
    expectEachOnce(repo);
  });
});
