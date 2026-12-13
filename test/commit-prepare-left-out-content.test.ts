import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const skill = (name: string) => readFileSync(`${contentRoot()}skills/loopwright-${name}/SKILL.md`, 'utf8');

const doneStep = skill('done')
  .split('\n## 4. Commit')[1]!
  .split(/\n## 5\. /)[0]!;
const reviewStep = skill('review').split('\n## After a pass')[1]!;

describe.each([
  ['Done commit step', doneStep],
  ['Review slice commit step', reviewStep],
])('%s', (_where, text) => {
  const line = text.split('\n').find((l) => l.includes('commit --prepare') && l.includes('git restore --staged'))!;

  it('tells the user about folders left out of the commit with the submodule hint', () => {
    expect(line).toBeDefined();
    expect(line).toContain('left out');
    expect(line).toContain('git submodule add');
  });
});
