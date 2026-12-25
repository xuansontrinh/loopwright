import { context } from './context-fixtures.js';

export const TOLD_TO_WAIT = 'do not proceed until they answer';

/** The first part of the starting context, which says what the session does next. */
export const opening = (repo: string) => context(repo, 'main').split('\n\n')[0]!;
