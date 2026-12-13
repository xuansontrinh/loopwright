import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const outcome = readSkill('review').split('\n## Outcome')[1]!.split('\n## ')[0]!;
const items = outcome.split(/\n\n|\n(?=- )/);
const item = (...needles: RegExp[]) => items.find((i) => needles.every((n) => n.test(i)));

describe('review skill approach advice', () => {
  it('merges the advice of the passes with replan winning and the reasons joined', () => {
    expect(lines(outcome, /replan/, /patch/, /join/i)).not.toEqual([]);
  });

  it('checks each blocking finding by reading cited lines, proof and named decisions, before the fix round starts', () => {
    expect(lines(outcome, /cited lines/, /proof/, /decision/)).not.toEqual([]);
    expect(outcome.indexOf('cited lines')).toBeGreaterThan(-1);
    expect(outcome.indexOf('cited lines')).toBeLessThan(outcome.indexOf('/loopwright-build'));
  });

  it('does not run the full test suite for the check', () => {
    expect(lines(outcome, /cited lines/, /(not|no|never)[^.\n]*test (run|suite)/i)).not.toEqual([]);
  });

  it('asks the user one at a time to fix or dismiss a finding it doubts, logging a dismissal with the reason', () => {
    const doubted = item(/doubt/i, /fix or dismiss/i);
    expect(doubted).toBeDefined();
    expect(doubted).toMatch(/one at a time/i);
    expect(doubted).toMatch(/reason/);
    expect(doubted).toMatch(/log/i);
  });

  it('waits for the user before asking about a doubted finding', () => {
    const gates = item(/^Human gates/)!;
    expect(gates).toMatch(/doubt/i);
  });

  it('asks go back to Plan or patch, then reopens Plan after the answer with a fresh fix-round count', () => {
    const goBack = item(/replan/, /reopen plan/, /scope-change/);
    expect(goBack).toBeDefined();
    expect(goBack).toMatch(/patch/i);
    const at = (word: string) => goBack!.indexOf(word);
    expect(at('await-user')).toBeGreaterThan(-1);
    expect(at('await-user')).toBeLessThan(at('resume'));
    expect(at('resume')).toBeLessThan(at('reopen plan'));
  });

  it('waits for the user before asking go back to Plan or patch', () => {
    const gates = item(/^Human gates/)!;
    expect(gates).toMatch(/Plan/);
  });

  it('shows the advice at the fix-round cap and offers going back to Plan', () => {
    expect(item(/fix-round cap/, /advice/i, /(back to|reopen) Plan/i)).toBeDefined();
  });

  it('records the advice in the review log round line', () => {
    const logging = outcome.split('\n\n').find((p) => p.includes('add round'))!;
    expect(logging).toMatch(/advice/i);
  });
});
