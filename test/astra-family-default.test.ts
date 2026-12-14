import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config.js';
import { readContent } from './helpers.js';
import { briefReviewer, catalog, codexEnv, doctor, okChecks, startedRepo } from './hooks/fake-codex.js';

describe('shipped Codex model defaults', () => {
  it.each([
    ['DEFAULT_CONFIG', () => DEFAULT_CONFIG],
    ['default-config.json', () => JSON.parse(readContent('hooks/default-config.json'))],
  ])('%s uses astra for the reviewer and inherit for the other Codex roles', (_name, load) => {
    const { models } = load();
    expect(models.crossAgentReviewer.codex).toBe('astra');
    expect(models.codex.reviewer).toBe('astra');
    for (const role of ['scout', 'tester', 'implementer']) expect(models.codex[role]).toBe('inherit');
  });

  it.skipIf(process.platform === 'win32')('a config.json without the reviewer key uses astra', () => {
    const repo = startedRepo();
    const { codex: _dropped, ...reviewer } = DEFAULT_CONFIG.models.crossAgentReviewer;
    const config = { ...DEFAULT_CONFIG, models: { ...DEFAULT_CONFIG.models, crossAgentReviewer: reviewer } };
    writeFileSync(join(repo, '.loopwright/config.json'), JSON.stringify(config));
    const { PATH } = codexEnv(true);
    const env = {
      PATH,
      FAKE_DOCTOR_OUT: doctor(okChecks),
      FAKE_MODELS_OUT: catalog('gpt-6.2-astra', 'gpt-6.3-astra'),
    };
    expect(briefReviewer(repo, env).reviewer?.model).toBe('gpt-6.3-astra');
  });
});
