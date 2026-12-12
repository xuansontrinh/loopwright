import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeBareRepo, runLw } from './helpers.js';
import { refused, sectionOf, taskText, writerTask } from './lw-write-helpers.js';
import { runLwWithOpenStdin } from './open-stdin.js';
import { slicedTask } from './work-items-fixtures.js';

describe('writer commands refuse input they would ignore', () => {
  it('edit refuses an extra word and names it', () => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'AC1', 'stray'], /stray/, 'x\n');
  });

  it('mark refuses an extra word and names it', () => {
    const { repo } = writerTask();
    refused(repo, ['mark', 'S1', 'tested', 'extra'], /extra/);
  });

  it('section refuses an extra word and names it', () => {
    const { repo } = writerTask();
    refused(repo, ['section', 'Goal', 'extra', '--set'], /extra/, 'g\n');
  });

  it('edit refuses --test on a decision', () => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'D1', '--test', 't.ts'], /edit D1 does not take --test/);
  });

  it('edit refuses --interface on a decision', () => {
    const { repo } = writerTask();
    refused(repo, ['edit', 'D1', '--interface', 'src/a.ts'], /edit D1 does not take --interface/);
  });

  it('edit refuses --test on a work item under a slice', () => {
    const { repo } = slicedTask([
      ['- S1 ⬜ [todo] first — AC1', '- W1 ⬜ one', '- W2 ⬜ two'],
      ['- S2 ⬜ [todo] second — AC1'],
    ]);
    refused(repo, ['edit', 'W1', '--test', 't.ts'], /edit W1 does not take --test/);
  });

  it('section --set with no text refuses and leaves the section as it was', () => {
    const { repo } = writerTask();
    const before = sectionOf(taskText(repo), 'Goal');
    refused(repo, ['section', 'Goal', '--set'], /--set needs text/, '');
    expect(sectionOf(taskText(repo), 'Goal')).toBe(before);
  });

  it('start refuses a title of two lines and writes no task file or .loopwright', () => {
    const repo = makeBareRepo();
    const r = runLw(repo, ['start'], 'line one\nline two\n');
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/start takes one line of title/);
    expect(existsSync(join(repo, '.loopwright'))).toBe(false);
  });

  it('start on an existing task file finishes without reading an open stdin and leaves the file alone', async () => {
    const { repo } = writerTask();
    const before = taskText(repo);
    const r = await runLwWithOpenStdin(repo, ['start', 'tasks/t.md', '--force']);
    expect(r.finished, 'start waited for stdin to close').toBe(true);
    expect(r.code, r.stderr).toBe(0);
    expect(taskText(repo)).toBe(before);
  });
});
