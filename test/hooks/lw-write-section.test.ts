import { describe, expect, it } from 'vitest';
import { HEADING_ICONS, headingsOf, refused, sectionOf, write, writerTask } from './lw-write-helpers.js';

const withNotes = () =>
  writerTask(
    `## ${HEADING_ICONS.Goal} Goal\n\nShip.\n\n## ${HEADING_ICONS['Notes for Done']} Notes for Done\n\n- one\n- two\n`,
  );

describe('section --set', () => {
  it('replaces the body and leaves the other sections alone', () => {
    const { repo } = writerTask();
    const text = write(repo, ['section', 'Goal', '--set'], 'A new goal.\n\nSecond paragraph.\n');
    expect(sectionOf(text, 'Goal')).toBe('A new goal.\n\nSecond paragraph.');
    expect(sectionOf(text, 'Decisions')).toContain('- D1');
  });

  it('keeps backticks and dollar signs as written', () => {
    const { repo } = writerTask();
    const body = "Run `npm test` and `$HOME`, costs $5, replace $& and $1 and $$ and $'.\n";
    expect(sectionOf(write(repo, ['section', 'Goal', '--set'], body), 'Goal')).toBe(body.trim());
  });

  it('writes a blank line after the heading and before the next one', () => {
    const { repo } = writerTask();
    expect(write(repo, ['section', 'Goal', '--set'], 'Text.\n')).toMatch(/## 🎯 Goal\n\nText\.\n\n## ⚖️ Decisions/);
  });
});

describe('section --append', () => {
  it('adds lines after the existing body', () => {
    const { repo } = withNotes();
    expect(sectionOf(write(repo, ['section', 'Notes for Done', '--append'], '- three\n'), 'Notes for Done')).toBe(
      '- one\n- two\n- three',
    );
  });
});

describe('section creates a missing heading', () => {
  it('puts Notes for Done last, with its icon', () => {
    const { repo } = writerTask();
    const text = write(repo, ['section', 'Notes for Done', '--append'], '- first note\n');
    expect(headingsOf(text).at(-1)).toBe(`${HEADING_ICONS['Notes for Done']} Notes for Done`);
    expect(sectionOf(text, 'Notes for Done')).toBe('- first note');
    expect(sectionOf(text, 'Open questions')).toBe('- Which cache? — pending\n- Other thing? — pending');
  });

  it('puts Goal before Decisions, with its icon', () => {
    const { repo } = writerTask('## ⚖️ Decisions\n\n- D1 ☑️ [batch-confirmed] x\n');
    const text = write(repo, ['section', 'Goal', '--set'], 'Ship it.\n');
    expect(headingsOf(text)).toEqual([`${HEADING_ICONS.Goal} Goal`, `${HEADING_ICONS.Decisions} Decisions`]);
    expect(sectionOf(text, 'Goal')).toBe('Ship it.');
  });
});

describe('section refusals', () => {
  it('refuses an unknown section name with its own message', () => {
    const { repo } = writerTask();
    refused(repo, ['section', 'Bogus', '--set'], /unknown section.*Bogus/, 'x\n');
  });

  it('refuses a call with neither --set nor --append', () => {
    const { repo } = writerTask();
    refused(repo, ['section', 'Goal'], /--set or --append/, 'x\n');
  });
});
