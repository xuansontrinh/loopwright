import { describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';

describe('explore docs', () => {
  it('README has a /loopwright-explore commands row and a pitch-line mention', () => {
    const readme = readRepoFile('README.md');
    const row = readme.split('\n').find((l) => /^\|\s*`\/loopwright-explore`/.test(l));
    expect(row).toBeTruthy();
    expect(readme.split('/loopwright-explore').length - 1).toBeGreaterThanOrEqual(2);
  });

  it('workflow doc has the unfamiliar-codebase section', () => {
    const w = readRepoFile('docs/workflow.md');
    const m = /^#{2,3} Understanding an unfamiliar codebase\s*$/m.exec(w);
    expect(m).toBeTruthy();
    const sec = w.slice(m!.index).split(/\n#{2,3} (?!Understanding)/)[0]!;
    expect(sec).toContain('/loopwright-explore');
  });

  it('installation doc brace list includes explore', () => {
    expect(readRepoFile('docs/installation.md')).toMatch(/loopwright-\{[^}]*\bexplore\b[^}]*\}/);
  });

  it('enforcement doc mentions explore', () => {
    expect(readRepoFile('docs/enforcement.md')).toMatch(/explore/i);
  });

  it('dogfood checklist mentions explore', () => {
    expect(readRepoFile('docs/dogfood-checklist.md')).toMatch(/loopwright-explore|lw\.mjs explore/);
  });
});
