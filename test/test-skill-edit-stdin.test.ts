import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const skill = readFileSync(join(contentRoot(), 'skills/loopwright-test/SKILL.md'), 'utf8');

describe('test skill step that records each criterion test file', () => {
  it('redirects stdin from /dev/null so the call never waits on an open stdin', () => {
    const step = skill.split('\n').find((l) => /\bedit AC<n> --test <file>/.test(l));
    expect(step, 'no step runs edit AC<n> --test <file>').toBeDefined();
    expect(step).toContain('edit AC<n> --test <file> </dev/null');
  });
});
