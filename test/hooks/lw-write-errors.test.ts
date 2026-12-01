import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { refused, write, writerTask } from './lw-write-helpers.js';

describe('writer command refusals', () => {
  it('add decision refuses a missing or unknown tag', () => {
    const { repo } = writerTask();
    refused(repo, ['add', 'decision'], /add decision needs --tag/, 'x\n');
    refused(repo, ['add', 'decision', '--tag', 'bogus'], /add decision needs --tag/, 'x\n');
  });

  it('add refuses a call without text on stdin', () => {
    const { repo } = writerTask();
    refused(repo, ['add', 'slice'], /add slice needs its text on stdin/);
  });

  it('add --resolves refuses a question that is not open and writes nothing', () => {
    const { repo } = writerTask();
    refused(repo, ['add', 'decision', '--tag', 'asked', '--resolves', 'Never asked?'], /no open question/, 'x\n');
  });

  it('add finding refuses a review log with no round', () => {
    const { repo } = writerTask('## 🔁 Review log\n\n- Simplify: 0 obvious applied — apply pending\n');
    refused(repo, ['add', 'finding'], /no review round/, 'src/a.ts:1: fix — x\n');
  });

  it('mark simplify refuses a log with no line waiting to be applied', () => {
    const { repo } = writerTask();
    write(repo, ['mark', 'simplify', 'applied']);
    refused(repo, ['mark', 'simplify', 'applied'], /no Simplify line is waiting/);
  });

  it('mark refuses an unknown state', () => {
    const { repo } = writerTask();
    refused(repo, ['mark', 'S1', 'done'], /todo, tested or passed/);
  });

  it('edit refuses a call with no new text', () => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'D1'], /edit needs the new text/);
  });

  it('set refuses a value together with --unset', () => {
    const { repo } = writerTask();
    refused(repo, ['set', 'tier', 'small', '--unset'], /usage: set/);
  });

  it('add prints the id it assigned', () => {
    const { repo } = writerTask();
    const r = runLw(repo, ['add', 'decision', '--tag', 'asked'], 'x\n');
    expect(JSON.parse(r.stdout)).toEqual({ id: 'D5' });
  });
});
