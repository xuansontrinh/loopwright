import { describe, expect, it } from 'vitest';
import { MARKS, TAG_ICONS } from './hooks/task-file-fixtures.js';
import { readRepoFile } from './helpers.js';

const workflow = readRepoFile('docs/workflow.md');

describe('workflow doc on reading the task file', () => {
  it('no longer says the task file stays written for the agents', () => {
    expect(workflow).not.toContain('stays written for the agents');
  });

  it('has a passage that names the progress list in the task file', () => {
    const paragraph = workflow.split(/\n\s*\n/).find((p) => /progress list/i.test(p));
    expect(paragraph).toBeDefined();
    expect(paragraph).toMatch(/task file/i);
  });

  it('gives the icon legend for the progress marks and the decision tags', () => {
    for (const icon of [
      ...Object.values(MARKS),
      TAG_ICONS.asked!,
      TAG_ICONS['batch-confirmed']!,
      TAG_ICONS.overridden!,
    ]) {
      expect(workflow, icon).toContain(icon);
    }
  });
});
