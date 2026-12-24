import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { expectParts } from './context-fixtures.js';
import {
  FLAT_BODY,
  LARGE_BODY,
  type Run,
  built,
  linkTo,
  mainLog,
  passed,
  pieceText,
  plannedTask,
  reviewed,
  runIn,
} from './finished-work-fixtures.js';

const findingsOf = (n: number) => [`finding-${n}`, `sibling-${n}`, `minor-${n}`];

/** A failed round with one finding of each kind, named after `n`. */
const failed = (run: Run, scope: string | undefined, n: number) =>
  reviewed(
    run,
    'fail',
    scope,
    ['finding', `src/one.ts:${n}: fix — finding-${n}`],
    ['sibling', `src/two.ts:${n} — sibling-${n}`],
    ['minor', `src/three.ts:${n} — minor-${n}; proof`],
  );

const linkLines = (repo: string) => lines(mainLog(repo), '](');

describe.each([
  ['a slice', LARGE_BODY, 'S1', 'S1.md'],
  ['a task without slices', FLAT_BODY, undefined, 'task.md'],
])('the review log of %s', (_name, body, scope, file) => {
  const round = (n: number) => `${scope ? `${scope} ` : ''}R${n}`;

  it('holds one line for each round and the findings of the latest one, with a link to the earlier ones', () => {
    const repo = plannedTask(body);
    const run = runIn(repo);
    if (scope) built(run, scope);
    else for (const stage of ['test', 'build']) run(['stage', stage]);

    failed(run, scope, 1);
    expectParts(mainLog(repo), [`- ${round(1)}: fail`, ...findingsOf(1)]);
    expect(linkLines(repo)).toEqual([]);

    run(['stage', 'build']);
    failed(run, scope, 2);
    run(['stage', 'build']);
    failed(run, scope, 3);
    const log = mainLog(repo);
    expect(lines(log, /^- (?:S1 )?R\d+: /)).toEqual([1, 2, 3].map((n) => `- ${round(n)}: fail — reviewed`));
    expectParts(log, findingsOf(3), [...findingsOf(1), ...findingsOf(2)]);
    expectParts(pieceText(repo, file), [...findingsOf(1), ...findingsOf(2)], findingsOf(3));
    expect(linkLines(repo)).toEqual([expect.stringContaining(linkTo(file))]);
    expectParts(linkLines(repo)[0]!, [round(1), round(2)], [round(3)]);
  });

  it('moves the earlier findings as soon as the newer round is recorded', () => {
    const repo = plannedTask(body);
    const run = runIn(repo);
    if (scope) built(run, scope);
    else for (const stage of ['test', 'build']) run(['stage', stage]);
    failed(run, scope, 1);
    for (const stage of ['build', 'review']) run(['stage', stage]);
    expectParts(mainLog(repo), findingsOf(1));

    run(['add', 'round', ...(scope ? ['--scope', scope] : [])], 'fail — again\n');
    expectParts(mainLog(repo), [`- ${round(1)}: fail`, `- ${round(2)}: fail`], findingsOf(1));
    expectParts(pieceText(repo, file), findingsOf(1));
  });
});

it('one line links to the files with the rounds of finished work, apart from the line for earlier rounds', () => {
  const repo = plannedTask(LARGE_BODY);
  const run = runIn(repo);
  built(run, 'S1');
  passed(run, 'S1');
  built(run, 'S2');
  failed(run, 'S2', 1);
  expect(linkLines(repo)).toEqual([expect.stringContaining(linkTo('S1.md'))]);
  expect(mainLog(repo)).not.toContain('- S1 R1:');

  run(['stage', 'build']);
  failed(run, 'S2', 2);
  expect(linkLines(repo)).toHaveLength(2);
  expect(lines(mainLog(repo), linkTo('S1.md'))).toHaveLength(1);
  expect(lines(mainLog(repo), linkTo('S2.md'), 'S2 R1')).toHaveLength(1);
  expect(lines(mainLog(repo), linkTo('S1.md'), linkTo('S2.md'))).toEqual([]);

  run(['stage', 'build']);
  passed(run, 'S2');
  expect(linkLines(repo)).toHaveLength(1);
  expectParts(linkLines(repo)[0]!, [linkTo('S1.md'), linkTo('S2.md')]);
  expect(mainLog(repo).split('\n')).toHaveLength(1);
});
