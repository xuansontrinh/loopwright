import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config.js';
import { createTempGitRepo, readJson, runCli } from './helpers.js';
import { makeRepo, runLw } from './hooks/helpers.js';

describe('crossAgentReview default', () => {
  it('is codex with gpt-6.2-astra as the Codex reviewer model in DEFAULT_CONFIG', () => {
    expect(DEFAULT_CONFIG.crossAgentReview).toBe('codex');
    expect(DEFAULT_CONFIG.models.crossAgentReviewer.codex).toBe('gpt-6.2-astra');
  });

  it('is codex in the default config a fresh task start writes', () => {
    const file = new URL('../content/hooks/default-config.json', import.meta.url);
    const config = JSON.parse(readFileSync(file, 'utf8'));
    expect(config.crossAgentReview).toBe('codex');
    expect(config.models.crossAgentReviewer.codex).toBe('gpt-6.2-astra');
  });

  it('is written to config.json by a fresh install', () => {
    const repo = createTempGitRepo('lw-default-');
    expect(runCli(repo, ['init']).exitCode).toBe(0);
    const config = readJson(join(repo, '.loopwright/config.json'));
    expect(config.crossAgentReview).toBe('codex');
    expect(config.models.crossAgentReviewer.codex).toBe('gpt-6.2-astra');
  });

  it('counts as codex in brief when config.json has no crossAgentReview', () => {
    const repo = makeRepo();
    writeFileSync(
      join(repo, '.loopwright/tasks/t.md'),
      '# T\n\nstatus: active\nstage: plan\nprofile: balanced\n\n## Goal\n\nx\n',
    );
    expect(runLw(repo, ['start', 'tasks/t.md']).code).toBe(0);
    const { crossAgentReview: _dropped, ...rest } = DEFAULT_CONFIG;
    writeFileSync(join(repo, '.loopwright/config.json'), JSON.stringify(rest));
    const b = JSON.parse(runLw(repo, ['brief', 'reviewer']).stdout);
    expect(b.config.crossAgentReview).toBe('codex');
  });
});
