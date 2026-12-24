import { describe, expect, it } from 'vitest';
import { lines, readRepoFile, readSkill } from './helpers.js';
import { itemsOf, sectionOf } from './skill-text.js';

const outcome = sectionOf(readSkill('review'), 'Outcome');
const bullets = itemsOf(outcome).filter((i) => i.startsWith('- '));

describe('review skill after a failed review', () => {
  it('settles doubted findings, then a wrong approach, then starts the fix round', () => {
    const order = [
      [/\bdoubt/i, /fix or dismiss/i],
      [/\breplan\b/, /" reopen plan/],
      [/\/loopwright-build/, /fix-round cap/],
    ].map((needles) => bullets.findIndex((b) => needles.every((n) => n.test(b))));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(3);
  });

  it('asks the undecided findings when every blocking one was dismissed', () => {
    const everyBlockingDismissed =
      /\b(every|all|each)( of)?( the)? \**blocking\** (findings?|ones?)\b[^.;]{0,60}\bdismissed\b|\bno \**blocking\** (finding|one)[^.;]{0,30}\b(left|remains?)\b/i;
    expect(lines(outcome, everyBlockingDismissed, /\bundecided\b/i)).not.toEqual([]);
  });

  it('allows the advice `none` in the log line of a failed round', () => {
    const [format] = lines(outcome, 'advice: <');
    expect(format).toMatch(/advice: <[^>]*\bnone\b[^>]*>/);
    expect(format).toMatch(/advice: <[^>]*\bpatch\b[^>]*\breplan\b|advice: <[^>]*\breplan\b[^>]*\bpatch\b/);
  });
});

describe('review diagram after a failed review', () => {
  const diagram = sectionOf(readRepoFile('docs/workflow.md'), 'Review, step by step')
    .split('```mermaid')[1]!
    .split('```')[0]!;

  it('goes from doubted findings to a wrong approach to the fix round, and to the undecided ones when all were dismissed', () => {
    const order = [/doubt/i, /approach is wrong/i, /Fix rounds used/i].map((r) => diagram.search(r));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));

    const undecided = /(\w+)\{"Undecided/.exec(diagram)![1];
    expect(lines(diagram, new RegExp(`-- "[^"]*dismissed[^"]*" --> ${undecided}\\b`, 'i'))).not.toEqual([]);
  });
});
