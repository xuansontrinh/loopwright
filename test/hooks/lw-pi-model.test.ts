import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readRepoFile } from '../helpers.js';
import { codexEnv } from './fake-codex.js';
import { makeRepo, runLw } from './helpers.js';
import { EXTRA, refusesWith, taskRepo } from './refusal-helpers.js';

// Printed by the real `pi --list-models` 1.11.0 with keys for four providers; only the openrouter rows are cut, to the
// families used here and names close to them.
// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/cli.md (--list-models)
const LISTED = readRepoFile('test/fixtures/pi/list-models-1.11.0.txt');
const NO_MODELS = 'No models available. Use /login to log into a provider via OAuth or API key. See:\n';
const ROLES = ['scout', 'tester', 'implementer', 'reviewer'];

const rows = (keep: (row: string) => boolean) =>
  LISTED.split('\n')
    .filter((row, i) => i === 0 || keep(row))
    .join('\n');

interface Session {
  /** models.pi in config.json; without it there is no config.json. */
  models?: Record<string, string>;
  /** The main session's provider. */
  provider?: string;
  /** What `pi --list-models` prints; null when pi is not on PATH. */
  list?: string | null;
  exit?: number;
}

/** What `model <role> --tool pi` answers: the model names it prints, and everything it says. */
function modelFor(role: string, { models, provider, list = LISTED, exit = 0 }: Session = {}) {
  const repo = makeRepo();
  if (models) writeFileSync(join(repo, '.loopwright/config.json'), JSON.stringify({ models: { pi: models } }));
  const { PATH } = codexEnv(false);
  if (list !== null) {
    const pi = join(PATH, 'pi');
    writeFileSync(
      pi,
      `#!/usr/bin/env node
if (!process.argv.includes('--list-models')) process.exit(1);
process.exitCode = ${exit};
process.stdout.write(${JSON.stringify(list)});
`,
    );
    chmodSync(pi, 0o755);
  }
  // pi gives each bash command the provider the session uses now:
  // https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/environment-variables.md (Shell Tool Session Environment)
  const r = runLw(repo, ['model', role, '--tool', 'pi'], undefined, { PATH, PI_PROVIDER: provider ?? '' });
  expect(r.code, r.stderr).toBe(0);
  const names = r.stdout.match(/[\w.~/-]*(?:gpt|claude|chat)-[\w.:-]*\w/g) ?? [];
  return { names: [...new Set(names)], said: r.stdout + r.stderr };
}

const reviewer = (model: string, session: Session = {}) =>
  modelFor('reviewer', { models: { reviewer: model }, ...session });

describe.skipIf(process.platform === 'win32')('the model of a helper in a pi session', () => {
  it.each([
    ['astra', 'openai', 'openai/gpt-6.3-astra'],
    ['sol', 'openai', 'openai/gpt-6.2-sol'],
    ['opus', 'anthropic', 'anthropic/claude-opus-5-6'],
    ['fable', 'anthropic', 'anthropic/claude-fable-5-2'],
    ['astra', 'azure', 'azure/gpt-6.3-astra'],
    ['sol', 'openrouter', 'openrouter/openai/gpt-6.2-sol'],
    ['opus', 'openrouter', 'openrouter/anthropic/claude-opus-5.6'],
  ])("for %s is the newest one, from the main session's provider %s", (family, provider, expected) => {
    expect(reviewer(family, { provider }).names).toEqual([expected]);
  });

  it.each(['anthropic', undefined])(
    "is the newest one of another provider when the main session's provider is %s and has none of the family",
    (provider) => {
      const { names } = reviewer('astra', { provider });
      expect(names).toHaveLength(1);
      expect(['azure/gpt-6.3-astra', 'openai/gpt-6.3-astra', 'openrouter/openai/gpt-6.3-astra']).toContain(names[0]);
    },
  );

  it("is the newest one in the list even when the main session's provider has only an older one", () => {
    const list = rows((row) => /^azure|^openai/.test(row) && !/^openai +gpt-6\.3-astra /.test(row));
    expect(reviewer('astra', { provider: 'openai', list }).names).toEqual(['azure/gpt-6.3-astra']);
  });

  it('compares versions as numbers', () => {
    const list = LISTED.replace(/^(openai +)gpt-6\.2-sol /m, '$1gpt-6.10-sol');
    expect(reviewer('sol', { provider: 'azure', list }).names).toEqual(['openai/gpt-6.10-sol']);
  });

  it.each(['gpt-6.1-sol', 'openai/chat-latest', 'anthropic/claude-opus-5', 'gpt-9-unlisted'])(
    'is the full name %s as written, also when pi cannot list its models',
    (name) => {
      expect(reviewer(name, { provider: 'openai' }).names).toEqual([name]);
      expect(reviewer(name, { list: null }).names).toEqual([name]);
    },
  );

  it.each([
    ['no config.json', undefined],
    ['an empty models.pi', {}],
  ])('is an astra for the reviewer and a sol for the other roles with %s', (_name, models) => {
    const found = ROLES.map((role) => modelFor(role, { models, provider: 'openai' }).names);
    const sol = ['openai/gpt-6.2-sol'];
    expect(found).toEqual([sol, sol, sol, ['openai/gpt-6.3-astra']]);
  });

  it("follows each role's own setting", () => {
    const models = { scout: 'opus', tester: 'gpt-6.1-sol', implementer: 'inherit' };
    const found = ROLES.map((role) => modelFor(role, { models, provider: 'anthropic' }).names);
    expect(found.slice(0, 3)).toEqual([['anthropic/claude-opus-5-6'], ['gpt-6.1-sol'], []]);
    expect(found[3]![0]).toMatch(/\/gpt-6\.3-astra$/);
  });
});

describe.skipIf(process.platform === 'win32')('a helper in a pi session gets no model, with the reason,', () => {
  it.each<[string, string, Session, RegExp]>([
    ['for inherit', 'inherit', {}, /inherit/],
    ['for a family pi does not list', 'grok', {}, /grok/],
    [
      'for a family of which pi lists only variants',
      'astra',
      { list: rows((row) => /astra-(healthcare|pro)|astra:batch|astra-latest/.test(row)) },
      /astra/,
    ],
    [
      'for a family that is only the start of a longer word',
      'sol',
      { list: rows((row) => /solar/.test(row)) },
      /\bsol\b/,
    ],
    ['when pi is not on PATH', 'astra', { list: null }, /\bpi\b/],
    ['when pi fails', 'astra', { exit: 1 }, /\bpi\b/],
    ['when pi has no models', 'astra', { list: NO_MODELS }, /\bpi\b/],
  ])('%s', (_case, model, session, reason) => {
    const { names, said } = reviewer(model, { provider: 'openai', ...session });
    expect(names).toEqual([]);
    expect(said).toMatch(reason);
  });
});

describe('the model command refuses what it would not use', () => {
  it.each<[string, string[], RegExp]>([
    ['an extra word', ['reviewer', '--tool', 'pi', EXTRA], new RegExp(EXTRA)],
    ['an unknown role', ['zzrole', '--tool', 'pi'], /scout/],
    ['another tool', ['reviewer', '--tool', 'zztool'], /zztool/],
  ])('%s', (_what, args, message) => {
    refusesWith(taskRepo(), ['model', ...args], message);
  });
});
