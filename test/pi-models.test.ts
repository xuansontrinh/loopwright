import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, readConfig } from '../src/core/config.js';
import { readContent } from './helpers.js';
import { piFields, piTarget, ROLES } from './pi-install-helpers.js';

const DEFAULTS = { scout: 'sol', tester: 'sol', implementer: 'sol', reviewer: 'astra' };

function configFile(models: object): string {
  const path = join(mkdtempSync(join(tmpdir(), 'lw-pi-config-')), 'config.json');
  writeFileSync(path, JSON.stringify({ models }));
  return path;
}

describe('models.pi', () => {
  it.each([
    ['DEFAULT_CONFIG', () => DEFAULT_CONFIG],
    ['default-config.json', () => JSON.parse(readContent('hooks/default-config.json'))],
  ])('is astra for the reviewer and sol for the other roles in %s', (_name, load) => {
    expect(load().models.pi).toEqual(DEFAULTS);
  });

  it.each([
    ['a missing config.json', () => join(tmpdir(), 'no-such-folder/config.json')],
    ['a config.json without it', () => configFile({ codex: { reviewer: 'astra' } })],
  ])('has the defaults for %s', (_name, path) => {
    expect(readConfig(path()).models.pi).toMatchObject(DEFAULTS);
  });

  it.each(ROLES)('has the default for the %s when only the other roles are set', (role) => {
    const { [role]: _left, ...others } = Object.fromEntries(ROLES.map((r) => [r, 'openai/gpt-6.2-sol']));
    expect(readConfig(configFile({ pi: others })).models.pi).toMatchObject({
      ...others,
      [role]: DEFAULTS[role as keyof typeof DEFAULTS],
    });
  });
});

describe('the model line of a pi agent file', () => {
  /** A repo with `pi` as its models.pi, and the model line of each agent file after `command`. */
  function install() {
    const { repo, run, agent } = piTarget('repo');
    mkdirSync(join(repo, '.loopwright'));
    return (command: string, pi: object) => {
      writeFileSync(join(repo, '.loopwright/config.json'), JSON.stringify({ models: { pi } }));
      run([command]);
      return Object.fromEntries(ROLES.map((role) => [role, piFields(agent(role)).model]));
    };
  }

  it('is a full model name as written', () => {
    const models = {
      scout: 'gpt-6.2-sol',
      tester: 'openai/chat-latest',
      implementer: 'anthropic/claude-opus-5-6',
      reviewer: 'claude-fable-5',
    };
    expect(install()('init', models)).toEqual(models);
  });

  it('is left out for a family name and for inherit', () => {
    const none = Object.fromEntries(ROLES.map((role) => [role, undefined]));
    const modelsAfter = install();
    expect(modelsAfter('init', {})).toEqual(none);
    expect(modelsAfter('update', { scout: 'inherit', tester: 'opus', implementer: 'sol', reviewer: 'fable' })).toEqual(
      none,
    );
  });

  it('follows a changed setting on update', () => {
    const modelsAfter = install();
    expect(modelsAfter('init', { reviewer: 'openai/gpt-6.3-astra' }).reviewer).toBe('openai/gpt-6.3-astra');
    expect(modelsAfter('update', { reviewer: 'openai/gpt-6.4-astra' }).reviewer).toBe('openai/gpt-6.4-astra');
    expect(modelsAfter('update', { reviewer: 'astra' }).reviewer).toBeUndefined();
  });
});
