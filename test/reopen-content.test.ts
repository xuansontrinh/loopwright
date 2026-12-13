import { describe, expect, it } from 'vitest';
import { readContent, readSkill, readRepoFile } from './helpers.js';

const REOPEN_CMD = /lw\.mjs" reopen/;

describe('reopen in content', () => {
  it('reviewer prompt lists relockedAfterReopen in the check-locks output and treats it as information', () => {
    const reviewer = readContent('prompts/reviewer.md');
    expect(reviewer).toContain('relockedAfterReopen');
    const lines = reviewer.split('\n').filter((l) => l.includes('relockedAfterReopen'));
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.some((l) => /information/i.test(l))).toBe(true);
    // the plain re-lock rule stays
    expect(reviewer).toContain('lockedAfterBuild');
  });

  it.each(['flow', 'build', 'review', 'done'])('loopwright-%s offers reopen through lw.mjs', (name) => {
    const body = readSkill(name);
    expect(body).toMatch(REOPEN_CMD);
  });

  it('build skill offers reopen at the deviation gate', () => {
    const body = readSkill('build');
    const line = body.split('\n').find((l) => l.includes('Deviations') && REOPEN_CMD.test(l));
    expect(line).toBeDefined();
  });

  it('review skill offers reopen for undecided findings', () => {
    const body = readSkill('review');
    const undecided = body.split('\n').filter((l) => /undecided/i.test(l) && REOPEN_CMD.test(l));
    expect(undecided.length).toBeGreaterThan(0);
  });

  it('flow skill lists reopen among the human gates or user-driven jumps', () => {
    const body = readSkill('flow');
    expect(body).toMatch(REOPEN_CMD);
    expect(body).toMatch(/plan\|test|plan or test/);
  });

  it('done skill lists locked tests changed after a reopen, with their reasons', () => {
    const body = readSkill('done');
    expect(body).toContain('reopen');
    expect(body).toContain('relockedAfterReopen');
    expect(body).toMatch(/reason/i);
  });

  it('enforcement doc documents reopen and relockedAfterReopen', () => {
    const body = readRepoFile('docs/enforcement.md');
    expect(body).toContain('lw.mjs reopen');
    expect(body).toContain('relockedAfterReopen');
    expect(body).toContain('lockedAfterBuild');
  });
});
