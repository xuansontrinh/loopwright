import { describe, expect, it } from 'vitest';
import { ASKS_ONLY_THE_REST, expectSavedBeforeResume } from './answer-order.js';
import { lines, readContent, readSkill } from './helpers.js';
import { itemsOf, sectionOf } from './skill-text.js';

const review = readSkill('review');
const done = readSkill('done');
const build = readSkill('build');
const test = readSkill('test');

const item = (skill: string, section: string, needle: string | RegExp) =>
  itemsOf(sectionOf(skill, section)).find((i) => (typeof needle === 'string' ? i.includes(needle) : needle.test(i)));

const SAVES = /save answer|add decision/;

describe('an answer that sends the task back is saved, then `resume` and the go-back run as one call', () => {
  it.each([
    [
      'a wrong approach',
      () => item(review, 'Outcome', '"go back to Plan or patch"'),
      /add scope-change/,
      'reopen plan',
    ],
    [
      'an undecided finding',
      () => item(review, 'Outcome', /undecided finding the user wants resolved/i),
      /add finding/,
      'reopen <plan|test>',
    ],
    [
      'included siblings',
      () => item(review, 'Outcome', '"siblings of the fixed bug"'),
      /add scope-change/,
      'reopen plan',
    ],
    [
      'a minor finding in a locked test',
      () => item(review, 'Outcome', '"minor findings"'),
      /add minor-answer/,
      'reopen test',
    ],
    ['the scope change at Done', () => sectionOf(done, 'Going back'), /add scope-change/, 'reopen <plan|test>'],
    ['the decision at Done', () => sectionOf(done, 'Going back'), /add decision/, 'reopen <plan|test>'],
  ])('for %s', (_name, step, save, act) => {
    expectSavedBeforeResume(step(), save, act);
  });
});

describe('an answer is saved while the task still waits', () => {
  it.each([
    ['a moved branch in Build', () => item(build, 'Setup', '"branch moved"'), SAVES],
    ['a moved branch in Review', () => item(review, 'Setup', '"branch moved"'), SAVES],
    ['upstream changes', () => item(build, 'Setup', '"upstream changed"'), /save answer|add decision|\brecord\b/],
    ['a blocked check in Build', () => item(build, 'Steps', '"blocked check cannot run"'), SAVES],
    ['a blocked check in Review', () => item(review, 'Outcome', /Only ask the user when a check cannot run/), SAVES],
    ['the slice commit', () => item(review, 'After a pass', '"commit the slice"'), /save answer/],
    ['a failed slice commit', () => lines(review, '"commit failed"')[0], /save answer/],
    ['the commit at Done', () => item(done, '4. Commit', '"commit the work"'), /save answer/],
    ['a failed commit at Done', () => lines(done, '"commit failed"')[0], /save answer/],
    ['a blocked branch', () => readContent('prompts/blocked-branch.md'), /save answer/],
  ])('for %s', (_name, step, save) => {
    expectSavedBeforeResume(step(), save);
  });

  it('for a deviation to be fixed', () => {
    const step = item(build, 'Steps', '"deviations in build"')!;
    const waiting = step.slice(0, step.indexOf('lw.mjs" resume')).split(/\.\s/);
    expect(waiting.filter((s) => /\bfix(ed)?\b/.test(s) && /\b(record|save)\b|add work-item/.test(s))).not.toEqual([]);
  });

  it('by the general rule for every question in Review', () => {
    expect(lines(review, /^Human gates/)[0]).toMatch(/\b(save|record)\w*\b[^.]*\bresume\b/i);
  });

  it('with the approved message for a commit', () => {
    for (const step of [
      item(review, 'After a pass', '"commit the slice"'),
      item(done, '4. Commit', '"commit the work"'),
    ])
      expect(step).toMatch(/\bmessage\b[^.]{0,120}save answer|save answer[^.]{0,120}\bmessage\b/);
  });
});

describe('a new session acts on the saved answer and does not ask it again', () => {
  it.each([
    ['a moved branch in Build', build, /branch moved|moved branch/i],
    ['a moved branch in Review', review, /branch moved|moved branch/i],
    ['upstream changes', build, /upstream/i],
    ['a blocked check in Build', build, /blocked check/i],
    ['a blocked check in Review', review, /blocked check/i],
    ['a blocked check in Test', test, /blocked check/i],
    ['what the tester could not cover or needs', test, /could not cover|`Uncovered`/i],
    ['the slice commit', review, /\bcommit\b/],
    ['the commit at Done', done, /\bcommit\b/],
  ])('for %s', (_name, skill, topic) => {
    expect(lines(skill, topic, /\b(saved|recorded)\b[^.;→]{0,40}\b(answer|decision)/i, ASKS_ONLY_THE_REST)).not.toEqual(
      [],
    );
  });

  it('for a deviation to be fixed', () => {
    const steps = lines(sectionOf(build, 'Setup'), /\bdeviations?\b/i, /saved answer|work item/i, ASKS_ONLY_THE_REST);
    expect(steps).not.toEqual([]);
  });
});

describe('a Setup step that goes on with a chosen next step covers a task that still waits', () => {
  it.each([
    ['picked minor findings in Review', review, [/names the picked minor findings/]],
    ['a go-back to Plan in Review', review, [/names the go-back to Plan/]],
    ['a go-back for an undecided finding', review, [/undecided finding/, /go-back/]],
    ['a go-back in Done', done, [/"Going back"/]],
  ])('for %s', (_name, skill, needles) => {
    const [step] = lines(sectionOf(skill, 'Setup'), ...needles);
    expect(step).toMatch(/\bwait(s|ing)?\b/i);
    expect(step).toMatch(/\bresume\b/);
  });
});
