import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lines } from '../helpers.js';
import { review } from './codex-script.js';
import { expectParts } from './context-fixtures.js';
import { makeRepo, runLw } from './helpers.js';
import { lw } from './lw-save-helpers.js';
import { TASK, sectionOf, taskText } from './lw-write-helpers.js';
import { mainFile } from './started-task-fixtures.js';
import { DETAILS, PLANNED, decide, folderOf, listed, newTask, show } from './task-folder-fixtures.js';

/** Leaves the files as a `command` that stopped before the main file was written. */
function stopBeforeMain(repo: string, command: () => void): void {
  const main = readFileSync(mainFile(repo));
  command();
  writeFileSync(mainFile(repo), main);
}

describe('a new decision whose command stopped before the main file was written', () => {
  function stoppedAdd(): string {
    const repo = newTask();
    decide(repo, 'first choice\nreason: first reason\n');
    stopBeforeMain(repo, () => decide(repo, 'lost choice\nreason: lost reason\n', '--replaces', 'D1'));
    return repo;
  }

  it('is not a decision, and the one it was to replace still holds', () => {
    const repo = stoppedAdd();
    expect(runLw(repo, ['show', 'D2']).stderr).toContain("no item 'D2'");
    expect(show(repo, 'D1')).not.toContain('~~');
  });

  it('leaves none of its sub-lines on the next decision', () => {
    const repo = stoppedAdd();
    expect(decide(repo, 'second choice\n')).toBe('D2');
    expect(show(repo, 'D2').trimEnd().split('\n')).toEqual([expect.stringMatching(/ second choice$/)]);
    expectParts(taskText(repo, DETAILS), ['first reason'], ['lost reason']);
  });
});

it('the details of a decision whose line is gone from the main file stay, and are found again with the line', () => {
  const repo = newTask();
  decide(repo, 'the choice\nreason: the reason\n');
  const [line] = listed(taskText(repo), 'D1');
  writeFileSync(mainFile(repo), taskText(repo).replace(`${line}\n`, ''));
  lw(repo, ['set', 'tier', 'small']);
  expect(taskText(repo, DETAILS)).toContain(`${line}\n  - reason: the reason`);
  writeFileSync(mainFile(repo), taskText(repo).replace('- Reasons', `${line}\n- Reasons`));
  expect(show(repo, 'D1')).toBe(`${line}\n  - reason: the reason\n`);
});

describe('the line of a decision above its details in decisions.md', () => {
  function reworded(rel: string): string {
    const repo = newTask();
    decide(repo, 'the choice\nreason: the reason\n');
    writeFileSync(join(repo, '.loopwright', rel), taskText(repo, rel).replace('the choice', 'by hand'));
    lw(repo, ['set', 'tier', 'small']);
    expect(listed(taskText(repo, DETAILS), 'D1')).toEqual(listed(taskText(repo), 'D1'));
    return listed(taskText(repo), 'D1')[0]!;
  }

  it('follows a hand edit in the main file at the next write', () => {
    expect(reworded(TASK)).toMatch(/ by hand$/);
  });

  it('is replaced by the one in the main file when it was edited by hand', () => {
    expect(reworded(DETAILS)).toMatch(/ the choice$/);
  });

  it('has a note at the top that says to change it in the main file', () => {
    const repo = newTask();
    decide(repo, 'the choice\nreason: the reason\n');
    const [top] = taskText(repo, DETAILS).split('- D1');
    expect(top).toContain('copied from the main file at every write: change it there, not here');
  });

  it('is the same as in the main file after a stopped command brought a replaced decision back', () => {
    const repo = newTask();
    decide(repo, 'old\nreason: old reason\n');
    const [line] = listed(taskText(repo), 'D1');
    decide(repo, 'other\n');
    decide(repo, 'newer\n', '--replaces', 'D1');
    stopBeforeMain(repo, () => lw(repo, ['edit', 'D3', '--replaces', 'D2'], ''));
    expect(show(repo, 'D1')).toBe(`${line}\n  - reason: old reason\n`);
    for (const tier of ['small', 'large']) lw(repo, ['set', 'tier', tier]);
    for (const rel of [TASK, DETAILS]) expect(listed(taskText(repo, rel), 'D1')).toEqual([line]);
  });
});

it('decisions.md lists the decisions by number, whichever got its details first', () => {
  const repo = newTask();
  decide(repo, 'first\n');
  decide(repo, 'second\nreason: b\n');
  lw(repo, ['edit', 'D1', '--sub-lines'], 'reason: a\n');
  expect(lines(taskText(repo, DETAILS), /^ *- /)).toEqual([
    `- D1 🙋 [asked] ${PLANNED} first`,
    '  - reason: a',
    `- D2 🙋 [asked] ${PLANNED} second`,
    '  - reason: b',
  ]);
});

it('section --set replaces the decisions together with their details', () => {
  const repo = newTask();
  decide(repo, 'old\nreason: old reason\n');
  decide(repo, 'newer\n', '--replaces', 'D1');
  lw(repo, ['section', 'Decisions', '--set'], '- D3 🙋 [asked] only\n  - reason: only reason\n');
  expect(lines(sectionOf(taskText(repo), 'Decisions')!, /^- D/)).toEqual(['- D3 🙋 [asked] only']);
  expect(lines(taskText(repo, DETAILS), /^ *- /)).toEqual(['- D3 🙋 [asked] only', '  - reason: only reason']);
});

it('both files keep Windows line endings', () => {
  const repo = newTask();
  writeFileSync(mainFile(repo), taskText(repo).replace(/\n/g, '\r\n'));
  decide(repo, 'the choice\nreason: the reason\n');
  lw(repo, ['set', 'tier', 'small']);
  for (const rel of [TASK, DETAILS]) expect(taskText(repo, rel)).not.toMatch(/(?<!\r)\n|\r\r/);
  expect(show(repo, 'D1')).toMatch(/ the choice\n {2}- reason: the reason\n$/);
});

it('the link survives a task name with parentheses and other signs', () => {
  const repo = makeRepo();
  const task: string = JSON.parse(lw(repo, ['start'], 'Add (a) 100% widget #1)\n')).task;
  decide(repo, 'the choice\nreason: the reason\n');
  const target = /\[decisions\.md\]\(([^()\s#]+)\)$/m.exec(taskText(repo, task))?.[1];
  expect(`tasks/${decodeURIComponent(target!)}`).toBe(`${folderOf(task)}/decisions.md`);
});

it('a title that ends in .md gives a folder whose name does not', () => {
  const repo = makeRepo();
  const task: string = JSON.parse(lw(repo, ['start'], 'Shorten README.md\n')).task;
  decide(repo, 'the choice\nreason: the reason\n');
  expect(folderOf(task)).toMatch(/-Shorten-README$/);
  expect(existsSync(join(repo, '.loopwright', folderOf(task), 'decisions.md'))).toBe(true);
});

it('a task whose folder already has a name that ends in .md keeps it', () => {
  const repo = makeRepo();
  lw(repo, ['start', 'tasks/README.md.md'], 'Shorten README.md\n');
  decide(repo, 'the choice\nreason: the reason\n');
  expect(taskText(repo, 'tasks/README.md/decisions.md')).toContain('the reason');
  expect(show(repo, 'D1')).toContain('  - reason: the reason');
});

it('a task file without the .md ending gets a folder of its own', () => {
  const repo = makeRepo();
  lw(repo, ['start', 'tasks/plain'], 'Title\n');
  decide(repo, 'the choice\nreason: the reason\n');
  expect(existsSync(join(repo, '.loopwright/tasks/plain-files/decisions.md'))).toBe(true);
  expect(show(repo, 'D1')).toContain('  - reason: the reason');
});

it.skipIf(process.platform === 'win32')(
  'codex-review names a file codex adds in a subfolder of the task folder',
  () => {
    const file = `.loopwright/${folderOf(TASK)}/sub/new.md`;
    const result = review(
      `fs.mkdirSync('${file.replace('/new.md', '')}', { recursive: true }); fs.writeFileSync('${file}', 'x');`,
    );
    expect(result).not.toHaveProperty('verdict');
    expect(result.error).toContain(file);
  },
);
