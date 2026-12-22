import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { context, contextTask, expectParts } from './context-fixtures.js';
import { finding, lw, saveFindings } from './lw-save-helpers.js';
import { refusesWith } from './refusal-helpers.js';
import { restore } from './restore-helpers.js';

describe('saved texts in the starting context', () => {
  it('gives the implementer an undecided finding only once the user chose to fix it', () => {
    const { repo } = contextTask('review');
    const [blocking, fixed, unasked] = [
      finding('src/a.ts:3', 'alpha'),
      finding('src/b.ts:7', 'bravo'),
      finding('src/c.ts:9', 'charlie'),
    ];
    saveFindings(repo, [blocking], [fixed, unasked]);
    lw(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking, 2 undecided, 0 dropped — x\n');
    lw(repo, ['add', 'finding'], `${fixed.location}: fix — the user wants it\n`);
    expectParts(context(repo, 'implementer'), [blocking.proof, fixed.proof], [unasked.proof]);
  });

  it("keeps another slice's findings and report from the helpers but not from the main thread", () => {
    const { repo } = contextTask('review');
    saveFindings(repo, [finding('src/a.ts:3', 'alpha')]);
    lw(repo, ['save', 'report'], 'Changes: marker-report\n');
    lw(repo, ['mark', 'S2', 'passed']);
    lw(repo, ['mark', 'S3', 'tested']);
    expectParts(context(repo, 'implementer'), [], ['proof-alpha']);
    expectParts(context(repo, 'reviewer', '--pass', 'change'), [], ['proof-alpha']);
    expectParts(context(repo, 'reviewer', '--pass', 'second'), [], ['marker-report']);
    expectParts(context(repo, 'main'), ['proof-alpha', 'saved report']);
  });
});

describe("the user's approval of an undecided finding", () => {
  const implementerGets = (repo: string, present: string[], absent: string[]) =>
    expectParts(context(repo, 'implementer'), present, absent);

  it('does not carry over from another slice or an earlier round at the same location', () => {
    const { repo } = contextTask('review');
    const logRound = () => lw(repo, ['add', 'round', '--scope', 'S2'], 'fail — 0 blocking, 1 undecided — x\n');
    // The fixture's first slice already logged `src/a.ts:3: fix`.
    saveFindings(repo, [], [finding('src/a.ts:3', 'alpha')]);
    implementerGets(repo, [], ['proof-alpha']);
    logRound();
    lw(repo, ['add', 'finding'], 'src/a.ts:3: fix — wanted\n');
    implementerGets(repo, ['proof-alpha'], []);
    saveFindings(repo, [], [finding('src/a.ts:3', 'bravo')]);
    logRound();
    implementerGets(repo, [], ['proof-alpha', 'proof-bravo']);
  });
});

describe('a sub-line that starts with an id', () => {
  const extraDecisions = ['- D7 🙋 [asked] parent-choice', '  - slice: S3', '  - D9 is a reference'];

  it('is not a decision of its own', () => {
    const { repo } = contextTask('build', { extraDecisions });
    expectParts(context(repo, 'implementer'), [], ['D9', 'is a reference']);
    refusesWith(repo, ['show', 'D9'], /D9/);
  });
});

describe('a task file with CRLF line endings', () => {
  it('gives tasks the goal without its quote marks', () => {
    const { repo, file } = contextTask('build');
    lw(repo, ['section', 'Goal', '--set'], 'Ship it.\n\nKeep the old links.\n');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
    const { inProgress } = JSON.parse(lw(repo, ['tasks']));
    expect(inProgress[0].goal).toBe('Ship it.\n\nKeep the old links.');
  });
});

describe('with the task file gone', () => {
  it('still gives the next step, in the command and after compaction', () => {
    const { repo, file } = contextTask('build');
    rmSync(file);
    const parts = ['The task file is missing.', 'Continue /loopwright-build'];
    expectParts(context(repo, 'main'), parts);
    expectParts(restore(repo), parts);
  });
});
