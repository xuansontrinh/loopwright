import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config.js';
import { createTempGitRepo } from './helpers.js';
import { catalog, codexEnv, readCalls } from './hooks/fake-codex.js';

const cli = join(__dirname, '..', 'dist', 'cli.js');
const roles = ['scout', 'tester', 'implementer', 'reviewer'] as const;

function init(opts: { codexModel?: string; installed?: boolean; models?: string }) {
  const repo = createTempGitRepo('lw-family-');
  if (opts.codexModel !== undefined) {
    const codex = Object.fromEntries(roles.map((r) => [r, opts.codexModel]));
    mkdirSync(join(repo, '.loopwright'));
    const config = { ...DEFAULT_CONFIG, models: { ...DEFAULT_CONFIG.models, codex } };
    writeFileSync(join(repo, '.loopwright/config.json'), JSON.stringify(config));
  }
  const { PATH, calls } = codexEnv(opts.installed ?? true);
  const home = mkdtempSync(join(tmpdir(), 'lw-home-'));
  const r = spawnSync(process.execPath, [cli, 'init'], {
    cwd: repo,
    encoding: 'utf8',
    env: {
      PATH,
      NO_COLOR: '1',
      HOME: home,
      USERPROFILE: home,
      FAKE_MODELS_OUT: opts.models ?? '',
    },
  });
  const agent = (role: string) => readFileSync(join(repo, `.codex/agents/loopwright-${role}.toml`), 'utf8');
  const modelCalls = () => readCalls(calls).filter((c) => c.argv[0] === 'debug');
  return { r, agent, modelCalls, output: `${r.stdout}\n${r.stderr}` };
}

describe.skipIf(process.platform === 'win32')('init resolves Codex agent models', () => {
  it('writes the newest listed astra model into every agent when the setting is astra', () => {
    const { r, agent } = init({
      codexModel: 'astra',
      models: catalog('gpt-6.2-astra', 'gpt-6.3-astra', 'gpt-6.2-sol'),
    });
    expect(r.status).toBe(0);
    for (const role of roles) expect(agent(role)).toContain('model = "gpt-6.3-astra"');
  });

  it('a fresh install with the shipped defaults writes the newest astra model only into the reviewer', () => {
    const { r, agent } = init({ models: catalog('gpt-6.2-astra', 'gpt-6.3-astra') });
    expect(r.status).toBe(0);
    expect(agent('reviewer')).toContain('model = "gpt-6.3-astra"');
    for (const role of ['scout', 'tester', 'implementer']) expect(agent(role)).not.toMatch(/^model = /m);
  });

  it('writes a pinned name unchanged without asking codex', () => {
    const { r, agent, modelCalls } = init({ codexModel: 'gpt-6.2-astra', models: catalog('gpt-6.3-astra') });
    expect(r.status).toBe(0);
    for (const role of roles) expect(agent(role)).toContain('model = "gpt-6.2-astra"');
    expect(modelCalls()).toEqual([]);
  });

  it('writes no model line for inherit and does not ask codex', () => {
    const { r, agent, modelCalls } = init({ codexModel: 'inherit', models: catalog('gpt-6.3-astra') });
    expect(r.status).toBe(0);
    for (const role of roles) expect(agent(role)).not.toMatch(/^model = /m);
    expect(modelCalls()).toEqual([]);
  });

  it('asks codex once for all agents', () => {
    const { modelCalls } = init({ codexModel: 'astra', models: catalog('gpt-6.3-astra') });
    expect(modelCalls()).toHaveLength(1);
  });
});

describe.skipIf(process.platform === 'win32')('init when a family cannot be resolved', () => {
  it.each([
    ['codex is missing', { installed: false }, 'codex not found'],
    ['the model list is empty output', { models: '' }, 'did not print a model list'],
    ['no model of the family is listed', { models: catalog('gpt-6.2-sol') }, 'astra'],
  ])('exits 0, omits the model line and warns once per role when %s', (_name, opts, reason) => {
    const { r, agent, output } = init({ codexModel: 'astra', ...opts });
    expect(r.status).toBe(0);
    for (const role of roles) {
      expect(agent(role)).not.toMatch(/^model = /m);
      const warnings = output.split('\n').filter((l) => l.includes('⚠') && l.includes(role));
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain(reason);
    }
  });
});
