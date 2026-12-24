import { describe, expect, it } from 'vitest';
import { lines, readSkill } from './helpers.js';
import { itemsOf, sectionOf } from './skill-text.js';

const review = readSkill('review');

describe('review skill step for an undecided finding answered with a go-back', () => {
  const step = itemsOf(sectionOf(review, 'Outcome')).find(
    (i) => /undecided finding/i.test(i) && /" reopen <plan\|test>/.test(i),
  )!;

  it('records the answer with its target between `resume` and `reopen`', () => {
    expect(step).toMatch(/`<location>: back to <?Plan\|Test>? — <[^>]*reason>`/);
    const [resume, record, reopen] = [/\bresume`/, /\badd finding\b/, /" reopen <plan\|test>/].map((r) =>
      step.search(r),
    );
    expect(record).toBeGreaterThan(resume!);
    expect(resume).toBeGreaterThan(-1);
    expect(reopen).toBeGreaterThan(record!);
  });
});

describe('a new session that goes on with a go-back answering an undecided finding', () => {
  const step = () => {
    const found = lines(sectionOf(review, 'Setup'), /undecided/i, /go(-| )back/i)[0];
    expect(found, 'a Setup step for the go-back of an undecided finding').toBeDefined();
    return found!;
  };

  it('runs the `reopen` with the recorded target', () => {
    expect(step()).toContain('reopen');
    expect(step()).toMatch(/\bPlan\b.{0,20}\bTest\b/i);
    expect(step()).toMatch(/record/i);
  });

  it('runs no review pass or `stage` command before it and asks no second question', () => {
    expect(step()).toMatch(/\b(no|not|never|without|nor|skip)\b[^.;]{0,60}\breview\b/i);
    expect(step()).toMatch(/\b(no|not|never|without|nor)\b[^.;]{0,80}\bstage\b/i);
    expect(step()).toMatch(/\b(no|not|never|without|nor)\b[^.;]{0,80}\b(ask|question)|\bask nothing\b/i);
  });
});
