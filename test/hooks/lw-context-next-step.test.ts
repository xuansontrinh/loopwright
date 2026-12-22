import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { context, contextTask } from './context-fixtures.js';
import { finding, lw, logRound, nextRound, roundMark, saveFindings, savingTask } from './lw-save-helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';

/** The stage skills named above the first section: the ones a new session is sent to. */
const nextSkills = (repo: string) => [
  ...new Set(
    context(repo, 'main')
      .split('\n## ')[0]!
      .match(/loopwright-(plan|test|build|review|done)\b/g),
  ),
];

const report = (repo: string) => lw(repo, ['save', 'report'], 'Changes: the widget\n');

const passRound = (repo: string, ...scope: string[]) => {
  lw(repo, ['add', 'round', ...scope], 'pass — 0 blocking, 0 undecided, 0 dropped — x\n');
  lw(repo, ['verdict', 'pass', '--round', '1']);
};

describe('next step of a new session', () => {
  it('is Review once the implementer has reported', () => {
    const { repo } = startedTask(layoutTask());
    lw(repo, ['stage', 'build']);
    expect(nextSkills(repo)).toEqual(['loopwright-build']);
    report(repo);
    expect(nextSkills(repo)).toEqual(['loopwright-review']);
  });

  it('is the fix round after a failed review, with the findings to fix', () => {
    const { repo } = savingTask();
    report(repo);
    lw(repo, ['stage', 'review']);
    saveFindings(repo, [finding('src/a.ts:3', 'earlier')]);
    logRound(repo);
    lw(repo, ['verdict', 'fail', '--round', '1']);
    expect(nextSkills(repo)).toEqual(['loopwright-build']);
    expect(context(repo, 'main')).toContain('expects-earlier');
  });

  it('is a change review with the earlier findings once a fix round has reported', () => {
    const { repo } = savingTask();
    report(repo);
    saveFindings(repo, [finding('src/a.ts:3', 'earlier')]);
    nextRound(repo);
    expect(nextSkills(repo)).toEqual(['loopwright-build']);
    report(repo);
    expect(nextSkills(repo)).toEqual(['loopwright-review']);
    expect(JSON.parse(lw(repo, ['brief', 'reviewer'])).reviewed).toEqual({ round: 1 });
    expect(context(repo, 'reviewer', '--pass', 'change')).toContain('expects-earlier');
    expect(lw(repo, ['saved', 'findings'])).toMatch(roundMark(1));
  });

  it('is Done after a passing review of a task without slices, and Review again once the code changes', () => {
    const { repo } = startedTask(layoutTask());
    lw(repo, ['stage', 'build']);
    lw(repo, ['stage', 'review']);
    passRound(repo);
    expect(nextSkills(repo)).toEqual(['loopwright-done']);
    writeFileSync(join(repo, 'a.txt'), 'changed after the review\n');
    expect(nextSkills(repo)).toEqual(['loopwright-review']);
  });

  it("is the next slice's Test once a reviewed slice is marked passed, then that slice's Build", () => {
    const { repo } = contextTask('review');
    passRound(repo, '--scope', 'S2');
    expect(nextSkills(repo)).toEqual(['loopwright-review']);
    lw(repo, ['mark', 'S2', 'passed']);
    expect(nextSkills(repo)).toEqual(['loopwright-test']);
    lw(repo, ['stage', 'test']);
    lw(repo, ['mark', 'S3', 'tested']);
    expect(nextSkills(repo)).toEqual(['loopwright-build']);
  });

  it("is Build once a slice's tests are written, but Test for a tested slice sent back to Test", () => {
    const { repo } = contextTask('test');
    lw(repo, ['mark', 'S2', 'tested']);
    expect(nextSkills(repo)).toEqual(['loopwright-build']);
    lw(repo, ['stage', 'build']);
    lw(repo, ['reopen', 'test', 'a locked test is wrong', '--slice', 'S2']);
    expect(nextSkills(repo)).toEqual(['loopwright-test']);
  });

  it('is the whole-branch review after the last slice, and Done after that review', () => {
    const { repo } = savingTask();
    lw(repo, ['stage', 'review']);
    passRound(repo, '--scope', 'S2');
    lw(repo, ['mark', 'S2', 'passed']);
    expect(nextSkills(repo)).toEqual(['loopwright-review']);
    passRound(repo, '--scope', 'whole');
    expect(nextSkills(repo)).toEqual(['loopwright-done']);
  });
});
