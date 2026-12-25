import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';

const asideWait = (reason: string) => new RegExp(`await-user (--aside "${reason}"|"${reason}" --aside)`);

const EVERY_STAGE = /\b(any|every|each|whatever|whichever) (other )?stage\b|\btest\b.*\bdone\b|awaitingUser/i;

const INTERRUPTIONS: [string, () => string, string][] = [
  ['parking work', () => readSkill('park'), 'parking follow-up work'],
  ['exploring code', () => readSkill('explore'), 'exploring the codebase'],
  ['an override', () => readContent('prompts/user-overrides.md'), 'override'],
  ['a remote operation', () => readContent('prompts/remote-operations.md'), 'remote operation'],
];

const GOAL_INTAKES = ['plan', 'flow', 'fix'].map((name): [string, () => string, string] => [
  `goal intake in the ${name} skill`,
  () => readSkill(name),
  'handing a new goal to a new worktree',
]);

describe.each([...INTERRUPTIONS, ...GOAL_INTAKES])('the instructions for %s', (_name, text, reason) => {
  it('set an open question aside instead of replacing it', () => {
    expect(text()).toMatch(asideWait(reason));
  });
});

describe.each([...INTERRUPTIONS.slice(0, 2), ...GOAL_INTAKES])(
  'the instructions for %s at any stage',
  (_name, text, reason) => {
    it('cover a question open in every stage from Test to Done', () => {
      expect(lines(text(), asideWait(reason), EVERY_STAGE, /\bopen\b|awaitingUser/)).not.toEqual([]);
    });
  },
);

describe.each(INTERRUPTIONS)('the instructions for %s', (_name, text) => {
  it('ask the question that was open again afterwards', () => {
    expect(
      lines(text(), /question/i, /\b(open|aside|interrupted|came back|comes back)\b/i, /\bask(ed|s)?\b[^.]*\bagain\b/i),
    ).not.toEqual([]);
  });
});

describe('the instructions for an approved edit of a locked test', () => {
  it('settle an open question before the yes to the edit is asked for', () => {
    const texts = `${readSkill('build')}\n${readContent('prompts/user-overrides.md')}`;
    const sentences = lines(texts, /locked test|approve-edit/).flatMap((l) => l.split(/\.\s/));
    const settledFirst = sentences.filter(
      (s) =>
        /\bquestion\b.*\b(open|unanswered|no answer)\b|\b(open|unanswered)\b.*\bquestion\b/i.test(s) &&
        /\b(first|before|until|once|after)\b/i.test(s),
    );
    expect(settledFirst).not.toEqual([]);
  });
});
