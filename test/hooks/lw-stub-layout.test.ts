import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw } from './helpers.js';
import { startedTask } from './task-file-fixtures.js';

const ACTIVE = 'tasks/2026-11-01-task-a.md';
const real = (p: string) => realpathSync.native(p);

const settingsFence = (text: string) => /^```yaml\n([\s\S]*?)\n```$/m.exec(text)?.[1]?.split('\n');

/** Proposed tasks of one worktree; `tasks` lists every worktree's. */
const proposedOf = (cwd: string) =>
  (JSON.parse(runLw(cwd, ['tasks']).stdout).proposed as { task: string; worktree: string }[])
    .filter((t) => real(t.worktree) === real(cwd))
    .map((t) => t.task);

/** A stub as an older loopwright wrote it. */
const oldStub = (title: string, goal: string) =>
  `# ${title}\n\nkind: feature\nstatus: proposed\nstage: plan\nplan: draft\n\n## Goal\n${goal}\n\n## Evidence\n`;

describe('park writes a stub in the new layout', () => {
  const parked = (args: string[]) => {
    const { repo } = startedTask('# Task A\n\nstatus: active\n\n## Goal\nx\n', ACTIVE);
    const r = runLw(repo, ['park', 'Cache the thing', ...args]);
    expect(r.code, r.stderr).toBe(0);
    const stub = JSON.parse(r.stdout).stub as string;
    return { repo, stub, text: readFileSync(join(repo, '.loopwright', stub), 'utf8') };
  };

  it('puts the settings in a yaml fence with one icon before each key', () => {
    const { text } = parked([]);
    expect(text.split('\n')[0]).toBe('# Cache the thing');
    expect(settingsFence(text)).toEqual([
      '🏷️ kind: feature',
      '🚦 status: proposed',
      '📍 stage: plan',
      '📋 plan: draft',
      `🔗 found while: ${ACTIVE}`,
    ]);
  });

  it('adds the blocks line and the fix kind to the fence', () => {
    const { text } = parked(['--kind', 'fix', '--blocks']);
    expect(settingsFence(text)).toEqual([
      '🏷️ kind: fix',
      '🚦 status: proposed',
      '📍 stage: plan',
      '📋 plan: draft',
      `🔗 found while: ${ACTIVE}`,
      `⛔ blocks: ${ACTIVE}`,
    ]);
  });

  it('uses icon headings for Goal and Evidence', () => {
    const { text } = parked([]);
    expect(text).toMatch(/^## 🎯 Goal\s*\n+## 📎 Evidence\s*\n*$/m);
    expect(text).not.toMatch(/^## (Goal|Evidence)/m);
  });

  it('is listed by tasks as proposed', () => {
    const { repo, stub } = parked([]);
    expect(proposedOf(repo)).toEqual([stub]);
  });
});

describe('worktree writes a stub in the new layout', () => {
  it('fences the settings with icons and keeps the goal under an icon heading', () => {
    const repo = makeRepo();
    const r = runLw(repo, ['worktree', 'Fix login crash', '--kind', 'fix'], 'Login crashes.');
    expect(r.code, r.stderr).toBe(0);
    const out = JSON.parse(r.stdout) as { worktree: string; stub: string };
    const text = readFileSync(join(out.worktree, '.loopwright', out.stub), 'utf8');
    expect(settingsFence(text)).toEqual(['🏷️ kind: fix', '🚦 status: proposed', '📍 stage: plan', '📋 plan: draft']);
    expect(text).toMatch(/^## 🎯 Goal\s*\nLogin crashes\.\s*\n+## 📎 Evidence/m);
    expect(proposedOf(real(out.worktree))).toEqual([out.stub]);
  });
});

describe.each([true, false])('worktree --stub and carry with a stub in the new layout: %s', (newLayout) => {
  function stubIn(repo: string): string {
    if (newLayout) return JSON.parse(runLw(repo, ['park', 'Later work']).stdout).stub as string;
    const rel = 'tasks/2026-11-13-later-work.md';
    mkdirSync(join(repo, '.loopwright/tasks'), { recursive: true });
    writeFileSync(join(repo, '.loopwright', rel), oldStub('Later work', 'Do it later.'));
    return rel;
  }

  const movedStatus = /status: moved/;

  it('worktree --stub copies the stub to the new worktree and marks the source moved', () => {
    const repo = makeRepo();
    const stub = stubIn(repo);
    const r = runLw(repo, ['worktree', 'later work', '--stub', stub], 'ignored');
    expect(r.code, r.stderr).toBe(0);
    const out = JSON.parse(r.stdout) as { worktree: string; stub: string };
    const copy = readFileSync(join(out.worktree, '.loopwright', out.stub), 'utf8');
    expect(copy).toMatch(/status: proposed/);
    expect(readFileSync(join(repo, '.loopwright', stub), 'utf8')).toMatch(movedStatus);
    expect(proposedOf(repo)).toEqual([]);
  });

  it('carry copies the stub to the main checkout and does not carry it twice', () => {
    const repo = makeRepo();
    const wt = join(real(mkdtempSync(join(tmpdir(), 'lw-wt-'))), 'wt');
    git(repo, ['worktree', 'add', '-q', '-b', 'feat', wt]);
    const stub = stubIn(wt);
    const first = runLw(wt, ['carry']);
    expect(first.code, first.stderr).toBe(0);
    expect(JSON.parse(first.stdout).carried).toHaveLength(1);
    expect(readFileSync(join(wt, '.loopwright', stub), 'utf8')).toMatch(movedStatus);
    expect(readdirSync(join(repo, '.loopwright/tasks'))).toHaveLength(1);
    expect(JSON.parse(runLw(wt, ['carry']).stdout).carried).toEqual([]);
    expect(proposedOf(repo)).toHaveLength(1);
  });
});
