import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const plan = readFileSync(contentRoot() + 'skills/loopwright-plan/SKILL.md', 'utf8');
const section = (heading: RegExp) => {
  const start = plan.search(heading);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = plan.slice(start + 1);
  const next = rest.search(/\n## /);
  return rest.slice(0, next < 0 ? undefined : next);
};
const questions = () => section(/## 4\. High-impact questions/);
const proposal = () => section(/## 6\. Proposal/);

describe('work beyond the goal in the questions step', () => {
  it('checks each answer against the restated goal before the next question', () => {
    const text = questions();
    expect(text).toMatch(/beyond the (restated )?goal/);
    expect(text).toMatch(/batch override|override/i);
    expect(text).toMatch(/before (asking )?the next question/);
  });

  it('says roughly how much work the extra part adds, in the plan units', () => {
    const text = questions();
    expect(text).toMatch(/acceptance criteria|work items/);
    expect(text).toMatch(/own slice/);
    expect(text).toMatch(/tier/);
  });

  it('asks whether to keep it in this task or save it as a stub', () => {
    expect(questions()).toMatch(/keep it in this task/i);
    expect(questions()).toMatch(/stub/);
  });
});

describe('work beyond the goal in the proposal', () => {
  it('checks the criteria, slices and work items Plan proposes against the goal', () => {
    const text = proposal();
    expect(text).toMatch(/beyond the (restated )?goal/);
    expect(text).toMatch(/acceptance criteria, slices and work items/);
  });

  it('asks one question listing every item and lets the user pick which become stubs', () => {
    const text = proposal();
    expect(text).toMatch(/ONE question|one question/);
    expect(text).toMatch(/every item|all of them|each item/);
    expect(text).toMatch(/which become stubs|which (ones )?(become|are saved as) stubs/);
  });
});

describe('what beyond the goal means', () => {
  it('is something the goal neither asks for nor needs in order to work', () => {
    expect(plan).toMatch(/neither asks for nor needs/);
  });

  it('does not count required docs and lists or edge cases of the goal', () => {
    expect(plan).toMatch(/docs and lists[^.]*require/);
    expect(plan).toMatch(/edge cases of the goal's own behavior/);
  });
});

describe('saving the split-off part', () => {
  it('parks it without blocks and writes the stub goal from the file', () => {
    expect(plan).toMatch(/lw\.mjs" park[^\n]*/);
    expect(plan).toMatch(/without `--blocks`|no `--blocks`|never `--blocks`/);
    expect(plan).toMatch(/section Goal --set --file/);
  });

  it('does not hand off to the park skill', () => {
    expect(plan).toMatch(/not (by )?hand(ing)? ?(it )?off to[^\n]*loopwright-park|never hand[^\n]*loopwright-park/);
  });

  it('records the answer as an asked decision with a rejected line', () => {
    const text = questions();
    expect(text).toMatch(/keep it in this task/i);
    expect(text).toMatch(/add decision --tag asked/);
    expect(text).toMatch(/rejected/);
  });
});

describe('criteria that only re-check existing behavior', () => {
  it('leaves the criterion out and names the covering test as file:line', () => {
    const text = proposal();
    expect(text).toMatch(/re-check/);
    expect(text).toMatch(/already checks/);
    expect(text).toMatch(/file:line/);
    expect(text).toMatch(/add assumption/);
  });

  it('keeps the criterion and says why when no existing test covers it', () => {
    expect(proposal()).toMatch(/no existing test/);
    expect(proposal()).toMatch(/says why|say why/);
  });
});
