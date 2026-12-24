import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readSkill } from '../helpers.js';
import { itemsOf, sectionOf } from '../skill-text.js';
import { context, nextStep } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { write } from './lw-write-helpers.js';
import { trailSession } from './progress-trail-fixtures.js';

const REASON = 'the empty name must be refused instead';

const step = itemsOf(sectionOf(readSkill('build'), 'Steps')).find((i) => i.includes('"deviations in build"'))!;
const reopen = /lw\.mjs" (resume && node "[^"]*lw\.mjs" )?reopen <plan\|test>/.exec(step)!;
const before = step.slice(0, reopen.index);
const recordAt = before.lastIndexOf('add decision');

function askedAboutDeviation() {
  const s = trailSession();
  s.lw('stage', 'test');
  s.lw('lock', 'a.txt');
  s.lw('stage', 'build');
  s.lw('await-user', 'deviations in build');
  return s;
}

describe('a go-back chosen for a deviation in Build', () => {
  it('is recorded with its target before the skill runs `resume` and `reopen`', () => {
    expect(recordAt, 'a decision recorded before the go-back').toBeGreaterThan(-1);
    expect(before.slice(Math.max(0, recordAt - 300))).toMatch(/\bPlan\b.{0,12}\bTest\b/i);
  });

  it.each(['Plan', 'Test'])("to %s stays an open question until it runs, and counts as the user's choice", (target) => {
    const s = askedAboutDeviation();
    const decision = `The task goes back to ${target}: ${REASON}`;
    if (recordAt > -1) write(s.repo, ['add', 'decision', '--tag', 'asked', '--from', 'Implementer'], `${decision}\n`);
    if (!reopen[1]) s.lw('resume');
    expect(nextStep(s.repo)).toMatch(/^Waiting on the user: deviations in build/);
    expect(context(s.repo, 'main')).toContain(decision);

    s.lw('resume');
    s.lw('reopen', target.toLowerCase(), REASON);
    expect(nextStep(s.repo)).toMatch(new RegExp(`^Continue /loopwright-${target.toLowerCase()}\\b`));

    s.lw('stage', 'test');
    writeFileSync(join(s.repo, 'a.txt'), 'rewritten\n');
    s.lw('lock', 'a.txt');
    s.lw('stage', 'build');
    const locks = JSON.parse(lw(s.repo, ['check-locks']));
    expect(locks.relockedAfterReopen).toEqual([{ path: 'a.txt', reason: REASON }]);
    expect(locks.lockedAfterBuild).toEqual([]);
  });
});
