import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRepo, runLw } from './helpers.js';

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}-${pad(d.getMinutes())}`;
const STAMP = String.raw`\d{4}-\d{2}-\d{2}-\d{2}-\d{2}`;
const tasksOf = (repo: string) => {
  const d = join(repo, '.loopwright/tasks');
  return existsSync(d) ? readdirSync(d).sort() : [];
};
const writeParkedStub = (repo: string) => {
  const name = '2026-11-01-09-15-Parked-idea.md';
  mkdirSync(join(repo, '.loopwright/tasks'), { recursive: true });
  writeFileSync(
    join(repo, '.loopwright/tasks', name),
    '# Parked idea\n\nkind: feature\nstatus: proposed\nstage: plan\nplan: draft\n\n## Goal\nDo it.\n\n## Evidence\n',
  );
  return name;
};
const startUntitled = (repo: string, title: string) => runLw(repo, ['start'], `${title}\n`);

describe('start without a path', () => {
  it('names the task file after the local date and time, then the title, and prints its path', () => {
    const repo = makeRepo();
    const before = stamp(new Date());
    const r = startUntitled(repo, 'Widget builder');
    const after = stamp(new Date());
    expect(r.code, r.stderr).toBe(0);
    const names = tasksOf(repo);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(new RegExp(`^${STAMP}-Widget-builder\\.md$`));
    const made = names[0]!.slice(0, 16);
    expect(made >= before && made <= after).toBe(true);
    expect(JSON.parse(r.stdout).task).toBe(`tasks/${names[0]}`);
    expect(readFileSync(join(repo, '.loopwright/tasks', names[0]!), 'utf8')).toMatch(/^# Widget builder\n/);
    expect(JSON.parse(runLw(repo, ['status']).stdout).task).toBe(JSON.parse(r.stdout).task);
  });

  it('adds -2 when the name is taken and leaves the existing file unchanged', () => {
    const repo = makeRepo();
    const dir = join(repo, '.loopwright/tasks');
    mkdirSync(dir, { recursive: true });
    const taken = [new Date(), new Date(Date.now() + 60_000)].map((d) => `${stamp(d)}-Widget-builder.md`);
    for (const name of taken) writeFileSync(join(dir, name), 'existing\n');
    const r = startUntitled(repo, 'Widget builder');
    expect(r.code, r.stderr).toBe(0);
    const created = tasksOf(repo).filter((n) => !taken.includes(n));
    expect(created).toHaveLength(1);
    expect(created[0]).toMatch(new RegExp(`^${STAMP}-Widget-builder-2\\.md$`));
    for (const name of taken) expect(readFileSync(join(dir, name), 'utf8')).toBe('existing\n');
  });

  it('turns spaces and filesystem-unsafe characters in the title into dashes', () => {
    const repo = makeRepo();
    expect(startUntitled(repo, 'a b\\c/d:e*f?g"h<i>j|k').code).toBe(0);
    expect(tasksOf(repo)[0]).toMatch(new RegExp(`^${STAMP}-a-b-c-d-e-f-g-h-i-j-k\\.md$`));
  });

  it('with an empty title exits 1 asking for a title and writes no task file or state', () => {
    const repo = makeRepo();
    const r = startUntitled(repo, '');
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/title/i);
    expect(tasksOf(repo)).toEqual([]);
    expect(readdirSync(join(repo, '.loopwright/state'))).toEqual([]);
  });
});

describe('start with a path', () => {
  it('creates exactly the named file', () => {
    const repo = makeRepo();
    const r = runLw(repo, ['start', 'tasks/2026-01-02-Named.md'], 'Named\n');
    expect(r.code, r.stderr).toBe(0);
    expect(tasksOf(repo)).toEqual(['2026-01-02-Named.md']);
  });

  it('fills a parked stub in place under its own name', () => {
    const repo = makeRepo();
    const name = writeParkedStub(repo);
    const r = runLw(repo, ['start', `tasks/${name}`]);
    expect(r.code, r.stderr).toBe(0);
    expect(tasksOf(repo)).toEqual([name]);
    expect(readFileSync(join(repo, '.loopwright/tasks', name), 'utf8')).toMatch(/status: active/);
  });
});

describe('stubs', () => {
  it('park names the stub after the local date and time, then the title', () => {
    const repo = makeRepo();
    expect(runLw(repo, ['start', 'tasks/2026-01-02-Current.md'], 'Current\n').code).toBe(0);
    const r = runLw(repo, ['park', 'Cache the thing']);
    expect(r.code, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout).stub).toMatch(new RegExp(`^tasks/${STAMP}-Cache-the-thing\\.md$`));
  });

  it('worktree names a new stub after the local date and time, then the title', () => {
    const repo = makeRepo();
    const r = runLw(repo, ['worktree', 'cache the parser'], 'Goal text.\n');
    expect(r.code, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout).stub).toMatch(new RegExp(`${STAMP}-cache-the-parser\\.md$`));
  });

  it('worktree --stub keeps the moved stub under its own name', () => {
    const repo = makeRepo();
    const name = writeParkedStub(repo);
    const r = runLw(repo, ['worktree', 'parked idea', '--stub', `tasks/${name}`], 'ignored\n');
    expect(r.code, r.stderr).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(tasksOf(out.worktree)).toEqual([name]);
  });
});
