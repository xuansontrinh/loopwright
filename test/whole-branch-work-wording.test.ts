import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';

describe('wording that covers all whole-branch work, not only fix rounds', () => {
  it('lets Plan learn from the implementer brief that work stays on the whole branch', () => {
    expect(lines(readSkill('plan'), 'The user confirms or edits each item')[0]).toContain(
      'as after a go-back that stays on the whole branch, where the `slice` that `node "{{LW_HOME}}/hooks/lw.mjs" brief implementer` prints is `whole branch`',
    );
  });

  it('puts whole-branch work items under the "Whole branch" line of the task file template', () => {
    expect(lines(readSkill('plan'), 'Omit `## Slices`')[0]).toContain(
      'or, for whole-branch work, under a final "Whole branch" line,',
    );
  });

  it('names the work items the implementer takes for the whole branch', () => {
    expect(lines(readContent('agents/implementer.md'), 'The task file lists the work items')[0]).toContain(
      'for the whole branch, those under the "Whole branch" line',
    );
  });

  it('has Build take every kind of whole-branch work without a slice limit', () => {
    expect(lines(readSkill('build'), 'the current slice is `slice`')[0]).toContain(
      '`whole branch` → this is whole-branch work (a fix round of the whole-branch review, picked minor findings, or a go-back that stays on the whole branch); no slice limit.',
    );
  });

  it('has Test hand a whole-branch go-back to Build as work on the whole branch', () => {
    expect(lines(readSkill('test'), /^ +- `whole branch` /)[0]).toContain('and Build works on the whole branch.');
  });

  it('describes the minor fixes in the Now line and on their own line in the workflow doc', () => {
    const progress = lines(readRepoFile('docs/workflow.md'), 'opens with a progress list')[0];
    expect(progress).toContain('"minor fixes" while the minor findings you picked are fixed');
    expect(progress).toContain(
      'the steps that fix the minor findings you picked sit on a line of their own, `🧩 **minor fixes:** …`',
    );
  });

  it('describes where the work items of whole-branch work sit in the workflow doc', () => {
    expect(lines(readRepoFile('docs/workflow.md'), 'The work items are the ordered list')[0]).toContain(
      'the items of whole-branch work sit under a "Whole branch" line after the last slice',
    );
  });
});
