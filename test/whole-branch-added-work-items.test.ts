import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';
import { refused } from './hooks/lw-write-helpers.js';
import { slicedTask } from './hooks/work-items-fixtures.js';

describe.each([
  ['the implementer', lines(readContent('agents/implementer.md'), 'You may add a work item')[0]!],
  ['Plan', lines(readSkill('plan'), 'The user confirms or edits each item')[0]!],
])('%s adding a work item in a large task', (_, rule) => {
  it('puts it under --slice whole when the current work is the whole branch', () => {
    const clauses = rule.split(/;|\.(?:\s|$)/);
    expect(clauses.filter((c) => c.includes('--slice whole') && /whole[- ]branch/i.test(c))).not.toEqual([]);
  });

  it('still puts it under --slice S<n> for a slice', () => {
    // The line's `edit --slice S<n>|whole` part would otherwise satisfy this on its own.
    expect(rule.replace('--slice S<n>|whole', '')).toContain('--slice S<n>');
  });
});

describe('add work-item without --slice in a task with slices', () => {
  it('is refused with an error naming --slice S<n> and --slice whole, and writes nothing', () => {
    const { repo } = slicedTask();
    refused(repo, ['add', 'work-item'], /add work-item: (?=.*--slice S<n>)(?=.*--slice whole)/, 'text\n');
  });
});
