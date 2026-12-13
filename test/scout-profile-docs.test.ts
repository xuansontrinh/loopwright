import { describe, expect, it } from 'vitest';
import { readRepoFile, readSkill } from './helpers.js';

const lines = (rel: string) => readRepoFile(rel).split('\n');

describe('profile question docs', () => {
  it('the flow skill gate list names the profile with the restatement', () => {
    const gate = readSkill('flow')
      .split('\n')
      .find((l) => /goal restatement/i.test(l));
    expect(gate).toMatch(/profile/i);
  });

  it('the workflow doc stops-and-waits list names the profile with the restatement', () => {
    const w = readRepoFile('docs/workflow.md');
    const list = w.split('## Where loopwright stops and waits for you')[1]!.split('\n## ')[0]!;
    expect(list).toMatch(/restatement[^\n]*profile/i);
  });

  it('the plan chart in the workflow doc asks the profile before the scout', () => {
    const w = readRepoFile('docs/workflow.md');
    const chart = w.slice(w.indexOf('in(["Goal, or an imported spec"])'));
    const restate = chart.slice(0, chart.indexOf('scout["Scout subagent'));
    expect(restate).toMatch(/profile/i);
  });

  it('the dogfood checklist has a plan line for the profile question before the scout', () => {
    expect(lines('docs/dogfood-checklist.md').some((l) => /^- \[ \] Plan[^\n]*profile[^\n]*scout/i.test(l))).toBe(true);
  });

  it('the benchmark answer sheet gives the profile answer on the restatement row', () => {
    const row = lines('docs/benchmarking.md').find((l) => l.startsWith('| Goal restatement'));
    expect(row).toMatch(/profile/i);
    expect(row).toMatch(/balanced/i);
  });

  it('the configuration doc says the scout runs at the profile chosen before it', () => {
    expect(readRepoFile('docs/configuration.md')).toMatch(
      /scout[^\n]*(profile|effort)[^\n]*chosen before|chosen before[^\n]*scout/i,
    );
  });
});
