import { describe, expect, it } from 'vitest';
import { readSkill } from './helpers.js';

const plan = readSkill('plan');
const review = readSkill('review');
const flow = readSkill('flow');
const done = readSkill('done');

const planConfirm = plan.split('## 7. Confirm')[1]!.split('## Fix tasks')[0]!;
const reviewAfterPass = review.split('## After a pass')[1]!;
const flowOffer = flow.split('## Fresh session offer')[1]!.split('## Gates')[0]!;

describe('safe points in the skills', () => {
  it('offers a fresh session inside the plan confirmation for standard and large tiers only', () => {
    expect(planConfirm).toContain('continue in a fresh session');
    expect(planConfirm).toMatch(/standard/);
    expect(planConfirm).toMatch(/large/);
    expect(planConfirm).toMatch(/small/);
    expect(planConfirm).toMatch(/reopened/);
    expect(planConfirm).toMatch(/small[^\n]*reopened[^\n]*keep[^\n]*no fresh.session offer/i);
  });

  it('states the fresh-session reason as a tradeoff and that the task file holds the plan', () => {
    expect(planConfirm).toMatch(/whole conversation/i);
    expect(planConfirm).toMatch(/saves tokens when much of the task remains/i);
    expect(planConfirm).toMatch(/can cost more than it saves on a short task/i);
    expect(planConfirm).toMatch(/task file holds the plan/i);
  });

  it('makes the offer after a large slice review and moves the task to the stage that comes next', () => {
    expect(reviewAfterPass).toContain('"Fresh session offer" in `loopwright-flow`');
    expect(reviewAfterPass).toContain('lw.mjs" stage test');
  });

  it('advances to Test before the turn ends', () => {
    expect(planConfirm).toContain('lw.mjs" stage test');
  });

  it('writes Notes for Done before a reset and Done reads them', () => {
    expect(planConfirm).toContain('section "Notes for Done" --append');
    expect(flowOffer).toContain('section "Notes for Done" --append');
    expect(done).toContain('## Notes for Done');
    expect(done.split('## 1. Knowledge')[1]!.split('## 2.')[0]).toContain('## Notes for Done');
  });

  it('writes the notes before the stage is advanced', () => {
    for (const s of [planConfirm, flowOffer]) {
      expect(s.indexOf('section "Notes for Done"')).toBeGreaterThan(-1);
      expect(s.indexOf('section "Notes for Done"')).toBeLessThan(s.indexOf('lw.mjs" stage '));
    }
  });

  it('saves the handoff note of a large task before the plan confirmation asks', () => {
    const note = planConfirm.indexOf('save the handoff note before you ask');
    expect(note).toBeGreaterThan(-1);
    expect(note).toBeLessThan(planConfirm.indexOf('the confirmation offers three answers'));
  });

  it('never adds a decision again that the starting context lists as left out', () => {
    expect(flowOffer).toMatch(/`Left out`[^\n]*replaced or for another slice[^\n]*never added again/);
    expect(planConfirm).not.toContain('is missing, with `add decision`');
  });

  it('moves a small feature from Plan to Build and every other task to Test', () => {
    expect(flowOffer).toContain('After Plan, Build for a small feature and Test for every other task');
  });

  it('sends tests that Review returned after a pull back to Review, not to Build', () => {
    const marker = 'then back to Review';
    expect(review).toContain(`lw.mjs" reopen test "<the pull decision in words>; ${marker}"`);
    expect(readSkill('test')).toMatch(new RegExp(`${marker}[^\\n]*the next stage is Review`));
    expect(flowOffer).toContain('Build after Test (Review, when Review sent the tests there after a pull)');
  });

  it('tells the user what to type', () => {
    for (const s of [planConfirm, flowOffer]) expect(s).toContain('`/clear`, then `/loopwright-flow`');
  });

  it('carries on in the same session if the user does not clear', () => {
    expect(planConfirm).toMatch(/same session[^\n]*continue with `\/loopwright-test`/);
    expect(flowOffer).toMatch(/same session[^\n]*continue with the next stage/);
  });

  it('lists the offer as a gate and says a fresh-session answer ends the turn', () => {
    expect(flow.split('## Gates')[1]).toContain('fresh session');
    expect(flow.split('## Run')[1]!.split('## Gates')[0]).toContain('fresh session');
  });
});
