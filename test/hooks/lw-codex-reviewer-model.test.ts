import { describe, expect, it } from 'vitest';
import { briefReviewer, catalog, codexEnv, doctor, okChecks, readCalls, startedRepo } from './fake-codex.js';

function modelFor(configured: string, models: string, profile = 'balanced') {
  const { PATH, calls } = codexEnv(true);
  const env = { PATH, FAKE_DOCTOR_OUT: doctor(okChecks), FAKE_MODELS_OUT: models };
  const b = briefReviewer(startedRepo({ codexModel: configured, profile }), env);
  return { reviewer: b.reviewer, debugCalls: readCalls(calls).filter((c) => c.argv[0] === 'debug') };
}

describe.skipIf(process.platform === 'win32')('brief reviewer model', () => {
  it('is the configured model when codex lists it', () => {
    const { reviewer } = modelFor('gpt-6.2-astra', catalog('gpt-6-astra', 'gpt-6.2-astra', 'gpt-7-codex'));
    expect(reviewer?.cli).toBe('codex');
    expect(reviewer?.model).toBe('gpt-6.2-astra');
  });

  it('is the newest listed astra model when the configured one is not listed', () => {
    const { reviewer } = modelFor(
      'gpt-9-astra',
      catalog('gpt-5-astra', 'gpt-6.9-astra', 'gpt-6.10-astra', 'gpt-6-astra', 'gpt-8-codex'),
    );
    expect(reviewer?.cli).toBe('codex');
    expect(reviewer?.model).toBe('gpt-6.10-astra');
  });

  it('hands the review to Claude and names the model when no astra model is listed', () => {
    const { reviewer } = modelFor('gpt-9-astra', catalog('gpt-6.2-sol', 'gpt-8-codex'));
    expect(reviewer?.cli).toBe('claude');
    expect(reviewer?.reason).toContain('gpt-9-astra');
  });

  it('runs no model check and reports no model for inherit', () => {
    const { reviewer, debugCalls } = modelFor('inherit', catalog('gpt-6.2-astra'));
    expect(reviewer?.cli).toBe('codex');
    expect(reviewer).not.toHaveProperty('model');
    expect(debugCalls).toEqual([]);
  });
});

describe.skipIf(process.platform === 'win32')('brief reviewer effort against the model levels', () => {
  const effortFor = (levels: string[] | undefined, profile = 'balanced') =>
    modelFor('gpt-6.2-astra', catalog({ slug: 'gpt-6.2-astra', levels }), profile).reviewer?.effort;

  it.each([
    [
      'the profile effort when the model lists it',
      ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
      'balanced',
      'high',
    ],
    ['the nearest lower listed level when the profile effort is not listed', ['low', 'medium'], 'balanced', 'medium'],
    ['the lowest level when only it is listed', ['low'], 'balanced', 'low'],
    ['the nearest lower level for the deep profile', ['low', 'medium', 'high'], 'deep', 'high'],
    ['the profile effort as is when the model lists no levels', undefined, 'balanced', 'high'],
    ['the profile effort as is when the model lists an empty set of levels', [], 'deep', 'xhigh'],
  ])('is %s', (_name, levels, profile, expected) => {
    expect(effortFor(levels, profile)).toBe(expected);
  });

  it('follows the levels of the fallback astra model when the configured one is not listed', () => {
    const models = catalog('gpt-8-codex', { slug: 'gpt-6-astra', levels: ['low', 'medium'] });
    expect(modelFor('gpt-9-astra', models).reviewer?.effort).toBe('medium');
  });
});
