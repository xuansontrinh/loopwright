import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from './helpers.js';

const section = (text: string, heading: string) => text.split(heading)[1]!.split('\n## ')[0]!;
const goBackOrPatch = [/blocking/i, /Plan/, /patch/i];

describe('go-back-or-patch question docs', () => {
  it('is in the flow skill Gates list', () => {
    expect(lines(section(readSkill('flow'), '## Gates'), ...goBackOrPatch)).not.toEqual([]);
  });

  it('is in the docs/workflow.md stop list', () => {
    const stops = section(readRepoFile('docs/workflow.md'), '## Where loopwright stops and waits for you');
    expect(lines(stops, ...goBackOrPatch)).not.toEqual([]);
  });

  it('is on the dogfood checklist', () => {
    expect(lines(readRepoFile('docs/dogfood-checklist.md'), ...goBackOrPatch)).not.toEqual([]);
  });

  it('has a benchmarking answer sheet row answering patch', () => {
    const rows = lines(readRepoFile('docs/benchmarking.md'), /^\|/, /blocking/i, /Plan/);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.split('|').filter(Boolean).at(-1)).toMatch(/patch/i);
  });
});

describe('go-back reasons', () => {
  it('name blocking findings that show a wrong approach in the flow skill', () => {
    expect(lines(readSkill('flow'), /Going back is the user's choice/, /blocking finding/i, /approach/i)).not.toEqual(
      [],
    );
  });

  it('name blocking findings that show a wrong approach in the enforcement doc', () => {
    const going = section(readRepoFile('docs/enforcement.md'), '## Going back after Build began');
    expect(lines(going, /blocking finding/i, /approach/i)).not.toEqual([]);
  });
});
