import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { BUG_REPORT, GOAL, ROOT_CAUSE, context, contextTask, expectParts } from './context-fixtures.js';
import { finding, lw, nextRound, saveEach, saveFindings } from './lw-save-helpers.js';
import { refusesWith } from './refusal-helpers.js';

const LOG_TEXT = ['round-one-summary', 'first-finding-reason'];
const parts = ({ location, expectation, proof }: ReturnType<typeof finding>) => [location, expectation, proof];
const [alpha, dismissed, charlie] = [
  finding('src/a.ts:3', 'alpha'),
  finding('src/a.ts:33', 'bravo'),
  finding('src/b.ts:7', 'charlie'),
];

/** The current slice's first review round failed, the user dismissed one of its findings, and Build runs again. */
function fixRound(): string {
  const { repo } = contextTask('review');
  saveFindings(repo, [alpha, dismissed], [charlie]);
  nextRound(repo);
  lw(repo, ['add', 'finding'], `${dismissed.location}: dismissed — the user keeps it\n`);
  lw(repo, ['save', 'report'], 'Changes: marker-report\n');
  lw(repo, ['save', 'note'], 'Half done: marker-note\n');
  return repo;
}

describe('every role', () => {
  it.each([
    ['tester', 'test'],
    ['implementer', 'build'],
    ['reviewer', 'review'],
  ] as const)("gives %s the goal and the current slice's criteria", (role, stage) => {
    expectParts(
      context(contextTask(stage).repo, role),
      [...GOAL, 'second-slice-behavior', 'src/two.ts', 'test/two.test.ts', 'also-second-behavior'],
      ['third-slice-behavior'],
    );
  });

  it.each([
    ['tester', 'test', []],
    ['implementer', 'build', []],
    ['reviewer', 'review', []],
    ['reviewer', 'review', ['--pass', 'blind']],
    ['reviewer', 'review', ['--pass', 'change']],
    ['reviewer', 'review', ['--pass', 'second']],
  ] as const)('gives %s in %s %j the whole bug report and root cause of a fix task', (role, stage, pass) => {
    const { repo } = contextTask(stage, { fix: true });
    saveEach(repo);
    expectParts(context(repo, role, ...pass), [BUG_REPORT, ROOT_CAUSE]);
  });
});

describe('what each role may see', () => {
  it('gives the tester no report, findings or handoff note', () => {
    const { repo } = contextTask('test');
    saveEach(repo);
    expectParts(context(repo, 'tester'), [], ['marker-', ...LOG_TEXT]);
  });

  it('gives the implementer the handoff note and the findings to fix, without dismissed ones', () => {
    expectParts(context(fixRound(), 'implementer'), ['marker-note', ...parts(alpha)], [dismissed.proof]);
  });

  it.each([[[]], [['--pass', 'blind']]])(
    'gives a blind reviewer (%j) no findings, report or note and says the report is withheld',
    (pass) => {
      const repo = fixRound();
      lw(repo, ['stage', 'review']);
      const out = context(repo, 'reviewer', ...pass);
      expectParts(out, [], ['marker-', 'proof-', ...LOG_TEXT]);
      expect(lines(out, /report/i, /withheld/i)).not.toEqual([]);
    },
  );

  it('gives a change review the earlier findings without dismissed ones, and no report or note', () => {
    const repo = fixRound();
    lw(repo, ['stage', 'review']);
    expectParts(
      context(repo, 'reviewer', '--pass', 'change'),
      [...parts(alpha), ...parts(charlie)],
      [dismissed.proof, 'marker-report', 'marker-note'],
    );
  });

  it('gives a second pass the implementer report word for word, and no note', () => {
    const { repo } = contextTask('review');
    const report = 'Changes: src/two.ts\n\n  tests run: `npm test`, 4 passed\nDeviations: none';
    lw(repo, ['save', 'report'], `${report}\n`);
    lw(repo, ['save', 'note'], 'Half done: marker-note\n');
    expectParts(context(repo, 'reviewer', '--pass', 'second'), [report], ['marker-note']);
  });
});

describe('context refuses what it would not use', () => {
  it.each([
    [['context'], /context/],
    [['context', 'nobody'], /nobody/],
    [['context', 'main', 'zzextra'], /zzextra/],
    [['context', 'main', '--pass', 'second'], /--pass/],
    [['context', 'tester', '--pass', 'second'], /--pass/],
    [['context', 'implementer', '--pass', 'second'], /--pass/],
    [['context', 'reviewer', '--pass', 'later'], /later/],
    [['context', 'reviewer', '--pass'], /--pass/],
  ])('%j says why and changes nothing', (args, message) => {
    refusesWith(contextTask('review').repo, args, message);
  });
});
