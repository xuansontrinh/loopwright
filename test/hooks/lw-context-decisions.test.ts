import { describe, expect, it } from 'vitest';
import { context, contextTask, expectParts, listing } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';

const TEXT = {
  D1: 'first-cache-choice',
  D2: 'unlabeled-choice',
  D3: 'second-cache-choice',
  D4: 'first-slice-choice',
  D5: 'second-slice-choice',
  D6: 'third-slice-choice',
};

/** An unlabeled decision, then one labeled for the third slice that replaces it. */
const NARROWED = [
  '- D7 🙋 [asked] general-choice',
  '- D8 🙋 [asked] one-slice-override',
  '  - slice: S3',
  '  - replaces: D7',
];
const WITH_NARROWED = { ...TEXT, D7: 'general-choice', D8: 'one-slice-override' };

type Id = keyof typeof WITH_NARROWED;

/** `printed` decisions show their text beside their id; every other one is only listed. */
function expectDecisions(out: string, printed: Id[], texts: Partial<typeof WITH_NARROWED> = TEXT): void {
  for (const [id, text] of Object.entries(texts)) {
    const own = listing(out, id);
    expect(own, `${id} is named`).not.toEqual([]);
    if (printed.includes(id as Id)) expect(own.join('\n')).toContain(text);
    else expect(out).not.toContain(text);
  }
}

describe('decisions in the starting context', () => {
  it.each([
    ['main', 'test'],
    ['main', 'build'],
    ['tester', 'test'],
    ['implementer', 'build'],
    ['reviewer', 'review'],
  ] as const)(
    'gives %s in %s the unlabeled and current-slice ones and lists the replaced and other-slice ids',
    (role, stage) => {
      expectDecisions(context(contextTask(stage).repo, role), ['D2', 'D3', 'D5']);
    },
  );

  it.each([
    ['main', 'review'],
    ['implementer', 'build'],
    ['reviewer', 'review'],
  ] as const)("gives %s at the whole-branch scope every slice's decisions that are not replaced", (role, stage) => {
    expectDecisions(context(contextTask(stage, { whole: true }).repo, role), ['D2', 'D3', 'D4', 'D5', 'D6']);
  });

  it('keeps the decisions of both slices a go-back redoes', () => {
    const { repo } = contextTask('build');
    lw(repo, ['reopen', 'test', 'two slices need new tests', '--slice', 'S2,S3']);
    expectDecisions(context(repo, 'tester'), ['D2', 'D3', 'D5', 'D6']);
  });

  it.each([
    ['main', 'build'],
    ['tester', 'test'],
    ['implementer', 'build'],
    ['reviewer', 'review'],
  ] as const)('still gives %s in %s a decision that another slice alone replaces', (role, stage) => {
    const { repo } = contextTask(stage, { extraDecisions: NARROWED });
    expectDecisions(context(repo, role), ['D2', 'D3', 'D5', 'D7'], WITH_NARROWED);
  });

  it.each([
    ['main', 'build'],
    ['tester', 'test'],
    ['implementer', 'build'],
    ['reviewer', 'review'],
  ] as const)('gives %s in %s only the newer decision inside the slice that replaces one', (role, stage) => {
    const { repo } = contextTask(stage, { extraDecisions: NARROWED });
    lw(repo, ['mark', 'S2', 'passed']);
    expectDecisions(context(repo, role), ['D2', 'D3', 'D6', 'D8'], WITH_NARROWED);
  });

  it('prints both at the whole-branch scope when one slice alone replaces a decision', () => {
    const { repo } = contextTask('review', { whole: true, extraDecisions: NARROWED });
    expectDecisions(context(repo, 'reviewer'), ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'], WITH_NARROWED);
  });

  it('prints both for a go-back over the replacing slice and one it leaves alone', () => {
    const { repo } = contextTask('build', { extraDecisions: NARROWED });
    lw(repo, ['reopen', 'test', 'two slices need new tests', '--slice', 'S2,S3']);
    expectDecisions(context(repo, 'tester'), ['D2', 'D3', 'D5', 'D6', 'D7', 'D8'], WITH_NARROWED);
  });

  it('reads decisions from the Decisions section only', () => {
    expectParts(context(contextTask('build').repo, 'main'), ['unlabeled-choice'], ['copied-line', 'D99']);
  });
});
