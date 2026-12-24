import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LARGE_BODY, built, passed, pieceText, runIn } from './finished-work-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { HEADING_ICONS, TASK, headingsOf, sectionOf, taskText } from './lw-write-helpers.js';
import { mainFile, olderTask } from './started-task-fixtures.js';
import { progressOf } from './task-file-fixtures.js';
import { folderOf } from './task-folder-fixtures.js';

const SCOPE_CHANGE = '- Scope change: the approach is wrong';

/** What an older version wrote: scope changes with the same text, and round labels that restart after one. */
const REPEATED_LOG = [
  '- R1 S1: fail — one',
  '  - U1 src/one.ts:1: fix — finding-one',
  SCOPE_CHANGE,
  '- R1 S1: fail — two',
  '  - U1 src/one.ts:2: fix — finding-two',
  '- R2 S1: pass — three',
  '- R1 S2: fail — four',
  '  - U1 src/two.ts:4: fix — finding-four',
  SCOPE_CHANGE,
  '- R1 S2: fail — five',
  '  - U1 src/two.ts:5: fix — finding-five',
];

const REPEATED = LARGE_BODY.replace('- S1 ⬜ [todo]', '- S1 ✅ [passed]').replace(
  'Review log\n',
  `Review log\n\n${REPEATED_LOG.join('\n')}\n`,
);

const logOf = (repo: string) => lw(repo, ['log']).trimEnd().split('\n');

describe('review log entries with the same text or label', () => {
  const NEW_ROUND = '- S2 R2: pass — reviewed';

  function switched(): string {
    const repo = olderTask(REPEATED);
    const run = runIn(repo);
    built(run, 'S2');
    passed(run, 'S2');
    pieceText(repo, 'S2.md');
    return repo;
  }

  it('stay apart and in order when they move out, and through later writes', () => {
    const repo = switched();
    expect(logOf(repo)).toEqual([...REPEATED_LOG, NEW_ROUND]);
    lw(repo, ['set', 'tier', 'large']);
    expect(logOf(repo)).toEqual([...REPEATED_LOG, NEW_ROUND]);
  });

  it('keep their own findings when the command that moves them back stops halfway', () => {
    const repo = switched();
    const main = readFileSync(mainFile(repo));
    lw(repo, ['reopen', 'test', 'one more case', '--slice', 'S2']);
    const reopened = readFileSync(mainFile(repo));
    built(runIn(repo), 'S2');
    passed(runIn(repo), 'S2');
    const log = [...REPEATED_LOG, NEW_ROUND, '- Back to Test after S2 R2: one more case', '- S2 R3: pass — reviewed'];
    writeFileSync(mainFile(repo), reopened);
    expect(logOf(repo)).toEqual(log);
    writeFileSync(mainFile(repo), main);
    expect(logOf(repo)).toEqual(log);
  });
});

describe('the switch of a task started by an older version', () => {
  it('waits for a passing review: marking a slice as passed without one is not enough', () => {
    const repo = olderTask(LARGE_BODY);
    lw(repo, ['mark', 'S1', 'passed']);
    expect(existsSync(join(repo, '.loopwright', folderOf(TASK)))).toBe(false);
  });

  it('happens when a slice is marked as passed after a review that an older version recorded', () => {
    const repo = olderTask(LARGE_BODY);
    const run = runIn(repo);
    built(run, 'S1');
    run(['stage', 'review']);
    run(['add', 'round', '--scope', 'S1'], 'pass — reviewed\n');
    const main = readFileSync(mainFile(repo));
    run(['verdict', 'pass', '--round', '1']);
    // An older version records the verdict without the switch.
    writeFileSync(mainFile(repo), main);
    rmSync(join(repo, '.loopwright', folderOf(TASK)), { recursive: true });

    run(['mark', 'S1', 'passed']);
    expect(pieceText(repo, 'full-copy.md')).toBe(main.toString());
    expect(pieceText(repo, 'S1.md')).toContain('first-item');
    expect(taskText(repo)).not.toContain('first-item');
  });

  it('puts the open questions before the decisions and keeps a second section of that name', () => {
    const questions = `## ${HEADING_ICONS['Open questions']} Open questions\n`;
    const repo = olderTask(
      LARGE_BODY.replace(questions, `${questions}\n- first — pending\n\n${questions}\n- second\n`),
    );
    const run = runIn(repo);
    built(run, 'S1');
    passed(run, 'S1');
    const text = taskText(repo);
    const names = headingsOf(text).map((heading) => heading.replace(/^\S+ /, ''));
    expect(names).toEqual([
      'Goal',
      'Open questions',
      'Decisions',
      'Acceptance criteria',
      'Slices',
      'Review log',
      'Open questions',
    ]);
    expect(sectionOf(text, 'Open questions')).toBe('- first — pending');
    expect(text).toContain('\n- second\n');
  });
});

it('a task of an older version, still in one file, gets the warning with the length of that file', () => {
  const repo = olderTask(
    `${LARGE_BODY}\n## ${HEADING_ICONS['Follow-ups']} Follow-ups\n\n${'- later work\n'.repeat(260)}`,
  );
  lw(repo, ['set', 'tier', 'large']);
  expect(existsSync(join(repo, '.loopwright', folderOf(TASK)))).toBe(false);
  const length = taskText(repo).trimEnd().split('\n').length;
  expect(progressOf(taskText(repo))).toContainEqual(
    expect.stringMatching(new RegExp(`^\\*\\*Too long:.* has ${length} lines.* Follow-ups\\.$`)),
  );
});
