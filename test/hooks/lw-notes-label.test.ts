import { describe, expect, it } from 'vitest';
import { lw } from './lw-save-helpers.js';
import { sectionOf, write, writerTask } from './lw-write-helpers.js';
import { bodyWithLog, label, unreviewedTask } from './origin-label-fixtures.js';
import { unquoted } from './quoted-fixtures.js';

const NOTES = 'Notes for Done';
const FIRST_PLAN = label('Planner', 'first plan');

const body = (text: string, name = NOTES) => sectionOf(text, name)!;
const append = (repo: string, input: string, name = NOTES) =>
  body(write(repo, ['section', name, '--append'], input), name);

/** The lines `after` holds past the unchanged `before`, unquoted, without blank ones around them. */
function addition(before: string, after: string): string[] {
  expect(after.startsWith(`${before}\n`), after).toBe(true);
  return unquoted(after.slice(before.length + 1))
    .trim()
    .split('\n');
}

describe('section "Notes for Done" --append', () => {
  it('writes the label on a line above the addition, inside the quote', () => {
    const repo = unreviewedTask();
    lw(repo, ['stage', 'build']);
    expect(append(repo, 'first note\n\n- second note\n')).toBe(
      `> ${label('Main thread', 'first build')}\n> first note\n>\n> - second note`,
    );
  });

  it('labels each addition by its own point and leaves the earlier notes as they are', () => {
    const repo = unreviewedTask();
    const planned = append(repo, 'learned in Plan\n');
    expect(planned).toBe(`> ${FIRST_PLAN}\n> learned in Plan`);
    lw(repo, ['stage', 'build']);
    write(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking\n');
    const built = append(repo, 'learned in Build\n');
    expect(addition(planned, built)).toEqual([label('Main thread', 'after S2 R1'), 'learned in Build']);
  });

  it('keeps notes from before labels as they are', () => {
    const old = '> - an old note\n> - another old note';
    const { repo } = writerTask(`${bodyWithLog()}\n## 🗒️ ${NOTES}\n\n${old}\n`);
    expect(addition(old, append(repo, 'a new note\n'))).toEqual([FIRST_PLAN, 'a new note']);
  });

  it('keeps a note that starts with a list number', () => {
    expect(append(unreviewedTask(), '1. first\n2. second\n')).toBe(`> ${FIRST_PLAN}\n> 1. first\n> 2. second`);
  });
});

describe('free text without a label', () => {
  const labelledNotes = () => {
    const repo = unreviewedTask();
    expect(append(repo, 'a note\n')).toContain(FIRST_PLAN);
    return repo;
  };

  it('notes replaced with --set', () => {
    expect(body(write(labelledNotes(), ['section', NOTES, '--set'], 'all notes\n'))).toBe('> all notes');
  });

  it.each(['Goal', 'Bug report', 'Root cause', 'Evidence'])('an addition to %s', (name) => {
    const repo = labelledNotes();
    write(repo, ['section', name, '--set'], 'one\n');
    expect(append(repo, 'two\n', name)).toBe('> one\n> two');
  });
});
