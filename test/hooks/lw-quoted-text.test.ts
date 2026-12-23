import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRepo } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { HEADING_ICONS, refused, sectionOf, write, writerTask } from './lw-write-helpers.js';
import { unquoted } from './quoted-fixtures.js';
import { label } from './origin-label-fixtures.js';

const FREE_TEXT = ['Goal', 'Bug report', 'Root cause', 'Evidence', 'Notes for Done'];
const LIST_SECTIONS = [
  'Decisions',
  'Assumptions',
  'Acceptance criteria',
  'Work items',
  'Slices',
  'Review log',
  'Open questions',
  'Follow-ups',
];

const TEXT = [
  'Ship the widget to every reader.',
  '',
  '    indented code keeps `$HOME` and $& as written',
  '> a reader said this',
  '## Steps to reproduce',
  '- D1 🙋 [asked] looks like a decision',
  '',
  'Last line.',
].join('\n');

const held = (text: string, name: string) => unquoted(sectionOf(text, name)!);

describe('free text is saved as a quote', () => {
  it.each(FREE_TEXT)('%s --set keeps every line in one quote', (name) => {
    const { repo } = writerTask();
    expect(held(write(repo, ['section', name, '--set'], `${TEXT}\n`), name)).toBe(TEXT);
  });

  it('--append continues the quote', () => {
    const { repo } = writerTask();
    write(repo, ['section', 'Goal', '--set'], 'first line\n');
    expect(held(write(repo, ['section', 'Goal', '--append'], 'second line\n'), 'Goal')).toBe('first line\nsecond line');
    const text = write(repo, ['section', 'Goal', '--append'], `${TEXT}\n`);
    expect(held(text, 'Goal')).toBe(`first line\nsecond line\n${TEXT}`);
  });

  it('--append also quotes what an older file held unquoted', () => {
    const { repo } = writerTask(`## ${HEADING_ICONS.Goal} Goal\n\nFirst paragraph.\n\nSecond paragraph.\n`);
    const text = write(repo, ['section', 'Goal', '--append'], 'Third.\n');
    expect(held(text, 'Goal')).toBe('First paragraph.\n\nSecond paragraph.\nThird.');
  });

  it('--append to a missing section starts a quote', () => {
    const { repo } = writerTask();
    const text = write(repo, ['section', 'Notes for Done', '--append'], '- first note\n');
    expect(held(text, 'Notes for Done')).toBe(`${label('Planner', 'after R1')}\n- first note`);
  });

  it('quotes a goal handed to a new worktree', () => {
    const { worktree, stub } = JSON.parse(lw(makeRepo(), ['worktree', 'cache the parser'], `${TEXT}\n`));
    const text = readFileSync(join(worktree, '.loopwright', stub), 'utf8');
    expect(held(text, 'Goal')).toBe(TEXT);
    expect(sectionOf(text, 'Evidence')).toBe('');
  });
});

describe('a section that holds list entries', () => {
  const input = 'one line\n## Goal\nanother line\n';

  it.each(LIST_SECTIONS)('%s --set refuses a heading line', (name) => {
    refused(writerTask().repo, ['section', name, '--set'], /heading|## /, input);
  });

  it.each(['Decisions', 'Follow-ups'])('%s --append refuses a heading line', (name) => {
    refused(writerTask().repo, ['section', name, '--append'], /heading|## /, input);
  });
});
