import { describe, expect, it } from 'vitest';
import { WRITER_BODY, refused, write, writerTask } from './lw-write-helpers.js';

describe('decision label edges', () => {
  it('refuses a decision that would replace itself', () => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'D4', '--replaces', 'D4'], /D4 cannot replace itself/);
  });

  it.each([
    ['A1', '--slice', 'S1'],
    ['A1', '--replaces', 'D1'],
    ['AC1', '--slice', 'S1'],
  ])('refuses a label on %s with %s', (id, flag, value) => {
    const { repo } = writerTask();
    refused(repo, ['edit', id, flag, value], new RegExp(`edit ${id} does not take ${flag}`));
  });

  it.each([
    ['slice: on add', ['add', 'decision', '--tag', 'asked', '--slice', 'S1'], 'newer\nslice: S9\n'],
    ['replaces: on add', ['add', 'decision', '--tag', 'asked'], 'newer\n- replaces: D1\n'],
    ['slice: on edit', ['edit', 'D1', '--sub-lines'], 'slice: S2\n'],
    ['replaces: on edit', ['edit', 'D1', '--sub-lines'], 'rejected: c\n  - replaces: D1\n'],
  ])('refuses %s typed as a sub-line', (_name, args, input) => {
    const { repo } = writerTask();
    refused(repo, args, /with --slice and --replaces, not as a sub-line/, input);
  });

  it('removes every sub-line of an assumption, also one that looks like a label', () => {
    const { repo } = writerTask();
    write(repo, ['edit', 'A1', '--sub-lines'], 'slice: old\nreplaces: old\n');
    const text = write(repo, ['edit', 'A1', '--sub-lines'], '');
    expect(text).not.toMatch(/(slice|replaces): old/);
  });

  it('labels the decision, not a sub-line of an earlier one that starts with its id', () => {
    const { repo } = writerTask(WRITER_BODY.replace('  - rejected: x, because y', '  - D4 only applies in first'));
    const text = write(repo, ['edit', 'D4', '--slice', 'S1']);
    expect(text).toContain('  - D4 only applies in first\n- D4 ☑️ [batch-confirmed] fourth\n  - slice: S1\n');
  });

  it('labels only the named decision, under its own line', () => {
    const { repo } = writerTask();
    const text = write(repo, ['edit', 'D1', '--slice', 'S1']);
    expect(text).toContain('- D1 🙋 [asked] first\n  - slice: S1\n  - rejected: x, because y\n- D4 ');
  });
});
