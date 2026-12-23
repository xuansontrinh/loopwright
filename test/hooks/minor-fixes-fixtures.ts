import { write } from './lw-write-helpers.js';
import { largeSession, trailSession } from './progress-trail-fixtures.js';
import { passSlice } from './reopen-slice-fixtures.js';
import { progressOf } from './task-file-fixtures.js';

type Session = ReturnType<typeof trailSession>;

export const ONE_PICKED = '1 to fix\nsrc/widget.ts:3 — an empty name is shown twice; open it with no name\n';

export const NONE_PICKED = 'none to fix\n';

/** One review as the Review stage records it: its round line in the Review log, then the verdict. */
export function reviewRound(s: Session, result: 'pass' | 'fail', round: number, scope?: 'whole') {
  s.lw('stage', 'review');
  write(s.repo, ['add', 'round', ...(scope ? ['--scope', scope] : [])], `${result} — reviewed\n`);
  return s.lw('verdict', result, '--round', String(round));
}

export function answerMinor(s: Session, answer: string) {
  s.lw('await-user', 'minor findings');
  s.lw('resume');
  return progressOf(write(s.repo, ['add', 'minor-answer'], answer));
}

/** A large task with every slice passed, before the whole-branch review. */
export function passedSlices() {
  const s = largeSession();
  passSlice(s, 1);
  passSlice(s, 2);
  return s;
}

/** A task brought to its final review: the task review without slices, the whole-branch review on a large task. */
export function finalReview(large: boolean, result: 'pass' | 'fail') {
  const s = large ? passedSlices() : trailSession();
  if (!large) s.lw('stage', 'build');
  const scope = large ? ('whole' as const) : undefined;
  reviewRound(s, result, 1, scope);
  return { ...s, scope };
}
