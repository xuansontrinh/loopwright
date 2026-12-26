import { describe, expect, it } from 'vitest';
import { readContent } from './helpers.js';
import { itemsOf } from './skill-text.js';

const items = itemsOf(readContent('prompts/pi-sessions.md'));
/** The one step that holds `phrase`. */
const step = (phrase: string): string => {
  const found = items.filter((item) => item.includes(phrase));
  expect(found, phrase).toHaveLength(1);
  return found[0]!;
};

describe('the question about unprotected helpers', () => {
  it('sets its wait beside an open question, and not a second time when a session ended in between', () => {
    const wait = step('await-user --aside "unprotected helpers"');
    expect(wait).toMatch(/^1\. Before the question/);
    expect(wait).toMatch(/not again when `awaitingUser` in `[^`]* status` is already that/);
  });

  it('ends the wait when the user goes on', () => {
    expect(step('The user goes on →')).toContain('lw.mjs" resume`');
  });

  it('keeps the wait open when the user stops, and says when it ends', () => {
    const stop = step('The user stops →');
    expect(stop).toMatch(/end the turn without `resume`: the wait stays open/);
    expect(stop).toMatch(/`resume` once the check prints `helpers-protected` or the user decides to go on/);
    expect(stop).toMatch(/only while `awaitingUser` is still that wait/);
  });

  it('names the fix that fits what is not confirmed', () => {
    const question = step('go on with unprotected helpers');
    expect(question).toMatch(/not set → the one above that fits/);
    expect(question).toMatch(/`helpers-unconfirmed` → update the extension that starts helpers/);
  });
});

it('the stop without a tool for helpers keeps a wait open until a session has one', () => {
  const stop = step('The session has no tool for that');
  expect(stop).toContain('await-user --aside "a helper could not start"');
  expect(stop).toMatch(/not again when `awaitingUser` is already that/);
  expect(stop).toMatch(/stays open until a session has such a tool: run `resume` there/);
});

describe('the warning about missing protections', () => {
  const warning = () => step("loopwright's protections are off in this session");

  it.each([
    ['the start folder', /top folder[^\n]*→ start it there/],
    ['trust', /not trusted in pi → `\/trust`/],
    ['a missing protection', /`--no-hook` → `npx loopwright init` without `--no-hook`[^\n]*`--global`/],
  ])('gives the fix for %s', (_cause, fix) => {
    expect(warning()).toMatch(fix);
  });

  it('names missing trust only for skills of a global install next to a repo install', () => {
    expect(warning()).toMatch(
      /trust`\. Name this one only when these skills come from a global install[^\n]*own install/,
    );
  });
});
