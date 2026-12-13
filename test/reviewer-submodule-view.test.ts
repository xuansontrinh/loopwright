import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const reviewer = readFileSync(join(contentRoot(), 'prompts/reviewer.md'), 'utf8');
const inputs = reviewer.split('\n## Inputs')[1]!.split('\n## ')[0]!;
const baseViewLine = inputs.split('\n').find((line) => line.includes('review-diff --base'));

describe('reviewer round 1 inputs for a change that touches a submodule or nested repo', () => {
  it('tell the reviewer to read it with review-diff --base, run exactly as the allowlist matches it', () => {
    expect(baseViewLine).toBeDefined();
    expect(baseViewLine).toContain('lw.mjs" review-diff --base');
  });

  it('name both submodules and nested repos', () => {
    expect(baseViewLine).toMatch(/submodule/i);
    expect(baseViewLine).toMatch(/nested (git )?repo/i);
  });
});
