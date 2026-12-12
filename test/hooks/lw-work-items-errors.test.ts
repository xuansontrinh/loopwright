import { describe, expect, it } from 'vitest';
import { refused } from './lw-write-helpers.js';
import { flatTask } from './work-items-fixtures.js';

describe('work item commands refuse bad input with their own message', () => {
  it('add takes one line of text', () => {
    const { repo } = flatTask();
    refused(repo, ['add', 'work-item'], /add work-item takes one line of text/, 'one\ntwo\n');
  });

  it('mark takes todo or done for a work item', () => {
    const { repo } = flatTask(['- W1 ⬜ first']);
    refused(repo, ['mark', 'W1', 'passed'], /state of a work item is todo or done/);
  });

  it('add does not take --tag', () => {
    const { repo } = flatTask();
    refused(repo, ['add', 'work-item', '--tag', 'asked'], /add work-item does not take --tag/, 'text\n');
  });
});
