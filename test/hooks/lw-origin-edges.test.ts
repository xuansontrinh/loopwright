import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { headingsOf, refused, write, writerTask } from './lw-write-helpers.js';
import {
  bodyWithLog,
  decisionLine,
  label,
  refusedByEntry,
  sectionLines,
  unreviewedTask,
} from './origin-label-fixtures.js';

const add = ['add', 'decision', '--tag', 'asked'];

describe('origin label', () => {
  it.each(['review', 'done'])('an entry added in %s before any review round says so', (stage) => {
    const repo = unreviewedTask();
    lw(repo, ['stage', stage]);
    expect(decisionLine(repo)).toContain(` ${label('Main thread', 'before the first review')} the choice`);
  });

  it('refuses Planner as a named source', () => {
    refusedByEntry(unreviewedTask(), [...add, '--from', 'Planner'], "not 'Planner'", 'x\n');
  });

  it('refuses a round without a source', () => {
    const { repo } = writerTask(bodyWithLog('- S1 R1: pass — 0 blocking'));
    refusedByEntry(repo, [...add, '--round', 'S1 R1'], '--round needs --from', 'x\n');
  });

  it('refuses an empty round name', () => {
    refusedByEntry(unreviewedTask(), [...add, '--from', 'Reviewer', '--round', ''], 'holds no round', 'x\n');
  });

  it('writes a round named the older way slice first', () => {
    const { repo } = writerTask(bodyWithLog('- R1 S2: fail — 1 blocking', '- S2 R2: pass — 0 blocking'));
    expect(decisionLine(repo, '--from', 'Reviewer', '--round', 'R1 S2')).toContain(label('Reviewer', 'after S2 R1'));
  });

  it('appending no text to Notes for Done adds the heading and no label', () => {
    const repo = unreviewedTask();
    const text = write(repo, ['section', 'Notes for Done', '--append'], '');
    expect(headingsOf(text).at(-1)).toContain('Notes for Done');
    expect(sectionLines(repo, 'Notes for Done')).toEqual(['']);
  });
});

describe('an open question given with its origin label', () => {
  const FIRST = label('Planner', 'first plan');

  it('is resolved', () => {
    const repo = unreviewedTask();
    write(repo, ['add', 'question'], 'Which store?\n');
    const before = sectionLines(repo, 'Open questions');
    expect(before.at(-1)).toBe(`- ${FIRST} Which store? — pending`);
    write(repo, [...add, '--resolves', `${FIRST} Which store?`], 'the small one\n');
    expect(sectionLines(repo, 'Open questions')).toEqual(before.slice(0, -1));
  });

  it('is refused when the label is not its own', () => {
    refused(
      unreviewedTask(),
      [...add, '--resolves', `${FIRST} Which cache?`],
      /no open question '\[from Planner, first plan\] Which cache\?'/,
      'x\n',
    );
  });
});

describe('review log', () => {
  it('a finding moves to a round named slice first by its older name', () => {
    const { repo } = writerTask(
      bodyWithLog('- S2 R1: fail — 0 blocking', '- S2 R2: fail — 1 blocking', '  - U1 src/a.ts:1: fix — one'),
    );
    write(repo, ['edit', 'U1', '--round', 'R1 S2']);
    expect(sectionLines(repo, 'Review log')[1]).toBe('  - U1 src/a.ts:1: fix — one');
  });

  it.each(['s2', 'S1, S2', 'whole branch'])('refuses the scope %j, which no later count would find', (scope) => {
    refusedByEntry(unreviewedTask(), ['add', 'round', '--scope', scope], `not '${scope}'`, 'pass\n');
  });

  it('a go-back completes a scope-change line that has sub-lines', () => {
    const repo = unreviewedTask();
    lw(repo, ['stage', 'build']);
    write(repo, ['add', 'scope-change'], 'docs included\nthe guide too\n');
    lw(repo, ['reopen', 'plan', 'docs were missing']);
    expect(sectionLines(repo, 'Review log')).toEqual([
      '- Scope change: docs included — back to Plan: docs were missing',
      '  - the guide too',
    ]);
  });
});

describe('park', () => {
  it('refuses a title that starts with a typed label before it writes the stub', () => {
    const repo = unreviewedTask();
    const tasks = () => readdirSync(join(repo, '.loopwright/tasks'));
    const before = tasks();
    refused(repo, ['park', 'R5 cache the thing'], /park: the text starts with the typed label 'R5'/);
    expect(tasks()).toEqual(before);
  });

  it('keeps such a title when no task is active', () => {
    const repo = unreviewedTask();
    lw(repo, ['done']);
    expect(runLw(repo, ['park', 'R5 cache the thing']).code).toBe(0);
  });
});
