import { describe, expect, it } from 'vitest';
import { lines, readContent, readSkill } from './helpers.js';

describe('Build works on every slice of the scope', () => {
  const body = readSkill('build');

  it('names every slice id of the scope in the implementer prompt', () => {
    const line = lines(body, /Implement slice S<n> only/)[0];
    expect(line).toContain('naming every slice id of `slice`');
    expect(line).toContain('Implement slices S2 and S3 only.');
  });

  it('sends the scope to Test while any slice in it is still todo', () => {
    expect(lines(body, /with no `lockedTests` \(or, large/)[0]).toContain('a slice in `slice` is still `[todo]`');
  });

  it('builds only the slices of the scope', () => {
    expect(lines(body, /the current slice is `slice`/)[0]).toContain('build only those');
  });
});

describe('the implementer takes the slices the main thread names', () => {
  it('limits its work items to those slices', () => {
    const line = lines(readContent('agents/implementer.md'), /The task file lists the work items/)[0];
    expect(line).toContain('only those of the slices the main thread names, under their slice lines');
    expect(line).not.toContain("current slice's");
  });
});

describe('Test keeps its reopened scope inside the slices of the scope', () => {
  const body = readSkill('test');

  it('tests a slice Plan added after the go-back in its own turn', () => {
    const line = lines(body, /Reopened task \(`reopened` is not `null`/)[0];
    expect(line).toContain('in the slices of `slice`');
    expect(line).not.toContain('in whichever slices hold them');
    expect(line).toMatch(/a slice Plan added after the go-back is not in `slice` yet[^.]*tested then/);
  });

  it('defers the reopened scope to the state line of each slice, keeping every AC of a never-tested one', () => {
    const line = lines(body, /Reopened task \(`reopened` is not `null`/)[0];
    expect(line).toContain('the scope is what each state line above names');
    expect(line).toContain('a never-tested slice keeps all its ACs');
  });

  it('scopes a reopened task without slices by its reason and the ACs Plan added or changed', () => {
    const line = lines(body, /Reopened task \(`reopened` is not `null`/)[0];
    expect(line).toMatch(
      /`tier: large`: the scope is what each state line above names.*Any other tier \(a standard task or a small fix\) has no slice states: the scope is the ACs the reason names plus the ACs the task file's added or changed ACs name/,
    );
    expect(lines(body, /Write tests only for slice S<n>/)[0]).toContain(
      'Reopened, other tiers: name the ACs of the reason plus the ACs Plan added or changed.',
    );
  });

  it('tests the ACs of every slice in the scope', () => {
    expect(lines(body, /from the state tool alone/)[0]).toContain('test only the ACs of those slices');
  });

  it('names only the slices that need tests in the tester prompt', () => {
    const line = lines(body, /Write tests only for slice S<n>/)[0];
    expect(line).toContain('naming each slice of `slice` (`S2,S3`');
    expect(line).not.toContain('never a demoted slice');
    expect(line).toContain('Write tests only for slices S2 and S3: AC…');
  });

  it('tests every criterion of a never-tested slice and runs the tester for it', () => {
    const line = lines(body, /^ +- Never-tested `\[todo\]` slice/)[0];
    expect(line).toContain('test every one of its ACs, not only those a reopen reason names');
    expect(line).toContain('the tester runs');
    expect(line).toContain('Step 4 marks it `[tested]`');
    expect(lines(body, /Write tests only for slice S<n>/)[0]).toContain('for a never-tested slice name all of its ACs');
  });

  it('tests the reason and the changed or added criteria of any other slice and runs the tester for it', () => {
    const line = lines(body, /^ +- Any other slice/)[0];
    expect(line).toContain('`reopen plan`');
    expect(line).toContain('a `[tested]` or `[passed]` one');
    expect(line).toContain('the ACs the reopen reason names plus the ACs Plan added or changed in it');
    expect(line).toContain("the tester confirms the slice's existing locked tests still hold");
    expect(line).toContain('the tester runs');
    expect(line).toContain('Step 4 marks it `[tested]`');
  });

  it('tests the reason criteria of a whole-branch go-back, names no slice and marks none', () => {
    const line = lines(body, /^ +- `whole branch` \(every slice passed/)[0];
    expect(line).toContain('the go-back named no `--slice`');
    expect(line).toContain('wherever they sit');
    expect(line).toContain('the tester runs and its prompt names no slice');
    expect(line).toContain('Step 4 marks no slice');
    expect(lines(body, /Write tests only for slice S<n>/)[0]).toContain('`whole branch`: name no slice');
    expect(lines(body, /^4\. Write the test file/)[0]).toContain('`whole branch`: mark no slice');
    expect(lines(body, /Lock only in this stage/)[0]).toContain(
      'for `whole branch` the ACs its reason names and the ACs Plan added or changed',
    );
  });

  it("follows each slice's own line in a scope of several states", () => {
    expect(lines(body, /^ +- `tier: large` → the current slice is `slice`/)[0]).toContain(
      "a scope holding several states follows each slice's own line",
    );
  });

  it('runs the tester for every state and has no demoted-slice special case', () => {
    expect(body).not.toMatch(/demoted/i);
    expect(body).not.toContain('Every slice demoted');
  });

  it('keeps the ACs Plan added or changed in the other slices of a reopened scope', () => {
    expect(lines(body, /Write tests only for slice S<n>/)[0]).toContain(
      "for every other slice name the ACs of the reason plus the ACs Plan added or changed in it, and ask it to confirm the slice's existing locked tests still hold",
    );
  });

  it('marks each slice of the scope tested and locks for the slices of the scope', () => {
    expect(lines(body, /mark S<n> tested` for each slice in `slice`/)).toHaveLength(1);
    expect(lines(body, /Lock only in this stage/)[0]).toContain('the slices in `slice`');
  });
});

describe('Review treats the scope as every slice it names', () => {
  const body = readSkill('review');

  it.each([/reopen plan '<the findings/, /an undecided finding the user wants resolved/i])(
    "passes --slice whenever the slices redone differ from this review's scope, listing exactly those (%s)",
    (pattern) => {
      const line = lines(body, pattern)[0];
      expect(line).toContain(
        "`--slice S<n>,S<m>` whenever the slices the go-back redoes differ from this review's scope (other slices, or only some of a several-slice scope), listing exactly the slices the go-back redoes (without the flag the state tool records this review's whole scope; the flag replaces that default, so it lists a slice of this review only when the go-back redoes it too)",
      );
      expect(line).not.toContain('other than this review');
    },
  );

  it('offers a reviewed snapshot only for the scope now in slice', () => {
    expect(lines(body, /`reviewed` \(`round`/)[0]).toContain(
      'only for a snapshot of the scope now in `slice`: a slice resumed after another scope was reviewed gets none, so it runs a blind pass',
    );
  });

  it('marks every slice of the scope passed after the commit offer', () => {
    expect(lines(body, /offer a local commit/)[0]).toContain('before marking the slices `[passed]`');
  });

  it('runs Review again for the whole scope after a hook rewrite', () => {
    expect(lines(body, /names files a hook rewrote/)[0]).toContain(
      'Review runs again for this scope (the verdict is stale) before its slices are marked `[passed]`',
    );
  });

  it('makes the fresh session offer after marking the slices of the scope', () => {
    expect(lines(body, /continue here or in a fresh session/)[0]).toContain('after marking the slices `[passed]`');
  });
});

describe('Done lists exactly the slices a go-back redoes', () => {
  it('names the slices the go-back redoes because the flag replaces the default', () => {
    expect(lines(readSkill('done'), /reopen <plan\|test> "<reason>"/)[0]).toContain(
      'listing exactly the slices the go-back redoes (without the flag the whole branch is redone; the flag replaces that default, and a passed slice named there is redone too)',
    );
  });
});

describe('Build and Review read the scope again after a pull sends slices back to Test', () => {
  it('has Build take the slice from a fresh brief before the implementer runs', () => {
    const line = lines(readSkill('build'), /After a pull \(step 5 or 6\)/)[0];
    expect(line).toContain(
      'then run `brief implementer` again (the go-back can change the scope), take `slice` from that brief for the implementer prompt, and continue with Steps',
    );
  });

  it('has Review redo its scope and fix-round count from a fresh brief before the first reviewer', () => {
    const line = lines(
      readSkill('review'),
      /`pulledLocks` in `brief` \(a pulled commit changed those locked tests\) → before the first reviewer/,
    )[0];
    expect(line).toContain(
      'take `slice` from that brief, redo steps 5 and 6 for it (the go-back can change the scope and its fix-round count), and continue with step 9',
    );
  });
});

it('takes the reason of an unfinished go-back to Plan from the last scope-change line', () => {
  const [step] = lines(readSkill('review'), 'names the go-back to Plan the user chose');
  expect(step).toMatch(
    /last `- Scope change:` line \(`[^`]* log` prints it\), with the text of that line as the reason/,
  );
});
