import { describe, expect, it } from 'vitest';
import { catalog, reviewerWithModels } from './fake-codex.js';

const reviewerFor = (configured: string, models: string) => reviewerWithModels(configured, models).reviewer;

describe.skipIf(process.platform === 'win32')('brief reviewer family names', () => {
  it('astra picks the newest listed astra model', () => {
    const r = reviewerFor('astra', catalog('gpt-6.2-astra', 'gpt-6.3-astra', 'gpt-6-astra', 'gpt-7-codex'));
    expect(r?.cli).toBe('codex');
    expect(r?.model).toBe('gpt-6.3-astra');
  });

  it('orders versions numerically so 6.10 beats 6.9', () => {
    expect(reviewerFor('astra', catalog('gpt-6.9-astra', 'gpt-6.10-astra'))?.model).toBe('gpt-6.10-astra');
  });

  it('sol picks the newest listed sol model and never an astra one', () => {
    const r = reviewerFor('sol', catalog('gpt-6.3-astra', 'gpt-6.1-sol', 'gpt-6.2-sol'));
    expect(r?.model).toBe('gpt-6.2-sol');
  });

  it('a full model name is a pin even when a newer model of the family is listed', () => {
    const r = reviewerFor('gpt-6.2-astra', catalog('gpt-6.3-astra', 'gpt-6.2-astra'));
    expect(r?.cli).toBe('codex');
    expect(r?.model).toBe('gpt-6.2-astra');
  });

  it('a pin that is not listed falls back to the newest listed model of its own family', () => {
    const r = reviewerFor('gpt-6.9-sol', catalog('gpt-6.3-astra', 'gpt-6.1-sol', 'gpt-6.2-sol'));
    expect(r?.cli).toBe('codex');
    expect(r?.model).toBe('gpt-6.2-sol');
  });

  it('a family with no listed model hands the review to Claude and names the setting value', () => {
    const r = reviewerFor('terra', catalog('gpt-6.3-astra', 'gpt-6.2-sol'));
    expect(r?.cli).toBe('claude');
    expect(r?.reason).toContain('terra');
  });

  it('a family pick skips entries marked hidden', () => {
    const r = reviewerFor('astra', catalog('gpt-6.2-astra', { slug: 'gpt-6.3-astra', visibility: 'hide' }));
    expect(r?.model).toBe('gpt-6.2-astra');
  });

  it('an exact pin is used even when the entry is hidden', () => {
    const r = reviewerFor('gpt-6.3-astra', catalog('gpt-6.2-astra', { slug: 'gpt-6.3-astra', visibility: 'hide' }));
    expect(r?.model).toBe('gpt-6.3-astra');
  });

  it('a family matches whole dash-separated parts only', () => {
    const r = reviewerFor('astra', catalog('gpt-6.3-astral', 'gpt-6.2-astra'));
    expect(r?.model).toBe('gpt-6.2-astra');
  });

  it('a family that only a longer word matches hands the review to Claude', () => {
    expect(reviewerFor('astra', catalog('gpt-6.3-astral'))?.cli).toBe('claude');
  });
});
