import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createTempGitRepo, readJson, runCli } from './helpers.js';

const STALE = '.agents/loopwright/retired/old-prompt.md';
const UNTRACKED = '.agents/loopwright/retired/mine.md';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** A repo with a current install whose manifest also lists a file this version does not ship. */
function installedWithStale(content: string, onDisk = content) {
  const repo = createTempGitRepo();
  expect(runCli(repo, ['init', '--no-hook']).exitCode).toBe(0);
  const manifestPath = join(repo, '.loopwright/manifest.json');
  const manifest = readJson(manifestPath);
  manifest.files.push({ path: STALE, sha256: sha(content) });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  mkdirSync(dirname(join(repo, STALE)), { recursive: true });
  writeFileSync(join(repo, STALE), onDisk);
  return { repo, manifestPath };
}

const listed = (manifestPath: string) => readJson(manifestPath).files.map((f: { path: string }) => f.path);

describe.each(['update', 'init'])('%s with a file this version no longer ships', (command) => {
  it('deletes an unedited file, drops it from the manifest and removes the empty folder', () => {
    const { repo, manifestPath } = installedWithStale('old text\n');
    const r = runCli(repo, [command, '--no-hook']);
    expect(r.exitCode, r.stderr).toBe(0);
    expect(existsSync(join(repo, STALE))).toBe(false);
    expect(existsSync(join(repo, '.agents/loopwright/retired'))).toBe(false);
    expect(listed(manifestPath)).not.toContain(STALE);
  });
});

describe('an edited file this version no longer ships', () => {
  it('--dry-run reports it and deletes nothing', () => {
    const { repo, manifestPath } = installedWithStale('old text\n', 'edited by me\n');
    const r = runCli(repo, ['update', '--no-hook', '--dry-run']);
    expect(r.exitCode, r.stderr).toBe(0);
    expect(r.stdout + r.stderr).toContain('old-prompt.md');
    expect(readFileSync(join(repo, STALE), 'utf8')).toBe('edited by me\n');
    expect(listed(manifestPath)).toContain(STALE);
  });

  it('--force deletes it', () => {
    const { repo, manifestPath } = installedWithStale('old text\n', 'edited by me\n');
    const r = runCli(repo, ['update', '--no-hook', '--force']);
    expect(r.exitCode, r.stderr).toBe(0);
    expect(existsSync(join(repo, STALE))).toBe(false);
    expect(listed(manifestPath)).not.toContain(STALE);
  });

  it('a non-interactive run keeps it and keeps it in the manifest', () => {
    const { repo, manifestPath } = installedWithStale('old text\n', 'edited by me\n');
    const r = runCli(repo, ['update', '--no-hook'], { input: '' });
    expect(r.exitCode, r.stderr).toBe(0);
    expect(readFileSync(join(repo, STALE), 'utf8')).toBe('edited by me\n');
    expect(listed(manifestPath)).toContain(STALE);
  });

  it('a declined prompt keeps it and keeps it in the manifest', () => {
    const { repo, manifestPath } = installedWithStale('old text\n', 'edited by me\n');
    const r = runCli(repo, ['update', '--no-hook'], { input: 'n\nn\nn\nn\n' });
    expect(r.exitCode, r.stderr).toBe(0);
    expect(readFileSync(join(repo, STALE), 'utf8')).toBe('edited by me\n');
    expect(listed(manifestPath)).toContain(STALE);
  });

  it('an accepted prompt deletes it', () => {
    const { repo, manifestPath } = installedWithStale('old text\n', 'edited by me\n');
    const r = runCli(repo, ['update', '--no-hook'], { input: 'y\ny\ny\ny\n' });
    expect(r.exitCode, r.stderr).toBe(0);
    expect(existsSync(join(repo, STALE))).toBe(false);
    expect(listed(manifestPath)).not.toContain(STALE);
  });
});

describe('a file the manifest never listed', () => {
  it('is left alone, even beside a stale file in the same folder', () => {
    const { repo } = installedWithStale('old text\n');
    writeFileSync(join(repo, UNTRACKED), 'mine\n');
    const r = runCli(repo, ['update', '--no-hook', '--force']);
    expect(r.exitCode, r.stderr).toBe(0);
    expect(existsSync(join(repo, STALE))).toBe(false);
    expect(readFileSync(join(repo, UNTRACKED), 'utf8')).toBe('mine\n');
  });
});
