import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/core/config.js';
import { LW, makeRepo, runLw } from './helpers.js';
import { refused, writerTask } from './lw-write-helpers.js';

describe('state tool without Simplify', () => {
  it('brief config has no simplify key', () => {
    const repo = makeRepo();
    writeFileSync(
      join(repo, '.loopwright/tasks/t.md'),
      '# T\n\nstatus: active\nstage: plan\nprofile: balanced\n\n## Goal\n\nx\n',
    );
    expect(runLw(repo, ['start', 'tasks/t.md']).code).toBe(0);
    const b = JSON.parse(runLw(repo, ['brief', 'reviewer']).stdout);
    expect(b.config).not.toHaveProperty('simplify');
  });

  it('DEFAULT_CONFIG and default-config.json have no simplify key', () => {
    expect(DEFAULT_CONFIG).not.toHaveProperty('simplify');
    const file = JSON.parse(readFileSync(join(LW, '../default-config.json'), 'utf8'));
    expect(file).not.toHaveProperty('simplify');
  });

  it('add simplify is an unknown entry type that does not list simplify', () => {
    const { repo } = writerTask();
    refused(repo, ['add', 'simplify'], /unknown entry type 'simplify' \(one of (?:(?!simplify)[^\n])*\)/, 'x\n');
  });

  it('mark simplify applied is refused as an unknown id', () => {
    const { repo } = writerTask();
    refused(repo, ['mark', 'simplify', 'applied'], /mark: expected a slice id(?:(?!simplify)[^\n])*$/m);
  });
});
