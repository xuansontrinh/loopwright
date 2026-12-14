import { afterEach, describe, expect, it } from 'vitest';
import { codexModelResolver } from '../src/install/codex-models.js';
import { catalog, codexEnv, readCalls } from './hooks/fake-codex.js';

const original = { PATH: process.env.PATH, FAKE_MODELS_OUT: process.env.FAKE_MODELS_OUT };
afterEach(() => {
  process.env.PATH = original.PATH;
  if (original.FAKE_MODELS_OUT === undefined) delete process.env.FAKE_MODELS_OUT;
  else process.env.FAKE_MODELS_OUT = original.FAKE_MODELS_OUT;
});

function fakeCodex(models: string) {
  const { PATH, root, calls } = codexEnv(true);
  process.env.PATH = PATH;
  process.env.FAKE_MODELS_OUT = models;
  return { cwd: root, calls: () => readCalls(calls).length };
}

describe.skipIf(process.platform === 'win32')('codexModelResolver', () => {
  it('falls back an unlisted pin when another role needed the list, whatever the role order', () => {
    const { cwd, calls } = fakeCodex(catalog('gpt-6.3-astra', 'gpt-6.2-sol'));
    const warnings: string[] = [];
    const settings = ['gpt-6.9-sol', 'astra', 'gpt-6.3-astra', 'gpt-6.9-terra'];
    const resolve = codexModelResolver(cwd, settings, (role) => warnings.push(role));
    expect(resolve('a', 'gpt-6.9-sol').model).toBe('gpt-6.2-sol');
    expect(resolve('b', 'astra').model).toBe('gpt-6.3-astra');
    expect(resolve('c', 'gpt-6.3-astra').model).toBe('gpt-6.3-astra');
    expect(resolve('d', 'gpt-6.9-terra').model).toBeUndefined();
    expect(warnings).toEqual(['d']);
    expect(calls()).toBe(1);
  });

  it('keeps pins and inherit without asking codex when no setting is a family', () => {
    const { cwd, calls } = fakeCodex(catalog('gpt-6.3-astra'));
    const resolve = codexModelResolver(cwd, ['gpt-6.9-sol', 'inherit'], () => {});
    expect(resolve('a', 'gpt-6.9-sol').model).toBe('gpt-6.9-sol');
    expect(resolve('b', 'inherit').model).toBe('inherit');
    expect(calls()).toBe(0);
  });

  it('warns once per role however often it is resolved', () => {
    const { cwd } = fakeCodex('');
    const warnings: string[] = [];
    const resolve = codexModelResolver(cwd, ['astra'], (role) => warnings.push(role));
    resolve('a', 'astra');
    resolve('a', 'astra');
    expect(warnings).toEqual(['a']);
  });
});
