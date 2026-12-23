import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';

const section = (skill: string, heading: string) => readSkill(skill).split(`\n## ${heading}`)[1]!.split('\n## ')[0]!;

describe('a new session after the user went on without a repro test', () => {
  it('spawns no tester in Test and goes on to hand over to Build', () => {
    const step = lines(section('test', 'Setup'), 'without a repro test', 'spawn no tester');
    expect(step).toHaveLength(1);
    expect(step[0]).toMatch(/recorded decision/);
    expect(step[0]).toMatch(/step 4 of Steps/);
  });
});

describe('the PR draft at Done', () => {
  it('names each rule the user overruled, including one overruled at the commit', () => {
    const bullet = lines(section('done', '3. Commit message and PR description'), /^- Overruled rules:/);
    expect(bullet).toHaveLength(1);
    expect(bullet[0]).toMatch(/each decision where the user overruled/);
    expect(bullet[0]).toMatch(/at the commit below is added to the draft/);
  });
});
