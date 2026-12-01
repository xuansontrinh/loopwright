import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockReason, git, isolatedEnv, loadFixture, makeRepo, runLw } from './helpers.js';

const STOP_GATE = resolve(__dirname, '../../content/hooks/stop-gate.mjs');
const STOP_PAYLOAD = resolve(__dirname, '../fixtures/hooks/claude-stop.json');
const TASK = 'tasks/2026-11-08-x.md';

function reviewedRepo(): string {
  const repo = makeRepo();
  runLw(repo, ['start', TASK]);
  runLw(repo, ['stage', 'test']);
  mkdirSync(join(repo, 'test'));
  writeFileSync(join(repo, 'test/t.test.ts'), 'x');
  runLw(repo, ['lock', 'test/t.test.ts']);
  runLw(repo, ['stage', 'review']);
  writeFileSync(join(repo, 'a.txt'), 'two\n');
  writeFileSync(join(repo, 'new.txt'), 'new\n');
  runLw(repo, ['verdict', 'pass', '--round', '1']);
  return repo;
}

const fingerprint = (repo: string) => JSON.parse(runLw(repo, ['fingerprint']).stdout).fingerprint as string;

function stopAllowed(repo: string): boolean {
  const r = spawnSync('node', [STOP_GATE, '--tool', 'claude'], {
    cwd: repo,
    input: JSON.stringify(loadFixture(STOP_PAYLOAD, repo)),
    encoding: 'utf8',
    env: isolatedEnv(),
  });
  return blockReason({ code: r.status, stdout: r.stdout, stderr: r.stderr }) === null;
}

describe('fingerprint after a passing verdict', () => {
  it('adding files to the index leaves it unchanged and the stop gate allows the stop', () => {
    const repo = reviewedRepo();
    const before = fingerprint(repo);
    git(repo, ['add', 'new.txt']);
    expect(fingerprint(repo)).toBe(before);
    git(repo, ['add', 'a.txt']);
    expect(fingerprint(repo)).toBe(before);
    expect(stopAllowed(repo)).toBe(true);
  });

  it('committing leaves it unchanged and the stop gate allows the stop', () => {
    const repo = reviewedRepo();
    const before = fingerprint(repo);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-q', '-m', 'work']);
    expect(fingerprint(repo)).toBe(before);
    expect(stopAllowed(repo)).toBe(true);
  });

  it('editing a file after the commit changes it and the stop gate blocks', () => {
    const repo = reviewedRepo();
    const before = fingerprint(repo);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-q', '-m', 'work']);
    writeFileSync(join(repo, 'new.txt'), 'edited\n');
    expect(fingerprint(repo)).not.toBe(before);
    expect(stopAllowed(repo)).toBe(false);
  });

  it('editing a staged file changes it', () => {
    const repo = reviewedRepo();
    const before = fingerprint(repo);
    git(repo, ['add', '-A']);
    writeFileSync(join(repo, 'new.txt'), 'edited\n');
    expect(fingerprint(repo)).not.toBe(before);
  });
});
