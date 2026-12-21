import { describe, expect, it } from 'vitest';
import { readSkill } from './helpers.js';

const lineWith = (body: string, needle: RegExp) => body.split('\n').find((l) => needle.test(l)) ?? '';

describe('a bug-like goal is never turned into a fix silently', () => {
  it('plan skill asks before switching to kind fix', () => {
    const line = lineWith(readSkill('plan'), /looks like a bug/);
    expect(line).toContain('never switch silently');
    expect(line).toContain('Run this as a fix (repro test first)?');
    expect(line).not.toContain('without asking');
  });

  it('flow skill lists the question among the gates and credits Plan after the user agrees', () => {
    const body = readSkill('flow');
    expect(lineWith(body, /"run this as a fix\?" question/)).toContain('bug-like goal');
    expect(lineWith(body, /by Plan after the user agrees/)).toContain('kind: fix');
  });
});

describe('sibling gate and fix rounds in review', () => {
  const body = readSkill('review');

  it('counts fix rounds only after the last scope change', () => {
    const line = lineWith(body, /Fix round `k` =/);
    expect(line).toContain('after the last `- Scope change:` line');
    expect(line).toContain('all of them if there is none');
  });

  it('takes the verdict round number from the id the round writer prints, never from counting lines', () => {
    const step = lineWith(body, /prints `\{ "id": "R<n>" \}`/);
    expect(step).toContain('`verdict --round <n>`');
    expect(step).toContain('never work it out by counting lines');
    expect(lineWith(body, /Fix round `k` =/)).toContain('Never count lines for the round number `n`');
  });

  it('stops when the fix-round cap is reached or exceeded', () => {
    expect(lineWith(body, /Fix rounds used = k/)).toContain('reaches or exceeds');
  });

  it('asks the sibling gate once, at the final pass, never after a slice review', () => {
    const line = lineWith(body, /sibling gate: asked once/);
    expect(line).toContain('at the final pass');
    expect(line).toContain('whole-branch review for large');
    expect(line).toContain('never after a slice review');
  });

  it('slice reviews record Sibling lines that the final pass collects', () => {
    expect(lineWith(body, /records its merged `siblings`/)).toContain('add sibling');
    const final = lineWith(body, /At the final pass, take/);
    expect(final).toContain('every `Sibling` line after the last `- Scope change:` line');
    expect(final).toContain('await-user');
  });

  it('including siblings logs a scope change and reopens plan with a fresh budget', () => {
    const line = lineWith(body, /Include → run/);
    expect(line).toContain('add scope-change');
    expect(line).toContain('reopen plan');
    expect(line).toContain('fresh fix-round budget');
  });
});
