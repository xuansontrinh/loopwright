import { describe, expect, it } from 'vitest';
import { lines, readContent } from './helpers.js';

const reviewer = readContent('prompts/reviewer.md');
const agent = readContent('agents/reviewer.md');
const report = (reviewer.split('**Report.**')[1] ?? '').split(/\n\d+\. /)[0]!;
const bullet = (name: string) => report.split(/\n(?= {3}- )/).find((b) => b.includes(`- **${name}**`)) ?? '';

describe('what the reviewer reports as Blocking', () => {
  it('is said to start a fix round', () => {
    expect(bullet('Blocking')).toMatch(/starts? (a|another) fix round/i);
  });

  it.each([
    ['a problem normal, documented use runs into', [/following normal, documented use/i, /run into/i]],
    ['a broken requirement or decision', [/requirement|acceptance criteri/i, /decision/i]],
    ['a requirement with no test at all', [/no test at all/i]],
    [
      'a security hole or lost data, even when unlikely',
      [/security/i, /lost data|data loss/i, /even (when|if) unlikely/i],
    ],
    ['a changed locked test', [/locked test/i]],
    ['a failing check', [/failing (check|test)|check[^.\n]* fail/i]],
  ])('covers %s', (_name, needles) => {
    for (const needle of needles) expect(bullet('Blocking')).toMatch(needle);
  });
});

describe('what the reviewer reports as minor', () => {
  it('is every other proven finding: unlikely cases, cleanup and weak tests', () => {
    for (const needle of [/every other/i, /prove[nd]|proof/i, /unlikely/i, /cleanup/i, /weak tests?/i])
      expect(bullet('Minor')).toMatch(needle);
  });

  it('includes an unconfirmed finding that would not start a fix round', () => {
    expect(bullet('Undecided')).toMatch(/normal, documented use|starts? (a|another) fix round|same (line|rule|test)/i);
    expect(bullet('Undecided')).toMatch(/minor/i);
    expect(lines(agent, /undecided/i, /minor/i)).not.toEqual([]);
  });

  it('includes a proven violation of a standards rule, which nothing still calls Blocking', () => {
    expect(lines(reviewer, /violation/i, /named rule|standards rule/i, /minor/i)).not.toEqual([]);
    const files = [reviewer, agent, readContent('prompts/standards.md')];
    const blockingRules = files
      .flatMap((text) => lines(text, /violation/i, /named rule|standards/i, /\bBlocking\b|is high impact/))
      .filter((l) => !/(never|not) (a )?Blocking/.test(l));
    expect(blockingRules).toEqual([]);
  });

  it('is no longer dropped for its low impact', () => {
    expect(reviewer).not.toMatch(/(lower impact|impact below high)[^.\n]*dropped/i);
  });
});

describe('the verdict the reviewer writes', () => {
  it('passes with minor findings', () => {
    expect(lines(reviewer, /`pass`/, /minor/i)).not.toEqual([]);
  });

  it('shows the minor list in its sample', () => {
    const sample = JSON.parse(/```\n(\{"pass".*\})\n```/.exec(reviewer)![1]!);
    expect(sample.minor).toBeInstanceOf(Array);
  });
});
