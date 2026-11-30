import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { MARKS, layoutTask, nowLine, progressOf, stageLine, startedTask } from './task-file-fixtures.js';

const { finished, running, paused, notStarted } = MARKS;

/** A started task whose progress list is read after each command. */
function session(settings: Record<string, string | null> = {}) {
  const { repo, file } = startedTask(layoutTask({ settings }));
  const lw = (...args: string[]) => {
    const r = runLw(repo, args);
    expect(r.code, r.stderr).toBe(0);
    return progressOf(readFileSync(file, 'utf8'));
  };
  return { repo, file, lw };
}

describe('progress list after stage', () => {
  it('shows the running stage in bold, earlier stages finished and later ones not started', () => {
    const { lw } = session();
    const expected: Record<string, string[]> = {
      test: [finished, running, notStarted, notStarted, notStarted],
      build: [finished, finished, running, notStarted, notStarted],
      review: [finished, finished, finished, running, notStarted],
    };
    for (const stage of ['test', 'build', 'review']) {
      const lines = lw('stage', stage);
      const names = ['Plan', 'Test', 'Build', 'Review', 'Done'];
      names.forEach((name, i) => {
        const mark = expected[stage]![i]!;
        const line = stageLine(lines, name);
        expect(line.startsWith(`- ${mark} `), `${name} at stage ${stage}: ${line}`).toBe(true);
        expect(line.includes(`**${name}**`)).toBe(mark === running);
      });
      expect(nowLine(lines)).toBe(`${running} **Now: ${stage[0]!.toUpperCase()}${stage.slice(1)}**`);
    }
  });

  it('says Plan is confirmed when the settings say so', () => {
    const { lw } = session({ plan: 'confirmed' });
    expect(stageLine(lw('stage', 'test'), 'Plan')).toContain('confirmed');
  });

  it('counts the frozen test files on the Test line', () => {
    const { repo, lw } = session();
    lw('stage', 'test');
    mkdirSync(join(repo, 'test'));
    for (const f of ['test/a.test.ts', 'test/b.test.ts']) writeFileSync(join(repo, f), 'x\n');
    lw('lock', 'test/a.test.ts', 'test/b.test.ts');
    expect(stageLine(lw('stage', 'build'), 'Test')).toContain('2 test files frozen');
  });

  it('says no test files are frozen yet while Test runs with nothing frozen', () => {
    const { lw } = session();
    expect(stageLine(lw('stage', 'test'), 'Test')).toContain('no test files frozen yet');
  });

  it('says one test file frozen, not files, after a single lock', () => {
    const { repo, lw } = session();
    lw('stage', 'test');
    mkdirSync(join(repo, 'test'));
    writeFileSync(join(repo, 'test/a.test.ts'), 'x\n');
    lw('lock', 'test/a.test.ts');
    const test = stageLine(lw('await-user', 'question'), 'Test');
    expect(test).toContain('1 test file frozen');
    expect(test).not.toContain('1 test files');
    expect(test).not.toContain('no test files');
  });

  it('shows the repair round and the cap on the Build line after a failed review', () => {
    const { lw } = session({ 'fix-round cap': '3' });
    lw('stage', 'test');
    expect(stageLine(lw('stage', 'build'), 'Build')).not.toContain('repair');
    lw('stage', 'review');
    lw('verdict', 'fail', '--round', '1');
    expect(stageLine(lw('stage', 'build'), 'Build')).toContain('repair round 1 of 3');
    lw('stage', 'review');
    lw('verdict', 'fail', '--round', '2');
    expect(stageLine(lw('stage', 'build'), 'Build')).toContain('repair round 2 of 3');
  });
});

describe('progress list after verdict', () => {
  it('shows the last result and its round on the Review line', () => {
    const { lw } = session();
    lw('stage', 'test');
    lw('stage', 'build');
    lw('stage', 'review');
    const failed = lw('verdict', 'fail', '--round', '1');
    expect(stageLine(failed, 'Review')).toContain('last result: round 1 failed');
    expect(stageLine(failed, 'Review').startsWith(`- ${running} `)).toBe(true);
    expect(stageLine(failed, 'Done').startsWith(`- ${notStarted} `)).toBe(true);
    const passed = lw('verdict', 'pass', '--round', '2');
    expect(stageLine(passed, 'Review')).toContain('last result: round 2 passed');
  });
});

describe('progress list while waiting for the user', () => {
  it('shows a pause with the recorded reason on the Now line, and clears it on resume', () => {
    const { lw } = session();
    lw('stage', 'test');
    lw('stage', 'build');
    const waiting = lw('stage', 'review');
    expect(nowLine(waiting)).toBe(`${running} **Now: Review**`);
    const asked = lw('await-user', 'undecided', 'review', 'finding');
    expect(nowLine(asked)).toBe(`${paused} **Now: Review** — paused, waiting for you (undecided review finding)`);
    for (const earlier of ['Plan', 'Test', 'Build']) {
      expect(stageLine(asked, earlier).startsWith(`- ${finished} `)).toBe(true);
    }
    expect(nowLine(lw('resume'))).toBe(`${running} **Now: Review**`);
  });

  it('keeps the running stage marked and bold during a wait, so the pause shows only on the Now line', () => {
    const { lw } = session();
    lw('stage', 'test');
    lw('stage', 'build');
    const asked = lw('await-user', 'question');
    const build = stageLine(asked, 'Build');
    expect(build.startsWith(`- ${running} `)).toBe(true);
    expect(build).toContain('**Build**');
    expect(asked.filter((l) => l.includes(paused))).toHaveLength(1);
  });

  it('shows a wait during planning without calling Plan confirmed when the plan is a draft', () => {
    const { lw } = session({ plan: 'draft' });
    const asked = lw('await-user', 'goal intake question');
    expect(nowLine(asked)).toBe(`${paused} **Now: Plan** — paused, waiting for you (goal intake question)`);
    expect(stageLine(asked, 'Plan')).not.toContain('confirmed');
    expect(stageLine(asked, 'Test').startsWith(`- ${notStarted} `)).toBe(true);
  });

  it('clears a wait when the stage moves on', () => {
    const { lw } = session();
    lw('await-user', 'question');
    expect(nowLine(lw('stage', 'test'))).toBe(`${running} **Now: Test**`);
  });
});

describe('progress list after reopen', () => {
  const built = () => {
    const s = session();
    for (const stage of ['test', 'build']) s.lw('stage', stage);
    return s;
  };

  it('reopen to test runs Test again and resets the later stages', () => {
    const { lw } = built();
    const lines = lw('reopen', 'test', 'criterion was wrong');
    expect(nowLine(lines)).toBe(`${running} **Now: Test**`);
    expect(stageLine(lines, 'Plan').startsWith(`- ${finished} `)).toBe(true);
    expect(stageLine(lines, 'Build').startsWith(`- ${notStarted} `)).toBe(true);
  });

  it('reopen to plan runs Plan again and no longer calls it confirmed', () => {
    const { lw } = built();
    const lines = lw('reopen', 'plan', 'scope grew');
    expect(nowLine(lines)).toBe(`${running} **Now: Plan**`);
    expect(stageLine(lines, 'Plan')).not.toContain('confirmed');
    expect(stageLine(lines, 'Test').startsWith(`- ${notStarted} `)).toBe(true);
  });
});
