import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY } from './task-file-fixtures.js';
import { sectionOf, write, writerTask } from './lw-write-helpers.js';

describe('review round numbers across scope changes', () => {
  it.each([
    ['a named scope', ['--scope', 'S2'], '- S2 R1', '- S2 R2', '- S2 R3'],
    ['the task scope', [] as string[], '- R1', '- R2', '- R3'],
  ])('rounds for %s keep counting up after each scope-change line', (_name, scopeArgs, r1, r2, r3) => {
    const { repo } = writerTask(DEFAULT_BODY);
    let text = '';
    const reviewed = (n: number) => {
      write(repo, ['add', 'round', ...scopeArgs], `fail — review ${n}\n`);
      text = write(repo, ['add', 'finding'], `src/a.ts:${n}: fix — bug ${n}\n`);
    };
    reviewed(1);
    write(repo, ['add', 'scope-change'], 'siblings included\n');
    reviewed(2);
    write(repo, ['add', 'scope-change'], 'docs included\n');
    reviewed(3);
    expect(sectionOf(text, 'Review log')!.split('\n')).toEqual([
      `${r1}: fail — review 1`,
      '  - U1 src/a.ts:1: fix — bug 1',
      '- Scope change: siblings included',
      `${r2}: fail — review 2`,
      '  - U1 src/a.ts:2: fix — bug 2',
      '- Scope change: docs included',
      `${r3}: fail — review 3`,
      '  - U1 src/a.ts:3: fix — bug 3',
    ]);
  });

  it('a scope reviewed for the first time after a scope-change line starts at one', () => {
    const { repo } = writerTask(DEFAULT_BODY);
    write(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking\n');
    write(repo, ['add', 'scope-change'], 'siblings included\n');
    const log = sectionOf(write(repo, ['add', 'round', '--scope', 'whole'], 'pass — 0 blocking\n'), 'Review log')!;
    expect(log.split('\n').at(-1)).toBe('- whole R1: pass — 0 blocking');
  });
});
