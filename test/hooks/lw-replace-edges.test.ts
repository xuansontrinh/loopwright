import { describe, expect, it } from 'vitest';
import { context } from './context-fixtures.js';
import { lw } from './lw-save-helpers.js';
import { refused, sectionOf, taskText, write, writerTask } from './lw-write-helpers.js';
import { sectionLines } from './origin-label-fixtures.js';
import { expectReplaced, returnToPlan } from './replaced-entry-fixtures.js';
import { TASK, layoutTask, startedTask } from './task-file-fixtures.js';
import { slicedTask } from './work-items-fixtures.js';

const ADD = ['add', 'decision', '--tag', 'asked'];

describe('a decision whose labels change after it replaced another one', () => {
  function withReplaced(): { repo: string; before: string } {
    const { repo } = writerTask();
    const before = sectionLines(repo, 'Decisions')[0]!;
    write(repo, ['edit', 'D4', '--replaces', 'D1']);
    expectReplaced(sectionLines(repo, 'Decisions')[0]!, 'D1', 'first', 'D4', ['[asked]']);
    return { repo, before };
  }

  it('gives the other one back when it now replaces it in one slice only', () => {
    const { repo, before } = withReplaced();
    write(repo, ['edit', 'D4', '--slice', 'S2']);
    expect(sectionLines(repo, 'Decisions')[0]).toBe(before);
  });

  it('gives the other one back when it now replaces a different one', () => {
    const { repo, before } = withReplaced();
    write(repo, ADD, 'fifth\n');
    write(repo, ['edit', 'D4', '--replaces', 'D5']);
    const lines = sectionLines(repo, 'Decisions');
    expect(lines[0]).toBe(before);
    expectReplaced(lines.at(-1)!, 'D5', 'fifth', 'D4');
  });

  it('keeps the other one crossed out once when the same label is set again', () => {
    const { repo } = withReplaced();
    const lines = sectionLines(repo, 'Decisions');
    write(repo, ['edit', 'D4', '--replaces', 'D1']);
    expect(sectionLines(repo, 'Decisions')).toEqual(lines);
  });

  it('leaves a decision that a third one crossed out', () => {
    const { repo } = writerTask();
    write(repo, ['edit', 'D4', '--slice', 'S2', '--replaces', 'D1']);
    write(repo, [...ADD, '--replaces', 'D1'], 'fifth\n');
    const [first] = sectionLines(repo, 'Decisions');
    write(repo, ['edit', 'D4', '--slice', 'S1']);
    expect(sectionLines(repo, 'Decisions')[0]).toBe(first);
  });
});

describe('a decision limited to the slice it is already replaced for', () => {
  /** The first decision is replaced for the second slice only, by each of `ids`, then limited to that slice. */
  function limited(...ids: string[]): { repo: string; first: () => string; plain: string } {
    const { repo } = writerTask();
    write(repo, ADD, 'fifth\n');
    for (const id of ids) write(repo, ['edit', id, '--slice', 'S2', '--replaces', 'D1']);
    const first = () => sectionLines(repo, 'Decisions')[0]!;
    const plain = first();
    expect(plain).not.toContain('~~');
    write(repo, ['edit', 'D1', '--slice', 'S2']);
    return { repo, first, plain };
  }

  it('is crossed out', () => {
    expectReplaced(limited('D4').first(), 'D1', 'first', 'D4', ['[asked]']);
  });

  it('is given back when the newer one moves to another slice', () => {
    const { repo, first, plain } = limited('D4');
    write(repo, ['edit', 'D4', '--slice', 'S1']);
    expect(first()).toBe(plain);
  });

  it('stays crossed out while another decision still replaces it there', () => {
    const { repo, first } = limited('D4', 'D5');
    expectReplaced(first(), 'D1', 'first', 'D5');
    write(repo, ['edit', 'D5', '--slice', 'S1']);
    expectReplaced(first(), 'D1', 'first', 'D4');
  });

  it('stays as it is when limited to a slice it is not replaced for', () => {
    const { repo } = writerTask();
    const [plain] = sectionLines(repo, 'Decisions');
    write(repo, ['edit', 'D4', '--slice', 'S2', '--replaces', 'D1']);
    write(repo, ['edit', 'D1', '--slice', 'S1']);
    expect(sectionLines(repo, 'Decisions')[0]).toBe(plain);
  });
});

describe('an entry added in a return to Plan', () => {
  const twoReturns = (between: (repo: string) => void) => {
    const { repo } = writerTask();
    returnToPlan(repo);
    write(repo, ADD, 'new choice\n');
    between(repo);
    return repo;
  };

  it('is still edited in place after a second return with no Build between', () => {
    const repo = twoReturns((r) => {
      lw(r, ['stage', 'test']);
      lw(r, ['reopen', 'plan', 'the tester found a hole']);
    });
    expect(write(repo, ['edit', 'D5'], 'reworded\n')).toMatch(/^- D5 .* reworded$/m);
    refused(repo, ['edit', 'D1'], /add decision --replaces D1/, 'reworded\n');
  });

  it('is still edited in place after a forced restart', () => {
    const repo = twoReturns((r) => lw(r, ['start', TASK, '--force']));
    expect(write(repo, ['edit', 'D5'], 'reworded\n')).toMatch(/^- D5 .* reworded$/m);
  });
});

describe('an entry added after a Build but outside Plan', () => {
  /** A task that has been through Build and is now in `stage`. */
  function afterBuild(stage: string): string {
    const { repo } = writerTask();
    returnToPlan(repo);
    lw(repo, ['stage', stage]);
    return repo;
  }

  it.each(['test', 'review', 'done'])('in %s is edited in place in the return to Plan that follows', (stage) => {
    const repo = afterBuild(stage);
    write(repo, ADD, 'new choice\n');
    lw(repo, ['reopen', 'plan', 'the plan changed']);
    expect(write(repo, ['edit', 'D5'], 'reworded\n')).toMatch(/^- D5 .* reworded$/m);
    refused(repo, ['edit', 'D1'], /add decision --replaces D1/, 'reworded\n');
    returnToPlan(repo);
    refused(repo, ['edit', 'D5'], /add decision --replaces D5/, 'reworded again\n');
  });

  it('in Build is replaced, not edited, because it may have been built from', () => {
    const repo = afterBuild('build');
    write(repo, ADD, 'new choice\n');
    lw(repo, ['reopen', 'plan', 'the plan changed']);
    refused(repo, ['edit', 'D5'], /add decision --replaces D5/, 'reworded\n');
  });
});

it('a work item that is not done can be marked todo in a return to Plan', () => {
  const { repo } = slicedTask([['- S1 ⬜ [todo] first — AC1', '- W1 ⬜ open item']]);
  returnToPlan(repo);
  write(repo, ['mark', 'W1', 'todo']);
});

it('a missing entry is reported as missing, not as one to replace', () => {
  const { repo } = writerTask();
  returnToPlan(repo);
  refused(repo, ['edit', 'D9'], /edit: D9 not found/, 'reworded\n');
});

it.each(['assumption', 'slice', 'question'])('add %s does not take --replaces', (type) => {
  const { repo } = writerTask();
  const tag = type === 'assumption' ? ['--tag', 'confirmed'] : [];
  refused(repo, ['add', type, ...tag, '--replaces', 'A1'], new RegExp(`add ${type} does not take --replaces`), 'x\n');
});

it('an entry whose text only mentions a red cross is not taken for a replaced one', () => {
  const { repo } = startedTask(layoutTask({ body: '## 🧪 Acceptance criteria\n\n- AC1 ❌ marks a failed run\n' }));
  expect(write(repo, ['edit', 'AC1'], '❌ marks a stopped run\n')).toContain('- AC1 ❌ marks a stopped run\n');
  expect(sectionOf(context(repo, 'main'), 'Acceptance criteria')).toContain('❌ marks a stopped run');
});

it('a task file with Windows line endings leaves replaced items out of the count', () => {
  const items = ['## 🛠️ Work items', '', '- W1 ❌ ~~old~~ (replaced by W2)', '- W2 ✅ new', ''].join('\n');
  const { repo } = startedTask(layoutTask({ body: items }).replace(/\n/g, '\r\n'));
  lw(repo, ['stage', 'build']);
  expect(taskText(repo)).toContain('1 of 1 work items done');
  expect(taskText(repo)).toContain('- W1 ❌ ~~old~~ (replaced by W2)\r\n');
});

it('an older file with plain settings lines gets the red cross, and no icon when the decision is given back', () => {
  const body = '## Decisions\n\n- D1 [asked] first\n- D2 [asked] second\n';
  const { repo } = startedTask(layoutTask({ plainSettings: true, body }));
  expect(write(repo, ['edit', 'D2', '--replaces', 'D1'])).toContain('- D1 ❌ [asked] ~~first~~ (replaced by D2)\n');
  write(repo, ADD, 'third\n');
  expect(write(repo, ['edit', 'D2', '--replaces', 'D3'])).toContain('- D1 [asked] first\n');
});
