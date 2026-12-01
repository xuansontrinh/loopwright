import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const skill = (name: string) => readFileSync(`${contentRoot()}skills/loopwright-${name}/SKILL.md`, 'utf8');

const review = skill('review');
const done = skill('done');
const afterAPass = review.split('\n## After a pass')[1]!;
const doneCommitRegion = done.split('\n## 3. Commit message and PR description')[1]!.split(/\n## \d+\. Close/)[0]!;

const COMMIT_CALL = /lw\.mjs" commit(?! --prepare)/;

describe.each([
  ['Review, after a slice passes', afterAPass],
  ['Done, after the commit message and PR drafts', doneCommitRegion],
])('%s', (_where, text) => {
  const prepare = text.indexOf('commit --prepare');

  it('prepares the commit, tells how to remove a file, waits for the answer, then commits', () => {
    expect(prepare).toBeGreaterThan(-1);
    const restore = text.indexOf('git restore --staged', prepare);
    const resume = text.indexOf('resume', prepare);
    const commit = text.slice(prepare).search(COMMIT_CALL) + prepare;
    expect(restore).toBeGreaterThan(prepare);
    expect(resume).toBeGreaterThan(restore);
    expect(commit).toBeGreaterThan(resume);
  });

  it('runs await-user just before the question', () => {
    const awaitUser = text.lastIndexOf('await-user', prepare);
    expect(awaitUser).toBeGreaterThan(-1);
    expect(prepare - awaitUser).toBeLessThan(800);
  });

  it('shows the message and commits only on approval, with the message on stdin through a quoted heredoc', () => {
    expect(text).toMatch(/show[^.\n]{0,120}message/i);
    expect(text).toMatch(/approv/i);
    expect(text).toMatch(/lw\.mjs" commit <<'[A-Z_]+'/);
  });

  it('asks retry, skip or commit yourself when the commit fails', () => {
    expect(text).toMatch(/retry/i);
    expect(text).toMatch(/skip/i);
    expect(text).toMatch(/commit (it )?yourself/i);
  });

  it('runs Review again when a hook rewrote files', () => {
    expect(text).toMatch(/rewr[\s\S]{0,300}review (runs )?again|review (runs )?again[\s\S]{0,300}rewr/i);
  });
});

describe('Review offers the slice commit before the continue-here-or-fresh-context question', () => {
  it('puts the commit step ahead of the question', () => {
    const commit = afterAPass.search(COMMIT_CALL);
    const question = afterAPass.search(/continue here/i);
    expect(commit).toBeGreaterThan(-1);
    expect(question).toBeGreaterThan(commit);
  });
});

describe('Done', () => {
  it('commits before it closes the task', () => {
    expect(done.indexOf('commit --prepare')).toBeGreaterThan(done.indexOf('## 3. Commit message and PR description'));
    expect(done.indexOf('commit --prepare')).toBeLessThan(done.indexOf('lw.mjs" done'));
  });

  it('no longer says the user commits instead', () => {
    expect(done).not.toMatch(/you do not commit|do not commit, push|without committing|ready to commit/i);
  });

  it('still says never to push or open the PR', () => {
    expect(done).toMatch(/(never|do not|don't) push/i);
    expect(done).toMatch(/(never|do not|don't)[^.]{0,60}(create|open)[^.]{0,20}PR/i);
  });
});
