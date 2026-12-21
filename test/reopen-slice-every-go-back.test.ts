import { describe, expect, it } from 'vitest';
import { listContent } from '../src/core/content.js';
import { readContent } from './helpers.js';

const goBackCalls = listContent('skills').flatMap((file) =>
  readContent(`skills/${file}`)
    .split('\n')
    .flatMap((line, i) =>
      line
        .split('lw.mjs" ')
        .slice(1)
        .filter((call) => call.startsWith('reopen '))
        .map((call) => ({ where: `${file}:${i + 1}`, call })),
    ),
);

describe('every go-back instruction in the skills names the slices it redoes', () => {
  it('finds the go-back instructions', () => {
    expect(goBackCalls.length).toBeGreaterThanOrEqual(8);
  });

  it('every reopen call passes --slice listing exactly the slices the go-back redoes', () => {
    const without = goBackCalls
      .filter(({ call }) => !(/--slice S<n>/.test(call) && call.includes('exactly the slices the go-back redoes')))
      .map(({ where }) => where);
    expect(without).toEqual([]);
  });
});
