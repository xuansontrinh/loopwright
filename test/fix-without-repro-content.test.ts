import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const INSISTS = /\b(user asks|insists?)\b/i;
const EXCEPTION = /\b(unless|except|user asks|insists?|overr\w+|yes)\b/i;
const FORBIDS =
  /no repro, no fix|there is no option to continue|never continue without|never (built|fixed) without|Build never starts|never goes on without/i;

describe.each(['fix', 'flow', 'test', 'build'])('the %s skill on a fix without a repro test', (name) => {
  it('forbids none that the user insists on', () => {
    expect(lines(readSkill(name), FORBIDS).filter((l) => !EXCEPTION.test(l))).toEqual([]);
  });
});

describe('a fix the user insists on without a repro test', () => {
  it('is covered by the fix skill', () => {
    expect(lines(readSkill('fix'), /repro/i, INSISTS)).not.toEqual([]);
  });

  it('is on the flow skill Gates list', () => {
    const gates = readSkill('flow').split('\n## Gates')[1]!.split('\n## ')[0]!;
    expect(lines(gates, /^- /, /no-repro/i, INSISTS)).not.toEqual([]);
  });

  it('is recorded as a decision in Test, which hands over to Build', () => {
    const step = lines(readSkill('test'), /repro/i, INSISTS).join('\n');
    expect(step).toMatch(/decision/i);
    expect(step).toMatch(/loopwright-build|stage build|\bBuild\b/);
  });

  it('goes on in Build when that decision exists, at every tier', () => {
    const sentBack = lines(readSkill('build'), 'no `lockedTests`', '/loopwright-test');
    expect(sentBack).not.toEqual([]);
    expect(sentBack.filter((l) => !/decision/i.test(l))).toEqual([]);
  });

  it('has the implementer add the tests it can', () => {
    expect(lines(readSkill('build'), /repro/i, /\b(add|write)s?\b[^.\n]{0,60}\btests?\b/i)).not.toEqual([]);
  });

  it('is named in the PR draft at Done as a bug no test reproduced', () => {
    expect(lines(readSkill('done'), /no (locked |repro )?test reproduce[sd]/i)).not.toEqual([]);
  });
});
