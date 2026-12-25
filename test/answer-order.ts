import { expect } from 'vitest';

/** A step that ends the wait as the first thing after the answer, so a session that ends there loses the answer. */
const RESUMES_FIRST =
  /\bafter (the|their|each|all)\b[^.]{0,20}\banswers?\b[^.]{0,20}`[^`]*\bresume\b|answer's `resume`/i;

const oneCall = (command: string) =>
  new RegExp(`\\bresume(?: && |\` and \`)(?:node "[^"]*lw\\.mjs" )?${command.replace(/[|]/g, '\\$&')}`);

/** `save`: the command that saves the answer. `act`: the command that acts on it, in one call with `resume`. */
export function expectSavedBeforeResume(step: string | undefined, save: RegExp, act?: string): void {
  expect(step, 'the step that asks the user').toBeDefined();
  const savedAt = step!.search(save);
  expect(savedAt, `a command that saves the answer: ${save}`).toBeGreaterThan(-1);
  expect(step).not.toMatch(RESUMES_FIRST);
  expect(step!.slice(savedAt)).toMatch(act ? oneCall(act) : /\bresume\b/);
}

/** Wording that keeps a new session from asking again what the user already answered. */
export const ASKS_ONLY_THE_REST =
  /\bask\w*\b[^.;→]{0,60}\b(again|only|nothing)\b|\b(only|nothing|no)\b[^.;→]{0,40}\bask\w*\b/i;
