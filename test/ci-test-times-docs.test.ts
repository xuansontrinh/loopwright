import { beforeAll, describe, expect, it } from 'vitest';
import { readRepoFile } from './helpers.js';

const PAGE = 'docs/ci-test-times.md';
let page = '';

/** The text under the `##` heading that matches `title`, up to the next one. */
function section(title: RegExp): string {
  const found = page.split(/^## /m).find((part) => title.test(part.split('\n')[0]!));
  expect(found, `no section ${title}`).toBeDefined();
  return found!;
}

const expectAll = (text: string, facts: string[]) => {
  for (const fact of facts) expect(text).toContain(fact);
};

describe('CI test times page', () => {
  beforeAll(() => {
    page = readRepoFile(PAGE);
  });

  it('says where the Windows time goes', () => {
    expectAll(section(/where .*time goes/i), ['40,400', '6,800', '13,900', '1,660', 'git init', 'git commit']);
  });

  it.each([
    ['unchanged', ['590', '4.099', '660', '5.141', '688', '5.073']],
    ['remembered git folder', ['478', '4.133', '630', '5.748', '769', '7.272']],
    ['copied template repo', ['685', '5.932', '873', '15.572', '916', '14.008']],
    ['both', ['482', '5.314', '603', '6.341', '639', '6.914']],
    ['git without its launcher', ['388', '5.195', '424', '5.677', '559', '7.318']],
  ])('holds the measured times: %s', (_variant, times) => {
    expectAll(section(/^timings/i), times);
  });

  it('says how the times were measured and corrected for machine speed', () => {
    const measured = section(/measured/i);
    expectAll(measured, ['51225058268', '51225617250', 'format:check']);
    expect(measured).toMatch(/temporary branch/i);
    expect(measured).toMatch(/machine speed/i);
    expect(measured).toMatch(/ratio|divided by/i);
  });

  it('says why there are two Windows jobs', () => {
    const why = section(/why two/i);
    expectAll(why, ['430', '434', '319', '310', '235']);
    expect(why).toMatch(/setup/i);
  });

  it.each([
    ['more shards', /(3|three|4|four|more) (shards|jobs)/i, /setup/i],
    ['temp folder on D:', /D:/, /(two|different) drives/i],
    ['4 workers', /(4|four) (test )?workers/i, /no gain/i],
    ['isolate: false', /isolate: false/, /test\/helpers\.test\.ts/],
    ['running commands in-process', /in-process/i, /separate programs/i],
  ])('gives the reason against %s', (_option, name, reason) => {
    const rejected = section(/rejected/i);
    expect(rejected).toMatch(name);
    expect(rejected).toMatch(reason);
  });

  it('says when to look again', () => {
    expect(section(/look again/i)).toMatch(/test files/i);
  });
});

it.each(['.github/workflows/ci.yml', 'CLAUDE.md'])('%s names the CI test times page', (file) => {
  expect(readRepoFile(file)).toContain(PAGE);
});
