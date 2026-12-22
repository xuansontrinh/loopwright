import { describe, expect, it } from 'vitest';
import {
  KINDS,
  filesHolding,
  finding,
  lw,
  nextRound,
  roundMark,
  saveEach,
  saveFindings,
  savedEach,
  savingTask,
  sliceMark,
} from './lw-save-helpers.js';

const REPORT = [
  'Changes: src/a.ts, the "empty input" branch',
  '',
  '  indented: `code` with $HOME and \\n left as typed',
  '```',
  '- D9 looks like a list entry',
  '## looks like a heading',
  '```',
  'Deviations: none, naïve café',
].join('\n');

describe('save keeps each text word for word', () => {
  it.each(['report', 'note'] as const)('prints the saved %s as it was given', (kind) => {
    const { repo } = savingTask();
    lw(repo, ['save', kind], `${REPORT}\n`);
    expect(lw(repo, ['saved', kind])).toContain(REPORT);
  });

  it('prints every saved blocking and undecided finding with its location, expectation and proof', () => {
    const { repo } = savingTask();
    const blocking = finding('src/a.ts:3', 'alpha');
    const undecided = finding('src/b.ts:7', 'bravo');
    saveFindings(repo, [blocking], [undecided]);
    const printed = lw(repo, ['saved', 'findings']);
    for (const { location, expectation, proof } of [blocking, undecided])
      for (const part of [location, expectation, proof]) expect(printed).toContain(part);
  });

  it('keeps all three kinds in one folder of their own under .loopwright', () => {
    const { repo } = savingTask();
    saveEach(repo);
    const paths = KINDS.map((kind) => filesHolding(repo, `marker-${kind}`));
    for (const found of paths) expect(found).not.toEqual([]);
    const folders = new Set(paths.flat().map((p) => (p.includes('/') ? p.split('/')[0] : '.')));
    expect([...folders]).toHaveLength(1);
    expect(['.', 'tasks', 'state', 'explore']).not.toContain([...folders][0]);
  });
});

describe('each save is marked with its slice and review round', () => {
  it.each(KINDS)('marks the saved %s with the slice and round it was saved in', (kind) => {
    const { repo } = savingTask();
    saveEach(repo);
    const first = lw(repo, ['saved', kind]);
    expect(first).toMatch(sliceMark);
    expect(first).toMatch(roundMark(1));
    nextRound(repo);
    expect(lw(repo, ['saved', kind])).toBe(first);
  });

  it('marks what a fix round saves with the next round', () => {
    const { repo } = savingTask();
    nextRound(repo);
    saveEach(repo);
    for (const printed of savedEach(repo)) {
      expect(printed).toMatch(sliceMark);
      expect(printed).toMatch(roundMark(2));
    }
  });
});

describe('a save replaces the last one of its kind', () => {
  it.each(['report', 'note'] as const)('keeps only the newest %s and leaves the other kinds', (kind) => {
    const { repo } = savingTask();
    saveEach(repo);
    lw(repo, ['save', kind], 'newer text\n');
    const printed = lw(repo, ['saved', kind]);
    expect(printed).toContain('newer text');
    expect(printed).not.toContain(`marker-${kind}`);
    expect(filesHolding(repo, `marker-${kind}`)).toEqual([]);
    for (const other of KINDS.filter((k) => k !== kind))
      expect(lw(repo, ['saved', other])).toContain(`marker-${other}`);
  });

  it('keeps the findings of several passes in one round together', () => {
    const { repo } = savingTask();
    lw(repo, ['stage', 'review']);
    saveFindings(repo, [finding('src/a.ts:3', 'alpha')]);
    saveFindings(repo, [finding('src/b.ts:7', 'bravo')]);
    const printed = lw(repo, ['saved', 'findings']);
    expect(printed).toContain('proof-alpha');
    expect(printed).toContain('proof-bravo');
  });

  it('drops the findings of the earlier round when the next round saves its own', () => {
    const { repo } = savingTask();
    saveFindings(repo, [finding('src/a.ts:3', 'alpha')]);
    nextRound(repo);
    lw(repo, ['stage', 'review']);
    saveFindings(repo, [finding('src/b.ts:7', 'bravo')]);
    const printed = lw(repo, ['saved', 'findings']);
    expect(printed).toContain('proof-bravo');
    expect(printed).not.toContain('proof-alpha');
    expect(filesHolding(repo, 'proof-alpha')).toEqual([]);
  });
});

describe('saved texts last as long as the task', () => {
  it.each([
    ['a go-back to Test', ['reopen', 'test', 'a test is wrong']],
    ['a go-back to Plan', ['reopen', 'plan', 'the scope grew']],
    ['a forced restart', ['start', 'tasks/t.md', '--force']],
  ])('keeps them through %s', (_name, command) => {
    const { repo } = savingTask();
    saveEach(repo);
    const before = savedEach(repo);
    lw(repo, command);
    expect(savedEach(repo)).toEqual(before);
  });

  it('deletes them at done', () => {
    const { repo } = savingTask();
    saveEach(repo);
    lw(repo, ['done']);
    for (const kind of KINDS) expect(filesHolding(repo, `marker-${kind}`)).toEqual([]);
  });
});
