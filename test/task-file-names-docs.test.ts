import { describe, expect, it } from 'vitest';
import { readRepoFile, readSkill } from './helpers.js';

const plan = readSkill('plan');

describe('task file names in the docs', () => {
  it('the plan skill creates the task with only the title on stdin', () => {
    const create = plan.slice(plan.indexOf('Then create the task file with `start`'));
    const command = create.match(/lw\.mjs" start ([^\n]*)\n/)![1]!;
    expect(command).not.toMatch(/tasks\//);
    expect(command).toMatch(/^--profile <chosen profile>/);
  });

  it('the plan skill Task file section gives the date and time name pattern', () => {
    const section = plan.split('## Task file')[1]!.split('\n')[2]!;
    expect(section).toContain('<YYYY-MM-DD>-<HH-MM>-<readable-title>.md');
  });

  it.each(['README.md', 'docs/workflow.md'])('%s shows the date and time name pattern', (rel) => {
    expect(readRepoFile(rel)).toContain('<date>-<HH-MM>-<title>.md');
    expect(readRepoFile(rel)).not.toMatch(/tasks\/<date>-<title>\.md/);
  });
});
