import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';

const review = readSkill('review');
const build = readSkill('build');

const LEAVES_SLICE_OUT =
  /(?:leave (?:out )?`--slice`|(?:no|without(?: a| the)?|omit(?: the)?|drop(?: the)?|(?:not|never) pass) `--slice`|`--slice` (?:is )?left out)/i;

const sentencesLeavingSliceOut = (text: string, condition: RegExp) =>
  text.split(/\.(?:\s|$)/).filter((s) => LEAVES_SLICE_OUT.test(s) && condition.test(s));

describe('Review fixing a picked minor finding inside a locked test', () => {
  const step = lines(review, /^\s*- Picked, inside a locked test/)[0]!;

  it('goes back to Test without --slice', () => {
    expect(step).toContain('reopen test');
    expect(step).toMatch(LEAVES_SLICE_OUT);
    expect(step).not.toContain('--slice S<n>');
  });

  it('says the round is work on the whole branch', () => {
    expect(step).toMatch(
      /whole[- ]branch (?:work|round|fix)|(?:work|round|fix) (?:on|of|for) the whole branch|round (?:is|stays|counts as|belongs to)[^.;]{0,20}whole[- ]branch/i,
    );
  });

  it('puts the work items of the other picked findings under the whole branch', () => {
    expect(step).toContain('`--slice whole`');
    expect(step).not.toContain('under one of those slices');
  });
});

describe('a go-back while the scope is the whole branch', () => {
  it.each([
    ['Build at a deviation', lines(build, 'or wants to go back: offer that')[0]!.split('Going back:')[1]!],
    ['Build after a pull changed locked tests', lines(build, 'After a pull (step 5 or 6)')[0]!],
    ['Review for an undecided finding', lines(review, /an undecided finding the user wants resolved/i)[0]!],
    ['Review for a wrong approach', lines(review, 'reopen plan "blocking findings show the approach is wrong"')[0]!],
    ['Review after a pull changed locked tests', lines(review, '`pulledLocks` in `brief`')[0]!],
  ])('from %s leaves --slice out and otherwise still names the slices', (_step, text) => {
    expect(sentencesLeavingSliceOut(text, /`whole branch`/)).not.toEqual([]);
    expect(text).toContain('--slice S<n>,S<m>');
    expect(text).toContain('exactly the slices the go-back redoes');
  });

  it('leaves --slice out in the general rule for going back', () => {
    const rule = lines(readSkill('flow'), 'Going back is the user')[0]!;
    expect(sentencesLeavingSliceOut(rule, /whole[- ]branch/i)).not.toEqual([]);
    expect(rule).toContain('--slice S<n>,S<m>');
  });

  it('is tested by Test the same way whether or not it started at Done', () => {
    const condition = lines(readSkill('test'), /^ +- `whole branch` /)[0]!.split('→')[0]!;
    expect(condition).not.toMatch(/go-back from Done named/);
    expect(condition).toMatch(
      /go-back(?: that)? (?:named no|passed no|with no|without) `--slice`|go-back[^→]*whole[- ]branch/i,
    );
  });
});

describe('docs on where a round of picked minor findings shows', () => {
  const minorFixesLine = /["“`*]minor fixes["”`*:]+ line/i;
  const stillOnWholeBranch = /(?:stays|continues) on the ["“]whole branch["”] line/i;

  it('the workflow doc gives it its own line at every task size, a return to Test included, with the slices passed', () => {
    const doc = readRepoFile('docs/workflow.md');
    const said = lines(
      doc,
      /pick/i,
      /minor findings?/i,
      minorFixesLine,
      /(?:every|all|each|any)(?: three)?(?: task)? (?:sizes?|tiers?)|whatever the (?:task )?(?:size|tier)/i,
      /(?:back|return(?:s|ing)?|go-back) to Test/i,
      /slices[^.]{0,30}passed/i,
    );
    expect(said).not.toEqual([]);
    expect(lines(doc, /pick/i, stillOnWholeBranch)).toEqual([]);
  });

  it('the dogfood checklist has a line to check it', () => {
    const checklist = readRepoFile('docs/dogfood-checklist.md');
    expect(lines(checklist, /^- \[ \]/, /pick/i, minorFixesLine)).not.toEqual([]);
    expect(lines(checklist, /pick/i, stillOnWholeBranch)).toEqual([]);
  });

  it.each([
    ['the root glossary', readRepoFile('GLOSSARY.md')],
    ['the shipped glossary', readContent('prompts/glossary.md')],
  ])('%s defines minor fixes', (_copy, glossary) => {
    expect(lines(glossary, /^- \*\*minor fixes\*\*[^:]*: \S/)).toHaveLength(1);
  });
});
