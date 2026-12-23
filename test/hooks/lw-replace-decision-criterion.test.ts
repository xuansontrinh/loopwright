import { describe, expect, it } from 'vitest';
import { lw } from './lw-save-helpers.js';
import { WRITER_BODY, refused, write, writerTask } from './lw-write-helpers.js';
import { label, sectionLines } from './origin-label-fixtures.js';
import { expectReplaced, returnToPlan } from './replaced-entry-fixtures.js';

const PLANNED = label('Planner', 'first plan');

const BODY = WRITER_BODY.replace('[asked] first', `[asked] ${PLANNED} first`)
  .replace('- AC1 first behavior', `- AC1 [repro] ${PLANNED} first behavior`)
  .replace('two — AC2', 'two — AC12, AC1, AC2');

function inPlanAgain(): string {
  const { repo } = writerTask(BODY);
  returnToPlan(repo);
  return repo;
}

const addDecision = (repo: string, ...flags: string[]) =>
  write(repo, ['add', 'decision', '--tag', 'asked', ...flags], 'newer choice\n');
const addCriterion = (repo: string, ...flags: string[]) => write(repo, ['add', 'ac', ...flags], 'newer behavior\n');

describe('a replaced decision', () => {
  it('is struck through in place, keeps its sub-lines and names the new one', () => {
    const repo = inPlanAgain();
    const before = sectionLines(repo, 'Decisions');
    addDecision(repo, '--replaces', 'D1');
    const after = sectionLines(repo, 'Decisions');
    expectReplaced(after[0]!, 'D1', 'first', 'D5', ['[asked]', PLANNED]);
    expect(after.slice(1, before.length)).toEqual(before.slice(1));
    expect(after[before.length]).toMatch(/^- D5 .* newer choice$/);
  });

  it('is struck through only once it is replaced for every slice', () => {
    const repo = inPlanAgain();
    const before = sectionLines(repo, 'Decisions');
    addDecision(repo, '--slice', 'S2', '--replaces', 'D1');
    expect(sectionLines(repo, 'Decisions').slice(0, before.length)).toEqual(before);
    addDecision(repo, '--replaces', 'D1');
    expectReplaced(sectionLines(repo, 'Decisions')[0]!, 'D1', 'first', 'D6', [PLANNED]);
  });

  it('is struck through when it applied only to the slice it is replaced for', () => {
    const repo = inPlanAgain();
    write(repo, ['edit', 'D4', '--slice', 'S2']);
    const labelled = sectionLines(repo, 'Decisions').slice(2);
    addDecision(repo, '--slice', 'S1', '--replaces', 'D4');
    expect(sectionLines(repo, 'Decisions').slice(2, 4)).toEqual(labelled);
    addDecision(repo, '--slice', 'S2', '--replaces', 'D4');
    const [old, slice] = sectionLines(repo, 'Decisions').slice(2);
    expectReplaced(old!, 'D4', 'fourth', 'D6', ['[batch-confirmed]']);
    expect(slice).toBe('  - slice: S2');
  });
});

describe('a recorded decision edited to replace another one', () => {
  it('strikes the other one through and stays readable itself', () => {
    const repo = inPlanAgain();
    const [, rejected, recorded] = sectionLines(repo, 'Decisions');
    write(repo, ['edit', 'D4', '--replaces', 'D1']);
    const [old, ...rest] = sectionLines(repo, 'Decisions');
    expectReplaced(old!, 'D1', 'first', 'D4', ['[asked]', PLANNED]);
    expect(rest).toEqual([rejected, recorded, '  - replaces: D1']);
  });

  it('leaves the other one alone while it replaces it for one slice of several', () => {
    const repo = inPlanAgain();
    const [old] = sectionLines(repo, 'Decisions');
    write(repo, ['edit', 'D4', '--slice', 'S2']);
    write(repo, ['edit', 'D4', '--replaces', 'D1']);
    expect(sectionLines(repo, 'Decisions')[0]).toBe(old);
    addDecision(repo);
    write(repo, ['edit', 'D5', '--replaces', 'D1']);
    expectReplaced(sectionLines(repo, 'Decisions')[0]!, 'D1', 'first', 'D5', [PLANNED]);
  });

  it('strikes the other one through when both apply to the same slice only', () => {
    const repo = inPlanAgain();
    write(repo, ['edit', 'D1', '--slice', 'S2']);
    write(repo, ['edit', 'D4', '--slice', 'S2', '--replaces', 'D1']);
    expectReplaced(sectionLines(repo, 'Decisions')[0]!, 'D1', 'first', 'D4', [PLANNED]);
  });

  it('is refused with nothing written when the other one is already replaced', () => {
    const repo = inPlanAgain();
    addDecision(repo, '--replaces', 'D1');
    refused(repo, ['edit', 'D4', '--replaces', 'D1'], /(?=.*\bD1\b).*replaced/s);
  });
});

describe('a replaced criterion', () => {
  it('is struck through in place, keeps its sub-lines and names the new one', () => {
    const repo = inPlanAgain();
    const before = sectionLines(repo, 'Acceptance criteria');
    addCriterion(repo, '--interface', 'src/n.ts', '--replaces', 'AC1');
    const after = sectionLines(repo, 'Acceptance criteria');
    expectReplaced(after[0]!, 'AC1', 'first behavior', 'AC3', ['[repro]', PLANNED]);
    expect(after.slice(1, before.length)).toEqual(before.slice(1));
    expect(after[before.length]).toMatch(/^- AC3 .* newer behavior$/);
    expect(after[before.length + 1]).toBe('  - interface: src/n.ts');
  });

  it('gives its place on every slice line to the new one', () => {
    const repo = inPlanAgain();
    const before = sectionLines(repo, 'Slices');
    addCriterion(repo, '--replaces', 'AC1');
    expect(sectionLines(repo, 'Slices')).toEqual([
      before[0]!.replace('one — AC1', 'one — AC3'),
      before[1]!.replace('AC12, AC1, AC2', 'AC12, AC3, AC2'),
    ]);
  });
});

it('replaced decisions and criteria stay as they are when the stage changes', () => {
  const repo = inPlanAgain();
  addDecision(repo, '--replaces', 'D1');
  addCriterion(repo, '--replaces', 'AC1');
  const entries = () => ['Decisions', 'Acceptance criteria'].map((name) => sectionLines(repo, name));
  const before = entries();
  for (const stage of ['test', 'build', 'review']) lw(repo, ['stage', stage]);
  expect(entries()).toEqual(before);
});

describe('replacing is refused with nothing written', () => {
  it.each(['AC9', 'D1'])('for %s, which is no criterion of the task', (id) => {
    refused(inPlanAgain(), ['add', 'ac', '--replaces', id], new RegExp(`\\b${id}\\b`), 'newer behavior\n');
  });

  it.each([
    ['decision', 'D1', ['add', 'decision', '--tag', 'asked', '--replaces', 'D1']],
    ['criterion', 'AC1', ['add', 'ac', '--replaces', 'AC1']],
  ])('for a %s that is already replaced', (_name, id, args) => {
    const repo = inPlanAgain();
    write(repo, args, 'newer version\n');
    refused(repo, args, new RegExp(`(?=.*\\b${id}\\b).*replaced`, 's'), 'newest version\n');
  });
});
