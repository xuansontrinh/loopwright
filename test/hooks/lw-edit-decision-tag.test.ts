import { describe, expect, it } from 'vitest';
import { WRITER_BODY, refused, sectionOf, write, writerTask } from './lw-write-helpers.js';

const BODY = WRITER_BODY.replace(
  '- D4 ☑️ [batch-confirmed] fourth',
  '- D4 ☑️ [batch-confirmed] fourth (was: third)\n  - rejected: a, because b\n  - rejected: c, because d',
);

const decisions = (text: string) => sectionOf(text, 'Decisions')!.split('\n');
const assumptions = (text: string) => sectionOf(text, 'Assumptions')!.split('\n');

describe('edit --tag on a decision', () => {
  it.each([
    ['asked', '🙋'],
    ['batch-confirmed', '☑️'],
    ['overridden', '✏️'],
  ])('swaps the tag to %s with its icon and keeps text and sub-lines', (tag, icon) => {
    const { repo } = writerTask(BODY);
    expect(decisions(write(repo, ['edit', 'D4', '--tag', tag])).slice(2)).toEqual([
      `- D4 ${icon} [${tag}] fourth (was: third)`,
      '  - rejected: a, because b',
      '  - rejected: c, because d',
    ]);
  });

  it('changes the tag and the wording in one call', () => {
    const { repo } = writerTask(BODY);
    expect(decisions(write(repo, ['edit', 'D4', '--tag', 'overridden'], 'new wording\n'))[2]).toBe(
      '- D4 ✏️ [overridden] new wording',
    );
  });

  it('refuses a tag only assumptions take, naming the allowed tags', () => {
    const { repo } = writerTask(BODY);
    refused(
      repo,
      ['edit', 'D1', '--tag', 'confirmed'],
      /edit D1 --tag needs one of asked, batch-confirmed, overridden/,
    );
  });
});

describe('edit --tag on an assumption', () => {
  it.each([
    ['confirmed', '☑️'],
    ['batch-confirmed', '☑️'],
    ['overridden', '✏️'],
  ])('swaps the tag to %s with its icon and keeps the text', (tag, icon) => {
    const { repo } = writerTask(BODY);
    expect(assumptions(write(repo, ['edit', 'A1', '--tag', tag]))).toEqual([`- A1 ${icon} [${tag}] fact — evidence`]);
  });

  it('refuses a tag only decisions take, naming the allowed tags', () => {
    const { repo } = writerTask(BODY);
    refused(
      repo,
      ['edit', 'A1', '--tag', 'asked'],
      /edit A1 --tag needs one of confirmed, batch-confirmed, overridden/,
    );
  });
});
