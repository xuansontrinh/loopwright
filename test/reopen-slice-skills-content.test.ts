import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const FIRST_TESTED = 'first `S<n> [tested]`';
const FIRST_TODO = 'first `S<n> [todo]`';

describe('the skills take the current slice from brief', () => {
  it('test lists `slice` in the brief fields, no longer picks the first todo slice, and has no step that re-marks a slice tested without the tester', () => {
    const body = readSkill('test');
    expect(lines(body, /lw\.mjs" brief tester/)[0]).toContain('`slice`');
    expect(body).not.toContain(FIRST_TODO);
    expect(body).not.toMatch(/without spawning the[^.]*tester/);
    expect(body).not.toMatch(/re-mark[^.]*without[^.]*tester/);
    expect(body).not.toMatch(/did not change/);
  });

  it('build lists `slice` in the brief fields and no longer picks the first tested slice', () => {
    const body = readSkill('build');
    expect(lines(body, /lw\.mjs" brief implementer/)[0]).toContain('`slice`');
    expect(body).not.toContain(FIRST_TESTED);
  });

  it('review lists `slice` in the brief fields and takes its scope from them', () => {
    const body = readSkill('review');
    expect(lines(body, /It returns `dir`/)[0]).toContain('`slice`');
    expect(lines(body, /^5\. Scope/)[0]).toContain('`slice`');
    expect(body).not.toContain(FIRST_TESTED);
  });
});

describe('going back names the slice it covers', () => {
  it.each(['review', 'done'])('%s passes --slice on a go-back over another slice than the current one', (name) => {
    expect(lines(readSkill(name), /reopen <plan\|test> ['"]<reason>/)[0]).toContain('--slice');
  });
});
