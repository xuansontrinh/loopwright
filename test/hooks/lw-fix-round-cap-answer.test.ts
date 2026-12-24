import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from '../helpers.js';
import { sectionOf } from '../skill-text.js';
import { nextStep } from './context-fixtures.js';
import { write } from './lw-write-helpers.js';
import { reviewRound } from './minor-fixes-fixtures.js';
import { failedReview, inBuild, largeSession, nowOf, trailSession } from './progress-trail-fixtures.js';

const outcome = sectionOf(readSkill('review'), 'Outcome');
const RESUME = 'lw.mjs" resume';
const WAITING = expect.stringMatching(/^Waiting on the user: the fix-round cap is reached/);
const CAP = { 'fix-round cap': '1' };

type Session = ReturnType<typeof trailSession>;

/** The part of the skill that says how to record "accept": from its passing round to the verdict. */
const acceptSteps = lines(outcome, /\baccept(?!-)/i)
  .map((l) => /add round.*?verdict pass/.exec(l)?.[0])
  .find(Boolean);

/** Runs `commands` in the order `steps` names them; without steps, only the `resume` that follows every answer. */
function follow(s: Session, steps: string | undefined, commands: Record<string, () => void>) {
  if (!steps) {
    s.lw('resume');
    return [nextStep(s.repo)];
  }
  const missing = Object.keys(commands).filter((c) => !steps.includes(c));
  expect(missing, 'commands the skill does not name').toEqual([]);
  return Object.entries(commands)
    .sort(([a], [b]) => steps.indexOf(a) - steps.indexOf(b))
    .map(([, run]) => {
      run();
      return nextStep(s.repo);
    });
}

const SCOPES = [
  {
    scope: 'a task without slices',
    atCap: () => {
      const s = trailSession(CAP);
      s.lw('stage', 'build');
      reviewRound(s, 'fail', 1);
      s.lw('stage', 'build');
      reviewRound(s, 'fail', 2);
      return s;
    },
    round: ['add', 'round'],
    markPassed: () => {},
    afterPass: 'Run /loopwright-done.',
  },
  {
    scope: 'a slice',
    atCap: () => {
      const s = largeSession(CAP);
      inBuild(s);
      failedReview(s, 1);
      s.lw('stage', 'build');
      failedReview(s, 2);
      return s;
    },
    round: ['add', 'round', '--scope', 'S1'],
    markPassed: (s: Session) => s.lw('mark', 'S1', 'passed'),
    afterPass: 'Continue /loopwright-test.',
  },
];

describe.each(SCOPES)('the answer at the fix-round cap on $scope', ({ atCap, round, markPassed, afterPass }) => {
  const asked = () => {
    const s = atCap();
    s.lw('await-user', 'the fix-round cap is reached');
    return s;
  };

  it('"accept" keeps the task waiting until the passing verdict, then the task moves on', () => {
    const s = asked();
    const seen = follow(s, acceptSteps, {
      'add round': () => write(s.repo, round, 'pass — 0 blocking, 0 undecided, 0 dropped — accepted as is\n'),
      'add finding': () => write(s.repo, ['add', 'finding'], 'src/a.ts:3: dismissed — rare enough\n'),
      'add followup': () => write(s.repo, ['add', 'followup'], 'src/a.ts:3 — the empty name is shown twice\n'),
      'verdict pass': () => {
        s.lw('verdict', 'pass', '--round', '3');
        markPassed(s);
      },
    });
    expect(seen).toEqual([WAITING, WAITING, WAITING, afterPass]);
    expect(acceptSteps).toMatch(/`<location>: dismissed/);
  });

  it('"fix by hand" keeps the task waiting for the hand fix, then goes on with Review', () => {
    const s = asked();
    const step = lines(outcome, /by hand/i, /await-user "[^"]*hand[^"]*"/i)[0];
    const reason = /await-user "([^"]*hand[^"]*)"/i.exec(step ?? '')?.[1];
    s.lw(...(reason ? ['await-user', reason] : ['resume']));
    expect(nextStep(s.repo)).toMatch(/^Waiting on the user: .*hand/i);
    expect(step!.slice(step!.indexOf(reason!))).toMatch(/\breview\b/i);

    s.lw('stage', 'review');
    expect(nextStep(s.repo)).toBe('Continue /loopwright-review.');
  });

  it('"raise the cap" sets the new cap while the task still waits, then goes on with Build', () => {
    const s = asked();
    const step = lines(outcome, 'set "fix-round cap" <n>')[0]!;
    const seen = follow(s, step.includes(RESUME) ? step : undefined, {
      'set "fix-round cap"': () => s.lw('set', 'fix-round cap', '4'),
      [RESUME]: () => s.lw('resume'),
    });
    expect(seen).toEqual([WAITING, 'Continue /loopwright-build; locked tests must not be edited.']);
    expect(nowOf(s.lw('stage', 'build'))).toContain('fix round 2 of 4');
  });
});

describe('review diagram at the fix-round cap', () => {
  const diagram = sectionOf(readRepoFile('docs/workflow.md'), 'Review, step by step')
    .split('```mermaid')[1]!
    .split('```')[0]!;
  const SHAPE = /(\w+)(?:\(\[|\{\{|\{|\[)"([^"]*)"(?:\]\)|\}\}|\}|\])/g;
  const labels = new Map([...diagram.matchAll(SHAPE)].map((m) => [m[1]!, m[2]!]));
  const edges = lines(diagram.replace(SHAPE, '$1'), '-->').flatMap((line) => {
    const parts = line.trim().split(/ *--> */);
    return parts.slice(1).map((part, i) => {
      const [from, label = ''] = parts[i]!.split(' -- ');
      return { from: from!, label, to: part.split(' -- ')[0]! };
    });
  });

  /** The labels of the boxes that follow `id` up to the next decision or question. */
  function pathFrom(id: string): string {
    const next = edges.filter((e) => e.from === id);
    const label = labels.get(id) ?? id;
    return next.length === 1 ? `${label}\n${pathFrom(next[0]!.to)}` : label;
  }

  const cap = edges.find((e) => /yes/.test(e.label) && /Fix rounds used/.test(labels.get(e.from) ?? ''))!;

  it.each([
    ['accept', /\baccept/i, /Record verdict pass/],
    ['fix by hand', /hand/i, /review/i],
    ['raise the cap', /raise/i, /Build fix round/],
    ['go back to Plan', /back to Plan/i, /Plan again/],
  ])('shows where "%s" leads', (_name, answer, target) => {
    const edge = edges.find((e) => e.from === cap.to && answer.test(e.label));
    expect(edge, 'an arrow for the answer').toBeDefined();
    expect(pathFrom(edge!.to)).toMatch(target);
  });
});
