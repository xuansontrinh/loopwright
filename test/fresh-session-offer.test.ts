import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from './helpers.js';

const OFFER = /fresh (session|context)/i;
const EVERY_STAGE = /\b(every|each|any) stage\b/i;
const flow = readSkill('flow');
const offer = flow.split(/\n(?=## )/).find((s) => s.includes('lw.mjs" save note')) ?? '';
const section = (text: string, heading: RegExp) =>
  text.split(/\n(?=## )/).find((s) => heading.test(s.split('\n')[0]!))!;
const workflow = readRepoFile('docs/workflow.md');

describe('fresh session offer on a large task', () => {
  it('stops after every stage and asks whether to continue here or in a fresh session', () => {
    expect(offer).toMatch(/\blarge\b/i);
    expect(offer).toMatch(EVERY_STAGE);
    expect(offer).toMatch(/continue here/i);
    expect(offer).toMatch(OFFER);
    expect(offer).toContain('lw.mjs" await-user');
  });

  it('saves the handoff note before it waits for the answer', () => {
    expect(offer.indexOf('lw.mjs" save note')).toBeGreaterThan(-1);
    expect(offer.indexOf('lw.mjs" save note')).toBeLessThan(offer.indexOf('lw.mjs" await-user'));
  });

  it('moves the task to the next stage so a new session starts there', () => {
    expect(offer).toContain('lw.mjs" stage ');
  });

  it.each(['test', 'build', 'review'])('is made when the %s stage ends', (name) => {
    expect(readSkill(name)).toMatch(/fresh session/i);
  });

  it('is also made after the last slice and the whole-branch review', () => {
    expect(readSkill('review')).not.toMatch(/not asked after the last slice/i);
  });
});

describe('fresh session on a small or standard task', () => {
  it('is one line saying it is safe to switch now, without a stop', () => {
    expect(lines(flow, /safe to switch/i, /\bsmall\b/i, /\bstandard\b/i, /\b(no|not|never|without)\b/i)).not.toEqual(
      [],
    );
  });
});

describe('fresh session offer in the gate lists and docs', () => {
  it('is listed among the flow gates', () => {
    expect(lines(section(flow, /^## Gates/), OFFER, /\blarge\b/i, EVERY_STAGE)).not.toEqual([]);
  });

  it('is listed where the workflow docs say loopwright stops', () => {
    expect(lines(section(workflow, /stops and waits for you/), OFFER, /\blarge\b/i, EVERY_STAGE)).not.toEqual([]);
  });

  it('is explained in the workflow docs for every task size', () => {
    const fresh = section(workflow, /^## .*fresh (session|context)/i);
    expect(fresh).toMatch(EVERY_STAGE);
    expect(fresh).toMatch(/safe to switch/i);
  });

  it('is checked in the dogfood checklist', () => {
    expect(lines(readRepoFile('docs/dogfood-checklist.md'), OFFER, /\blarge\b/i, EVERY_STAGE)).not.toEqual([]);
  });

  it('has a row in the benchmark answer sheet', () => {
    const rows = lines(readRepoFile('docs/benchmarking.md'), /^\|/, OFFER, /\bstage\b/i);
    expect(rows.filter((row) => !row.startsWith('| Plan confirmation'))).not.toEqual([]);
  });
});
