import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUG_REPORT, GOAL, ROOT_CAUSE, context, contextTask, expectParts, listing } from './context-fixtures.js';
import { git } from './helpers.js';
import { finding, lw, saveFindings } from './lw-save-helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';
import { flatTask } from './work-items-fixtures.js';

const SHOW_COMMAND = /lw\.mjs["']? show\b/;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const filler = 'so that every reader of the widget gets the same result on each device';

describe('context main', () => {
  it('prints the whole goal', () => {
    expectParts(context(contextTask('build').repo, 'main'), GOAL);
  });

  it('prints the whole bug report and root cause of a fix task word for word', () => {
    expectParts(context(contextTask('build', { fix: true }).repo, 'main'), [BUG_REPORT, ROOT_CAUSE]);
  });

  it('prints the settings', () => {
    const { repo } = contextTask('build');
    const out = context(repo, 'main');
    for (const setting of [/tier: large/, /profile: thorough/, /two-pass: off/, /fix-round cap: 3/])
      expect(out).toMatch(setting);
    expectParts(out, ['npm run verify-all', git(repo, ['rev-parse', 'HEAD']).trim().slice(0, 7)]);
  });

  it.each(['plan', 'test', 'build', 'review'] as const)('names the next step of a task in %s', (stage) => {
    expect(context(contextTask(stage).repo, 'main')).toContain(`loopwright-${stage}`);
  });

  it("prints the current slice's criteria and open work items and no other slice's", () => {
    const out = context(contextTask('build').repo, 'main');
    expectParts(
      out,
      ['second-slice-behavior', 'src/two.ts', 'test/two.test.ts', 'also-second-behavior', 'second-open-item'],
      ['first-slice-behavior', 'third-slice-behavior', 'third-open-item'],
    );
    expect(out).toMatch(/\bS2\b/);
  });

  it('lists what it left out by id and names the command that looks it up', () => {
    const out = context(contextTask('build').repo, 'main');
    expectParts(out, [], ['rejected-option-text', 'first-done-item', 'second-done-item']);
    for (const id of ['AC1', 'AC4', 'W1', 'W2', 'D1', 'D4', 'D6']) expect(listing(out, id)).not.toEqual([]);
    expect(out).toMatch(SHOW_COMMAND);
  });

  it('prints the saved findings and the handoff note word for word', () => {
    const { repo } = contextTask('review');
    const blocking = finding('src/a.ts:3', 'alpha');
    saveFindings(repo, [blocking]);
    const note = 'Half done: the parser\n  still drops `$HOME`';
    lw(repo, ['save', 'note'], `${note}\n`);
    expectParts(context(repo, 'main'), [blocking.location, blocking.expectation, blocking.proof, note]);
  });

  it('prints a question the task file still holds open', () => {
    expect(context(contextTask('build').repo, 'main')).toContain('pending-question-text?');
  });

  it('prints the criteria of every slice at the whole-branch review', () => {
    expectParts(context(contextTask('review', { whole: true }).repo, 'main'), [
      'first-slice-behavior',
      'second-slice-behavior',
      'also-second-behavior',
      'third-slice-behavior',
    ]);
  });

  it('prints every criterion and open work item of a task without slices', () => {
    const { repo } = flatTask(['- W1 ✅ flat-done-item', '- W2 ⬜ flat-open-item']);
    const out = context(repo, 'main');
    expectParts(out, ['Ship the widget.', 'the widget ships', 'flat-open-item'], ['flat-done-item']);
    expect(listing(out, 'W1')).not.toEqual([]);
  });

  it('is at most half the size of a task file with 150 decisions and 250 finished work items', () => {
    const decisions = range(1, 150).flatMap((n) => [
      `- D${n} 🙋 [asked] decision-${n}: keep the reader's choice ${filler}`,
      `  - rejected: ask again on each visit, because it is one more step ${filler}`,
      `  - rejected: store it on the server, because it needs an account ${filler}`,
    ]);
    const criteria = range(1, 30).map((n) => `- AC${n} criterion-${n}: the widget answers ${filler}`);
    const slices = range(1, 5).flatMap((s) => [
      `- S${s} ✅ [passed] slice ${s} — ${range(s * 5 - 4, s * 5)
        .map((n) => `AC${n}`)
        .join(', ')}`,
      ...range(s * 50 - 49, s * 50).map((n) => `  - W${n} ✅ finished-item-${n}: change the widget ${filler}`),
    ]);
    const body = [
      '## 🎯 Goal',
      'Ship the widget.',
      '## ⚖️ Decisions',
      decisions.join('\n'),
      '## 🧪 Acceptance criteria',
      criteria.join('\n'),
      '## 🧩 Slices',
      [...slices, '- S6 🧪 [tested] last — AC26, AC27, AC28, AC29, AC30', '  - W251 ⬜ last-open-item'].join('\n'),
    ].join('\n\n');
    const { repo, file } = startedTask(layoutTask({ settings: { tier: 'large' }, body: `${body}\n` }));
    lw(repo, ['stage', 'build']);
    const out = context(repo, 'main');
    for (const n of range(1, 150)) expect(out).toContain(`decision-${n}:`);
    for (const n of range(1, 250)) expect(out).toMatch(new RegExp(`\\bW${n}\\b`));
    expectParts(out, ['last-open-item', 'criterion-30:'], ['finished-item-']);
    expect(Buffer.byteLength(out)).toBeLessThanOrEqual(Buffer.byteLength(readFileSync(file, 'utf8')) / 2);
  });
});
