import { describe, expect, it } from 'vitest';
import { QUESTION, ask, context, contextTask, expectParts, nextStep, questionParts } from './context-fixtures.js';
import { finding, lw, nextRound, saveFindings, savingTask } from './lw-save-helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';

const TEST = 'Continue /loopwright-test.';
const GOAL_INTAKE_WAIT = 'handing a new goal to a new worktree';
const BUILD = 'Continue /loopwright-build; locked tests must not be edited.';

describe('next step of a new session', () => {
  it('starts with what Build still has to do with a saved report, until Review has begun', () => {
    const { repo } = startedTask(layoutTask());
    lw(repo, ['stage', 'build']);
    lw(repo, ['save', 'report'], 'Deviations: skipped the cache\n');
    expect(nextStep(repo)).toMatch(
      /step 3 of the Build skill \(root cause, deviations.*, blocked checks\), then .*-review/,
    );
    lw(repo, ['stage', 'review']);
    expect(nextStep(repo)).toBe('Continue /loopwright-review.');
  });

  it('is named after a goal was handed to a new worktree, without the questions of that handover', () => {
    const { repo } = contextTask('build');
    lw(repo, ['await-user', GOAL_INTAKE_WAIT]);
    ask(repo, QUESTION);
    expect(nextStep(repo)).toBe(BUILD);
    expectParts(
      context(repo, 'main'),
      ['Finish that and leave this task alone'],
      [...questionParts(QUESTION), 'Waiting on the user'],
    );
  });

  it('is the question the task was waiting on, also after a goal was handed over twice in between', () => {
    const { repo } = contextTask('build');
    lw(repo, ['await-user', 'go back to Plan or patch']);
    ask(repo, QUESTION);
    for (const question of ['Start a new worktree for this goal?', 'And one for the second goal?']) {
      lw(repo, ['await-user', GOAL_INTAKE_WAIT]);
      ask(repo, { ...QUESTION, question });
    }
    expect(nextStep(repo)).toMatch(/^Waiting on the user: go back to Plan or patch /);
    expectParts(
      context(repo, 'main'),
      [...questionParts(QUESTION), 'Finish that and leave this task alone'],
      ['Start a new worktree', 'And one for the second goal'],
    );
    lw(repo, ['resume']);
    lw(repo, ['await-user', GOAL_INTAKE_WAIT]);
    expect(nextStep(repo)).toBe(BUILD);
  });

  it('is Build again when Build restarts after a report, as for a deviation sent back', () => {
    const { repo } = startedTask(layoutTask());
    lw(repo, ['stage', 'build']);
    lw(repo, ['save', 'report'], 'Changes: the widget\n');
    lw(repo, ['stage', 'build']);
    expect(nextStep(repo)).toBe(BUILD);
  });

  it.each([
    ['with slices', () => contextTask('build')],
    [
      'without slices',
      () => {
        const task = startedTask(layoutTask());
        lw(task.repo, ['stage', 'build']);
        return task;
      },
    ],
  ])('stays Test after a go-back to Test of a task %s, also once a first test is locked', (_name, start) => {
    const { repo } = start();
    lw(repo, ['reopen', 'test', 'a locked test is wrong']);
    lw(repo, ['stage', 'test']);
    lw(repo, ['lock', 'a.txt']);
    expect(nextStep(repo)).toBe(TEST);
  });

  it('is Build after a go-back to Plan only once every slice it redoes is tested', () => {
    const { repo } = contextTask('build');
    lw(repo, ['reopen', 'plan', 'the plan is wrong', '--slice', 'S1,S2']);
    lw(repo, ['stage', 'test']);
    lw(repo, ['mark', 'S1', 'tested']);
    expect(nextStep(repo)).toBe(TEST);
    lw(repo, ['mark', 'S2', 'tested']);
    expect(nextStep(repo)).toBe(BUILD);
  });

  it('comes with the criteria and decisions of the slice it works on', () => {
    const { repo } = contextTask('test');
    lw(repo, ['mark', 'S2', 'tested']);
    expect(nextStep(repo)).toBe(BUILD);
    expectParts(
      context(repo, 'main'),
      ['second-slice-behavior', 'second-slice-choice'],
      ['third-slice-behavior', 'third-slice-choice'],
    );
  });

  it('keeps the scope of a failed slice review when a go-back was chosen after it', () => {
    const { repo } = contextTask('review');
    lw(repo, ['verdict', 'fail', '--round', '3']);
    lw(repo, ['add', 'scope-change'], 'the approach is wrong\n');
    expect(nextStep(repo)).toMatch(/reopen plan/);
    expectParts(context(repo, 'main'), ['scope S2', 'second-open-item'], ['third-open-item', 'third-slice-choice']);
  });

  it('is the change review once that review has started', () => {
    const { repo } = savingTask();
    saveFindings(repo, [finding('src/a.ts:3', 'earlier')]);
    nextRound(repo);
    lw(repo, ['stage', 'review']);
    expect(nextStep(repo)).toBe('Continue /loopwright-review.');
  });

  it('is named, not waited on, after the user chose a fresh session', () => {
    const { repo } = startedTask(layoutTask());
    lw(repo, ['stage', 'build']);
    lw(repo, ['await-user', 'switching to a fresh session']);
    expect(nextStep(repo)).toBe(BUILD);
  });
});

describe('a failed review', () => {
  const failedReview = () => {
    const { repo } = savingTask();
    saveFindings(repo, [finding('src/a.ts:3', 'earlier')]);
    nextRound(repo);
    return repo;
  };
  const fixRound = (repo: string) => JSON.parse(lw(repo, ['brief', 'implementer'])).fixRound;

  it('makes the next Build a fix round with its findings', () => {
    const repo = failedReview();
    expect(fixRound(repo)).toBe(true);
    expectParts(context(repo, 'implementer'), ['proof-earlier']);
  });

  it.each(['plan', 'test'])('no longer does after a go-back to %s, though its findings stay saved', (target) => {
    const repo = failedReview();
    lw(repo, ['reopen', target, 'the approach is wrong']);
    lw(repo, ['mark', 'S2', 'tested']);
    lw(repo, ['stage', 'build']);
    expect(fixRound(repo)).toBeUndefined();
    expectParts(context(repo, 'implementer'), [], ['proof-earlier']);
    expectParts(lw(repo, ['saved', 'findings']), ['proof-earlier']);
  });

  it('does so again when the review after the go-back fails', () => {
    const repo = failedReview();
    lw(repo, ['reopen', 'test', 'a locked test is wrong']);
    lw(repo, ['stage', 'review']);
    saveFindings(repo, [finding('src/b.ts:7', 'later')]);
    nextRound(repo);
    expect(fixRound(repo)).toBe(true);
    expectParts(context(repo, 'implementer'), ['proof-later'], ['proof-earlier']);
  });

  it('is no fix round for another slice', () => {
    const repo = failedReview();
    lw(repo, ['mark', 'S2', 'passed']);
    expect(fixRound(repo)).toBeUndefined();
  });
});
