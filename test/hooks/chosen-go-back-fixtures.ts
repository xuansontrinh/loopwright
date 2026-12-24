import { write } from './lw-write-helpers.js';
import type { trailSession } from './progress-trail-fixtures.js';

type Session = Pick<ReturnType<typeof trailSession>, 'repo' | 'lw'>;

/** The user's answer to a question in Review or Done, recorded with `add <type>`; the session ends before the go-back. */
export function recordAnswer(s: Session, question: string, type: string, answer: string) {
  s.lw('await-user', question);
  s.lw('resume');
  write(s.repo, ['add', type], `${answer}\n`);
}
