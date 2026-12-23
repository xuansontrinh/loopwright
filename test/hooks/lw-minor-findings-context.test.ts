import { describe, it } from 'vitest';
import { context, contextTask, expectParts } from './context-fixtures.js';
import { finding, lw, nextRound } from './lw-save-helpers.js';
import { failingWith, minorFinding, passingWith, saveVerdict } from './minor-finding-fixtures.js';

const blocking = finding('src/a.ts:3', 'alpha');
const unlikely = minorFinding('src/rare.ts:41', 'unlikely');
const cleanup = minorFinding('src/copy.ts:52', 'cleanup');
const minorParts = [unlikely, cleanup].flatMap((f) => Object.values(f));

/** Build after a failed round in which two passes each reported a minor finding. */
function afterFailedRound(): string {
  const { repo } = contextTask('review');
  saveVerdict(repo, failingWith([blocking], [unlikely]));
  saveVerdict(repo, passingWith([cleanup]));
  nextRound(repo);
  return repo;
}

/** Build after a passed round that had nothing but minor findings. */
function afterPassedRound(): string {
  const { repo } = contextTask('review');
  saveVerdict(repo, passingWith([unlikely, cleanup]));
  lw(repo, ['add', 'round', '--scope', 'S2'], 'pass — 0 blocking, 0 undecided, 0 dropped — x\n');
  lw(repo, ['verdict', 'pass', '--round', '1']);
  lw(repo, ['stage', 'build']);
  return repo;
}

describe('minor findings of a saved verdict', () => {
  it('never reach the implementer, who still gets the blocking finding', () => {
    expectParts(context(afterFailedRound(), 'implementer'), [blocking.proof], minorParts);
  });

  it('never reach a change review, which still gets the earlier blocking finding', () => {
    const repo = afterFailedRound();
    lw(repo, ['stage', 'review']);
    expectParts(context(repo, 'reviewer', '--pass', 'change'), [blocking.proof], minorParts);
  });

  it('stay away from the implementer and the change review after a round that passed', () => {
    const repo = afterPassedRound();
    expectParts(context(repo, 'implementer'), [], minorParts);
    lw(repo, ['stage', 'review']);
    expectParts(context(repo, 'reviewer', '--pass', 'change'), [], minorParts);
  });

  it.each([
    ['a failed round', afterFailedRound],
    ['a passed round', afterPassedRound],
  ])('reach the main thread and saved findings after %s', (_name, build) => {
    const repo = build();
    expectParts(context(repo, 'main'), minorParts);
    expectParts(lw(repo, ['saved', 'findings']), minorParts);
  });
});
