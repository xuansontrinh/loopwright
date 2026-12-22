import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeCheckout } from './checkout-name-helpers.js';
import { runCli } from './helpers.js';

function init(name: string) {
  const { checkout, neighbor } = makeCheckout(name);
  const r = runCli(checkout, ['init']);
  expect(r.exitCode, r.stderr).toBe(0);
  const files = readdirSync(checkout, { recursive: true, encoding: 'utf8' })
    .filter((f) => f !== '.git' && !f.startsWith('.git/'))
    .sort();
  return { files, neighbor };
}

// Windows does not allow these folder names.
describe.skipIf(process.platform === 'win32')('init in a checkout with whitespace at the end of its name', () => {
  it.each([
    ['a line break', 'repo\n'],
    ['a space', 'repo '],
  ])('writes every file into a checkout whose name ends in %s', (_, name) => {
    const { files, neighbor } = init(name);
    expect(readdirSync(neighbor)).toEqual([]);
    expect(files).toEqual(init('ordinary').files);
  });
});
