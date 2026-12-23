import { linkSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRepo, runLw } from './helpers.js';
import { HEADING_ICONS, SETTING_ICONS, TAG_ICONS, startedTask, taskText } from './lw-write-helpers.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'before the first review');

const PLAIN_TASK = `# Old task

kind: feature
status: active
stage: plan
plan: draft

## Goal

Ship.

## Decisions

- D1 [asked] first
  - rejected: x

## Acceptance criteria

- AC1 one
  - interface: src/a.ts

## Slices

- S1 [todo] one — AC1

## Review log

- Scope change: siblings included

## Open questions

- Which? — pending
`;

type Command = { name: string; args: string[]; input?: string };

const COMMANDS: Command[] = [
  { name: 'set', args: ['set', 'plan', 'confirmed'] },
  { name: 'add', args: ['add', 'decision', '--tag', 'asked'], input: 'new decision\n' },
  { name: 'mark', args: ['mark', 'S1', 'passed'] },
  { name: 'edit', args: ['edit', 'D1'], input: 'edited\n' },
  { name: 'section', args: ['section', 'Goal', '--set'], input: 'New goal.\n' },
];

const ICONS = [...Object.values(SETTING_ICONS), ...Object.values(HEADING_ICONS), ...Object.values(TAG_ICONS)];

describe('writer commands in an older task file without a settings block', () => {
  it.each([
    [['set', 'plan', 'confirmed'], undefined, 'plan: confirmed'],
    [['set', 'blocks', 'tasks/x.md'], undefined, 'blocks: tasks/x.md'],
    [['add', 'decision', '--tag', 'asked'], 'second\n', `- D2 [asked] ${FROM} second`],
    [['add', 'ac', '--interface', 'src/b.ts'], 'two\n', `- AC2 ${FROM} two`],
    [['add', 'slice'], 'two — AC2\n', `- S2 [todo] ${FROM} two — AC2`],
    [['mark', 'S1', 'passed'], undefined, '- S1 [passed] one — AC1'],
    [['section', 'Notes for Done', '--set'], 'a note\n', '## Notes for Done'],
  ] as [string[], string | undefined, string][])('%j writes the line %j without an icon', (args, input, expected) => {
    const { repo } = startedTask(PLAIN_TASK);
    const r = runLw(repo, args, input);
    expect(r.code, r.stderr).toBe(0);
    const text = taskText(repo);
    expect(text.split('\n')).toContain(expected);
    for (const icon of ICONS) expect(text, `icon ${icon}`).not.toContain(icon);
    expect(text).not.toContain('```');
  });
});

describe('writer commands in a file with CRLF line endings', () => {
  it.each(COMMANDS.map((c) => [c.name, c] as const))('%s keeps every line ending as CRLF', (_name, c) => {
    const { repo, file } = startedTask(PLAIN_TASK.replace(/\n/g, '\r\n'));
    const before = readFileSync(file, 'utf8');
    const r = runLw(repo, c.args, c.input);
    expect(r.code, r.stderr).toBe(0);
    const after = readFileSync(file, 'utf8');
    expect(after).not.toBe(before);
    expect(after.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });
});

describe('every writer command', () => {
  it.each(COMMANDS.map((c) => [c.name, c] as const))('%s writes through a temp file and a rename', (_name, c) => {
    const { repo, file } = startedTask(PLAIN_TASK);
    const tasks = join(repo, '.loopwright', 'tasks');
    const alias = join(tasks, 'alias.md');
    linkSync(file, alias);
    const before = readFileSync(file, 'utf8');
    const listing = readdirSync(tasks).sort();
    const r = runLw(repo, c.args, c.input);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(file, 'utf8')).not.toBe(before);
    expect(readFileSync(alias, 'utf8')).toBe(before);
    expect(readdirSync(tasks).sort()).toEqual(listing);
  });

  it.each(COMMANDS.map((c) => [c.name, c] as const))('%s records no history event', (_name, c) => {
    const { repo } = startedTask(PLAIN_TASK);
    const status = () => JSON.parse(runLw(repo, ['status', '--history']).stdout);
    const before = status().history;
    const r = runLw(repo, c.args, c.input);
    expect(r.code, r.stderr).toBe(0);
    expect(status().history).toEqual(before);
  });

  it.each(COMMANDS.map((c) => [c.name, c] as const))(
    '%s fails with its own message when no task is active and no --file is given',
    (name, c) => {
      const repo = makeRepo();
      const before = readdirSync(join(repo, '.loopwright', 'tasks'));
      const r = runLw(repo, c.args, c.input);
      expect(r.code).toBe(1);
      expect(r.stderr).toContain(`${name} needs an active task or --file`);
      expect(readdirSync(join(repo, '.loopwright', 'tasks'))).toEqual(before);
    },
  );

  it.each(COMMANDS.map((c) => [c.name, c] as const))(
    '%s works on the file named by --file without an active task',
    (_name, c) => {
      const repo = makeRepo();
      const stub = 'tasks/stub.md';
      writeFileSync(join(repo, '.loopwright', stub), PLAIN_TASK);
      const r = runLw(repo, [...c.args, '--file', stub], c.input);
      expect(r.code, r.stderr).toBe(0);
      expect(taskText(repo, stub)).not.toBe(PLAIN_TASK);
    },
  );
});
