import { describe, expect, it } from 'vitest';
import { makeBareRepo, runLw } from './helpers.js';

describe('lw.mjs help', () => {
  it.each(['--help', '-h'])('%s prints the command list on stdout and exits 0', (flag) => {
    const r = runLw(makeBareRepo(), [flag]);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/usage: lw\.mjs <[^>]*\bcheck-locks\b[^>]*>/);
    expect(r.stderr).toBe('');
  });

  it('no command prints the command list on stderr and exits 1', () => {
    const r = runLw(makeBareRepo(), []);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/usage: lw\.mjs <[^>]*\bcheck-locks\b[^>]*>/);
    expect(r.stdout).toBe('');
  });
});
