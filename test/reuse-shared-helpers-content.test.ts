import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot, readContent } from '../src/core/content.js';

const step = (text: string, n: number) => {
  const match = text.match(new RegExp(`^${n}\\. [\\s\\S]*?(?=^\\d+\\. |^## |(?![\\s\\S]))`, 'm'));
  expect(match, `step ${n}`).not.toBeNull();
  return match![0];
};
const NEAR_COPY = /near-cop(y|ies)/i;

describe('tester agent', () => {
  const tester = readContent('agents/tester.md');

  it('step 1 finds shared test helpers and fixtures before writing tests', () => {
    const first = step(tester, 1);
    expect(first).toMatch(/shared (test )?helpers/i);
    expect(first).toMatch(/fixtures/i);
    expect(first).toMatch(/before writing/i);
  });

  it('standards pass looks for near-copies of helpers the repo already has', () => {
    expect(step(tester, 4)).toMatch(NEAR_COPY);
  });
});

describe('implementer agent', () => {
  const implementer = readContent('agents/implementer.md');

  it('step 2 finds shared helpers for its code and the unit tests it adds before writing', () => {
    const second = step(implementer, 2);
    expect(second).toMatch(/shared helpers/i);
    expect(second).toMatch(/unit tests/i);
    expect(second).toMatch(/before writing/i);
  });

  it('simplify pass compares new code and tests against helpers that already exist', () => {
    const fifth = step(implementer, 5);
    expect(fifth).toMatch(/diff against the base commit/);
    expect(fifth).toMatch(NEAR_COPY);
  });

  it('no longer keeps the one-line preference for reusing helpers', () => {
    expect(implementer).not.toContain('Reuse existing helpers before adding new ones');
  });
});

describe('agent files and the standards rule', () => {
  it.each(['tester', 'implementer'])('%s agent does not copy the duplicated code rule text', (role) => {
    const text = readContent(`agents/${role}.md`);
    expect(text).not.toContain('differ only in a value');
    expect(text).not.toContain('Test files are code too');
    expect(text).not.toContain('No duplicated code');
  });
});

describe('test stage verification', () => {
  it('sends the tester back to edit and re-lock when new tests copy existing shared helpers', () => {
    const skill = readContent('skills/loopwright-test/SKILL.md');
    const line = skill.split('\n').find((l) => l.includes('Read the new test files'));
    expect(line).toBeDefined();
    expect(line).toMatch(NEAR_COPY);
    expect(line).toMatch(/helpers/i);
    expect(line).toMatch(/re-lock/);
    expect(line).toMatch(/before Build/);
  });
});

describe('enforcement doc', () => {
  it('names near-copies of existing shared helpers as a Test-stage check', () => {
    const doc = readFileSync(join(contentRoot(), '..', 'docs/enforcement.md'), 'utf8');
    const line = doc.split('\n').find((l) => l.includes('The shared standards file'));
    expect(line).toBeDefined();
    expect(line).toMatch(NEAR_COPY);
    expect(line).toMatch(/helpers/i);
  });
});
