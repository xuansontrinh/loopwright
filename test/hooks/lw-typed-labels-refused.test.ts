import { describe, expect, it } from 'vitest';
import { TAG_ICONS, refused, write } from './lw-write-helpers.js';
import { label, sectionLines, unreviewedTask } from './origin-label-fixtures.js';

const TYPED = [
  '1. parse the input',
  '2) parse the input',
  '12. parse the input',
  'R5 parse the input',
  'R5: parse the input',
  'R5 U1: parse the input',
  'S2 R5: parse the input',
  'R5 S2: parse the input',
  'whole R1: parse the input',
  'Deviation: parse the input',
  '[from Reviewer, after S2 R5] parse the input',
  '  1. parse the input',
];

const ALLOWED = [
  'stop when step 1. or 2) fails',
  'rename the heading Deviation: in the report',
  'keep what R5 and S2 R5 asked for',
  'show [from Reviewer, after S2 R5] in the docs',
  '3 retries at most',
  '1.5 seconds at most',
  'Deviations are listed one by one',
];

const NAMES_THE_FLAG = /--from/;

describe('add', () => {
  it.each(TYPED)('refuses text that starts with a typed label: %s', (text) => {
    refused(unreviewedTask(), ['add', 'decision', '--tag', 'asked'], NAMES_THE_FLAG, `${text}\n`);
  });

  it.each([
    ['assumption', '--tag', 'confirmed'],
    ['ac'],
    ['slice'],
    ['work-item', '--slice', 'S2'],
    ['question'],
    ['followup'],
  ])('refuses it for the type %s', (...args) => {
    refused(unreviewedTask(), ['add', ...args], NAMES_THE_FLAG, 'Deviation: parse the input\n');
  });

  it.each(ALLOWED)('accepts: %s', (text) => {
    const repo = unreviewedTask();
    write(repo, ['add', 'decision', '--tag', 'asked'], `${text}\n`);
    expect(sectionLines(repo, 'Decisions').at(-1)).toBe(
      `- D5 ${TAG_ICONS.asked} [asked] ${label('Planner', 'first plan')} ${text}`,
    );
  });
});

describe('edit', () => {
  const taskWithItem = () => {
    const repo = unreviewedTask();
    write(repo, ['add', 'work-item', '--slice', 'S2'], 'first wording\n');
    return repo;
  };

  it.each(TYPED)('refuses new text that starts with a typed label: %s', (text) => {
    refused(taskWithItem(), ['edit', 'W1'], NAMES_THE_FLAG, `${text}\n`);
  });

  it.each(['D1', 'A1', 'AC1', 'S2'])('refuses it for %s', (id) => {
    refused(taskWithItem(), ['edit', id], NAMES_THE_FLAG, 'Deviation: parse the input\n');
  });

  it.each(ALLOWED)('accepts: %s', (text) => {
    const repo = taskWithItem();
    write(repo, ['edit', 'W1'], `${text}\n`);
    expect(sectionLines(repo, 'Slices').at(-1)).toBe(
      `  - W1 ${TAG_ICONS.todo} ${label('Planner', 'first plan')} ${text}`,
    );
  });
});
