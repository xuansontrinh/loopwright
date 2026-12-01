import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import {
  HARD_BREAK,
  largeSession,
  nowOf,
  sliceLine,
  throughSliceOne,
  trailSession,
} from './progress-trail-fixtures.js';
import { progressOf } from './task-file-fixtures.js';

describe('step trail of a large task', () => {
  it('shows every earlier step once the next slice starts', () => {
    const { lw } = largeSession();
    const lines = throughSliceOne(lw);
    expect(lines.some((l) => l.replace(HARD_BREAK, '') === 'Plan ✅')).toBe(true);
    expect(sliceLine(lines, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ✅ → Review ❌ → Build ✅ → Review ✅');
    expect(sliceLine(lines, 'slice 2')).toBe('🧩 **slice 2:** Test ▶️');
    expect(nowOf(lines)).toMatch(/^\*\*Now: Test, slice 2 of 2 \(skills and docs\)\*\*/);
  });

  it('puts the running step of the current slice at the end of its line', () => {
    const { lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    const lines = lw('stage', 'build');
    expect(sliceLine(lines, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ▶️');
    expect(nowOf(lines)).toBe('**Now: Build, slice 1 of 2 (first slice)** ▶️');
  });

  it('gives the whole-branch review its own line once every slice passed', () => {
    const { lw } = largeSession();
    throughSliceOne(lw);
    lw('mark', 'S2', 'tested');
    lw('stage', 'build');
    lw('stage', 'review');
    lw('verdict', 'pass', '--round', '1');
    lw('mark', 'S2', 'passed');
    const lines = lw('stage', 'review');
    expect(sliceLine(lines, 'whole branch')).toBe('🧩 **whole branch:** Review ▶️');
    expect(sliceLine(lines, 'slice 2')).toBe('🧩 **slice 2:** Test ✅ → Build ✅ → Review ✅');
  });
});

describe('fix rounds per slice', () => {
  it('shows the fix round and cap on a repair Build', () => {
    const { lw } = largeSession({ 'fix-round cap': '3' });
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    lw('stage', 'review');
    lw('verdict', 'fail', '--round', '1');
    expect(nowOf(lw('stage', 'build'))).toContain('fix round 1 of 3');
  });

  it('starts the next slice with no fix round and says how the previous slice ended', () => {
    const { lw } = largeSession({ 'fix-round cap': '3' });
    throughSliceOne(lw);
    lw('mark', 'S2', 'tested');
    lw('stage', 'build');
    const now = nowOf(lw('stage', 'review'));
    expect(now).not.toMatch(/fix round \d+ of/);
    expect(now).toContain('slice 1 passed after 1 fix round');
    expect(now).toMatch(/Review, slice 2 of 2/);
  });
});

describe('going back', () => {
  it('adds a Test step to the current slice line and keeps the earlier steps', () => {
    const { lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    const lines = lw('reopen', 'test', 'criterion was wrong');
    expect(sliceLine(lines, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ✅ → ↩️ Test ▶️');
    const after = lw('stage', 'build');
    expect(sliceLine(after, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ✅ → ↩️ Test ✅ → Build ▶️');
  });

  it('adds a Plan step to the current slice line and keeps the earlier steps', () => {
    const { lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    const lines = lw('reopen', 'plan', 'scope grew');
    expect(sliceLine(lines, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ✅ → ↩️ Plan ▶️');
  });
});

describe('waiting for the user', () => {
  it('ends the Now line with the reason and shows the current step as waiting, then running again after resume', () => {
    const { lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    const asked = lw('await-user', 'undecided review finding');
    expect(nowOf(asked)).toMatch(
      /^\*\*Now: Build, slice 1 of 2 \(first slice\)\*\*.* waiting for you \(undecided review finding\) ⏸️$/,
    );
    expect(sliceLine(asked, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ⏸️');
    const resumed = lw('resume');
    expect(sliceLine(resumed, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ▶️');
    expect(nowOf(resumed)).not.toContain('waiting for you');
    expect(nowOf(resumed).endsWith('▶️')).toBe(true);
  });
});

describe('task shapes', () => {
  it('keeps the whole trail of a task without slices on one line', () => {
    const { lw } = trailSession({ tier: 'standard' });
    lw('stage', 'test');
    const lines = lw('stage', 'build');
    expect(lines.filter((l) => l.includes('Test'))).toHaveLength(1);
    expect(lines.some((l) => l.replace(HARD_BREAK, '').endsWith('Test ✅ → Build ▶️'))).toBe(true);
    expect(lines.some((l) => l.startsWith('🧩 **slice'))).toBe(false);
  });

  it('has no Test step on a small feature', () => {
    const { lw } = trailSession({ tier: 'small' });
    const lines = lw('stage', 'build');
    expect(lines.some((l) => l.includes('Build ▶️'))).toBe(true);
    expect(lines.filter((l) => /\bTest\b/.test(l))).toEqual([]);
    expect(lines.join('\n')).not.toContain('skipped');
  });

  it('reads all stages finished after done and ends the trail with Done', () => {
    const { lw } = trailSession({ tier: 'standard' });
    for (const stage of ['test', 'build', 'review']) lw('stage', stage);
    lw('verdict', 'pass', '--round', '1');
    const lines = lw('done');
    expect(lines.filter((l) => l.includes('All stages finished')).map((l) => l.replace(HARD_BREAK, ''))).toEqual([
      '**All stages finished** ✅',
    ]);
    const trail = lines.filter((l) => l.includes(' → '));
    expect(trail.at(-1)!.replace(HARD_BREAK, '').endsWith('Done ✅')).toBe(true);
  });
});

describe('recorded slices', () => {
  it('records the slice on stage and verdict events, and the whole branch when every slice passed', () => {
    const { repo, lw } = largeSession();
    throughSliceOne(lw);
    lw('mark', 'S2', 'tested');
    lw('stage', 'build');
    lw('stage', 'review');
    lw('mark', 'S2', 'passed');
    lw('stage', 'review');
    const { stdout } = runLw(repo, ['status']);
    const history: Record<string, unknown>[] = JSON.parse(stdout).history;
    const scoped = history.filter((e) => e.event === 'stage' || e.event === 'verdict');
    const text = (e: Record<string, unknown>) => JSON.stringify(e);
    expect(text(scoped.find((e) => e.event === 'verdict')!)).toContain('S1');
    expect(text(scoped.find((e) => e.detail === 'test')!)).toContain('S1');
    expect(text(scoped.at(-1)!)).toMatch(/whole/i);
  });

  it('keeps showing a recorded slice after the Slices list changes', () => {
    const { lw } = largeSession();
    lw('stage', 'test');
    lw('mark', 'S1', 'tested');
    lw('stage', 'build');
    lw('mark', 'S1', 'passed');
    lw('mark', 'S2', 'passed');
    const lines = lw('await-user', 'question');
    expect(sliceLine(lines, 'slice 1')).toBe('🧩 **slice 1:** Test ✅ → Build ⏸️');
  });

  it('shows steps without slice labels when the history recorded none', () => {
    const { repo, file } = trailSession({ tier: 'standard' });
    const stateDir = join(repo, '.loopwright', 'state');
    const stateFile = join(
      stateDir,
      readdirSync(stateDir).find((f) => f.endsWith('.json'))!,
    );
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    state.stage = 'build';
    state.history = [
      { event: 'stage', detail: 'test', at: '2026-12-01T10:00:00.000Z' },
      { event: 'stage', detail: 'build', at: '2026-12-01T10:05:00.000Z' },
    ];
    writeFileSync(stateFile, JSON.stringify(state));
    expect(runLw(repo, ['await-user', 'question']).code).toBe(0);
    const lines = progressOf(readFileSync(file, 'utf8'));
    expect(lines.some((l) => l.replace(HARD_BREAK, '').endsWith('Test ✅ → Build ⏸️'))).toBe(true);
    expect(lines.filter((l) => !l.includes('Now:') && /slice/i.test(l))).toEqual([]);
  });
});

describe('block layout', () => {
  it('starts no line with a list dash, ends trail lines with a hard line break and drops the frozen count and "confirmed"', () => {
    const { repo, lw } = largeSession();
    writeFileSync(join(repo, 'test-a.txt'), 'x\n');
    lw('stage', 'test');
    runLw(repo, ['lock', 'test-a.txt']);
    const asked = lw('await-user', 'question');
    expect(asked.filter((l) => l.startsWith('- '))).toEqual([]);
    const trailLines = asked.filter((l) => l.startsWith('🧩 **') || /^Plan ✅/.test(l) || l.includes(' → '));
    expect(trailLines.length).toBeGreaterThan(1);
    for (const l of trailLines) expect(l, l).toMatch(/( {2,}|\\)$/);
    expect(asked.join('\n')).not.toMatch(/frozen|confirmed/);
  });

  it('replaces an old five-row block instead of adding a second one', () => {
    const old = [
      '<!-- loopwright progress: written by the state tool, edits are overwritten -->',
      '▶️ **Now: Test**',
      '',
      '- ✅ Plan — confirmed',
      '- ▶️ **Test** — no test files frozen yet',
      '- ⬜ Build',
      '- ⬜ Review',
      '- ⬜ Done',
      '<!-- /loopwright progress -->',
    ].join('\n');
    const { repo, file } = trailSession();
    const text = readFileSync(file, 'utf8').replace(
      /<!-- loopwright progress[\s\S]*?<!-- \/loopwright progress -->/,
      old,
    );
    writeFileSync(file, text);
    expect(runLw(repo, ['stage', 'test']).code).toBe(0);
    const after = readFileSync(file, 'utf8');
    expect(after.match(/<!-- loopwright progress/g)).toHaveLength(1);
    expect(progressOf(after).filter((l) => l.startsWith('- '))).toEqual([]);
    expect(after).not.toContain('no test files frozen yet');
  });
});
