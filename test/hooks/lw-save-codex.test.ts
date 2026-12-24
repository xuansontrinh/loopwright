import { describe, expect, it } from 'vitest';
import { codexWith } from './codex-script.js';
import { runLw } from './helpers.js';
import {
  contextFailure,
  finding,
  loopwrightFiles,
  lw,
  roundMark,
  saveFindings,
  savingTask,
  sliceMark,
  verdictWith,
} from './lw-save-helpers.js';

const verdict = verdictWith([finding('src/a.ts:3', 'alpha')]);
const WRITE = `fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(verdict))});`;

function codexReview(exec: string) {
  const { repo } = savingTask();
  lw(repo, ['stage', 'review']);
  const run = () => {
    const r = runLw(repo, ['codex-review'], 'prompt\n', { PATH: codexWith(exec) });
    expect(r.code, r.stderr).toBe(0);
    return JSON.parse(r.stdout);
  };
  return { repo, run };
}

const leftovers = (repo: string) => loopwrightFiles(repo).filter((p) => p.endsWith('codex-review.json'));

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review saves its result', () => {
  it('saves the findings with their slice and round', () => {
    const { repo, run } = codexReview(WRITE);
    expect(run().verdict).toEqual(verdict);
    const printed = lw(repo, ['saved', 'findings']);
    for (const part of ['src/a.ts:3', 'expects-alpha', 'proof-alpha']) expect(printed).toContain(part);
    expect(printed).toMatch(sliceMark);
    expect(printed).toMatch(roundMark(1));
  });

  it('keeps them together with the findings of another pass in the round', () => {
    const { repo, run } = codexReview(WRITE);
    saveFindings(repo, [finding('src/b.ts:7', 'bravo')]);
    run();
    const printed = lw(repo, ['saved', 'findings']);
    expect(printed).toContain('proof-alpha');
    expect(printed).toContain('proof-bravo');
  });

  it('prints but does not save the result of a reviewer that could not load its starting context', () => {
    const failure = contextFailure();
    const { repo, run } = codexReview(`fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(failure))});`);
    expect(run().verdict).toEqual(failure);
    expect(lw(repo, ['saved', 'findings'])).toBe('no saved findings\n');
  });

  it('leaves no codex-review.json after a good run', () => {
    const { repo, run } = codexReview(WRITE);
    expect(run().verdict).toEqual(verdict);
    expect(leftovers(repo)).toEqual([]);
  });

  it.each([
    ['codex exits non-zero', `${WRITE} process.exit(2);`],
    ['codex writes text that is not JSON', `fs.writeFileSync(out, 'looks fine');`],
    ['codex writes JSON that is not a verdict', `fs.writeFileSync(out, '{"pass":"yes"}');`],
    ['codex changes a file', `${WRITE} fs.writeFileSync('a.txt', 'edited');`],
  ])('leaves no codex-review.json and keeps the saved findings when %s', (_name, exec) => {
    const { repo, run } = codexReview(exec);
    saveFindings(repo, [finding('src/b.ts:7', 'bravo')]);
    const before = lw(repo, ['saved', 'findings']);
    expect(run().error).toMatch(/\S/);
    expect(leftovers(repo)).toEqual([]);
    expect(lw(repo, ['saved', 'findings'])).toBe(before);
  });
});
