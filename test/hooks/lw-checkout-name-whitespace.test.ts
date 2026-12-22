import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeCheckout } from '../checkout-name-helpers.js';
import { blockReason, runGuard, runLw } from './helpers.js';

function lw(cwd: string, ...args: string[]): string {
  const r = runLw(cwd, args);
  expect(r.code, r.stderr).toBe(0);
  return r.stdout;
}

// Windows does not allow these folder names.
describe.skipIf(process.platform === 'win32').each([
  ['a line break', 'repo\n'],
  ['a space', 'repo '],
])('a checkout whose folder name ends in %s', (_, name) => {
  it('keeps .loopwright/ in the checkout and leaves the neighbor untouched', () => {
    const { checkout, neighbor } = makeCheckout(name);
    lw(checkout, 'start', 'tasks/t.md');
    expect(lw(checkout, 'dir')).toBe(`${join(checkout, '.loopwright')}\n`);
    expect(readdirSync(checkout)).toContain('.loopwright');
    expect(readdirSync(neighbor)).toEqual([]);
  });

  it('locks a test and denies an edit of it', () => {
    const { checkout } = makeCheckout(name);
    lw(checkout, 'start', 'tasks/t.md');
    lw(checkout, 'stage', 'test');
    lw(checkout, 'lock', 'a.txt');
    lw(checkout, 'stage', 'build');
    const r = runGuard(checkout, 'claude', { file_path: join(checkout, 'a.txt') });
    expect(blockReason(r)).toContain('locked acceptance test');
  });
});
