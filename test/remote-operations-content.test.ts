import { describe, expect, it } from 'vitest';
import { lines, readContent } from './helpers.js';

const text = () => readContent('prompts/remote-operations.md');

describe('instructions for a push the user asks for', () => {
  it('name every commit to be published, the remote and the branch', () => {
    expect(lines(text(), /every commit/i, /remote/i, /branch/i)).not.toEqual([]);
  });

  it('say which of the commits have not passed a review', () => {
    expect(text()).toMatch(/(not|n't)\b[^.\n]{0,30}\bpassed\b[^.\n]{0,20}review|unreviewed/i);
  });

  it('wait for a separate yes, with or without an active task', () => {
    expect(text()).toMatch(/separate yes/i);
    expect(text().indexOf('await-user')).toBeGreaterThan(-1);
    expect(text().indexOf('resume')).toBeGreaterThan(text().indexOf('await-user'));
    expect(text()).toMatch(/no active task|without (an )?active task/i);
  });

  // https://git-scm.com/docs/git-push: a commit id pushed to a branch needs the full `refs/heads/` name when the
  // branch is new, and push.followTags and push.recurseSubmodules would otherwise send tags and submodules along.
  it('push exactly the approved commit to the named branch, without tags or submodules', () => {
    const commands: string[] = text().match(/git push\b[^`\n]*/g) ?? [];
    const exact = commands.filter(
      (c) =>
        /<[^>]*(commit|sha|id)[^>]*>:refs\/heads\//i.test(c) &&
        c.includes('--no-follow-tags') &&
        /--recurse-submodules=no\b|--no-recurse-submodules/.test(c) &&
        !/\s(-u|--set-upstream|--tags|--follow-tags|-f|--force)/.test(c),
    );
    expect(exact).not.toEqual([]);
  });

  it('set no upstream', () => {
    expect(lines(text(), /upstream/i, /\b(never|no|not|without)\b/i)).not.toEqual([]);
  });

  it('ask again when the branch changed after the yes', () => {
    expect(lines(text(), /ask\w* (\w+ )?again/i, /chang|moved|new commit/i)).not.toEqual([]);
  });
});

describe('instructions for a PR the user asks for', () => {
  it('show the title, description, source branch and target branch', () => {
    expect(lines(text(), /title/i, /description/i, /source/i, /target/i)).not.toEqual([]);
  });

  it('look for an existing PR before creating one', () => {
    const look = text().search(/gh pr (list|view)/);
    expect(look).toBeGreaterThan(-1);
    expect(text().indexOf('gh pr create')).toBeGreaterThan(look);
    expect(lines(text(), /existing|already/i, /\bPR\b|pull request/i)).not.toEqual([]);
  });

  it('ask one question that also covers a needed push', () => {
    expect(lines(text(), /\bone (yes|question)\b/i, /\bpush\b/i, /\bPR\b|pull request/i)).not.toEqual([]);
  });
});

describe('instructions for any other remote operation', () => {
  it('name it exactly and do it only after a yes', () => {
    expect(lines(text(), /\bother\b/i, /exact/i, /\byes\b/i)).not.toEqual([]);
  });

  it('never start one the user did not ask for', () => {
    expect(text()).toMatch(
      /never[^.\n]{0,60}(unasked|did not ask|not asked|on your own)|only (when|what|if|after) the user (asks|asked)/i,
    );
  });

  it('give a dangerous one a single warning with what could go wrong and a safer way', () => {
    const warning = lines(
      text(),
      /\b(one|a single) (clear )?warning\b|\bwarn\w*[^.\n]{0,20}\bonce\b/i,
      /go(es)? wrong/i,
      /safer/i,
    );
    expect(warning).not.toEqual([]);
  });

  it.each([
    ['a force push', /force[- ]push/i],
    ['a push to a blocked branch', /blocked branch/i],
    ['skipping a hook', /--no-verify|skip\w*[^.\n]{0,20}hook/i],
    ['an admin merge', /admin/i],
  ])('count %s as dangerous', (_name, operation) => {
    expect(text()).toMatch(operation);
  });

  it('check with the state tool whether the branch is blocked', () => {
    expect(text()).toContain('lw.mjs" commit --check');
  });

  it('do a dangerous one after a yes, without refusing or asking again', () => {
    expect(lines(text(), /\b(without|never|not|no)\b/i, /refus/i, /again/i)).not.toEqual([]);
  });

  it('show a failure and let the user choose what to do', () => {
    expect(lines(text(), /fail/i, /show/i, /\bask|choose|chooses|choice/i)).not.toEqual([]);
  });
});
