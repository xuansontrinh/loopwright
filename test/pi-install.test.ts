import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { expectNoTrouble, PiSession } from './hooks/fake-pi.js';
import { buildTask } from './hooks/stop-gate-helpers.js';
import { filesIn, GUARDED_ROLES, MODES, piTarget, ROLES } from './pi-install-helpers.js';

const ENTRY_FILES = ['index', ...GUARDED_ROLES];

/** Starts pi in `repo` with one installed extension file and expects its edit of the locked test to be blocked. */
async function expectLockedTestBlocked(repo: string, file: string) {
  const pi = new PiSession(repo, [file], [], true);
  await pi.start();
  expect(await pi.toolCall('edit', 'test/t.test.ts')).toContain('test/t.test.ts is a locked acceptance test');
  expect(await pi.toolCall('edit', 'a.txt')).toBeNull();
  expectNoTrouble(pi);
}

describe.each(MODES)('pi files of a %s install', (mode) => {
  it('init writes the agent files and the extension folder to the folder pi reads', () => {
    const { run, repo, home, agentPath, extension } = piTarget(mode);
    run(['init']);
    for (const role of ROLES) expect(existsSync(agentPath(role)), role).toBe(true);
    for (const entry of ENTRY_FILES) expect(existsSync(join(extension, `${entry}.js`)), entry).toBe(true);
    expect(existsSync(mode === 'repo' ? join(home, '.pi') : join(repo, '.pi'))).toBe(false);
  });

  describe('the installed extension', () => {
    let target: ReturnType<typeof piTarget>;
    beforeAll(() => {
      target = piTarget(mode, buildTask());
      target.run(['init']);
    });

    it.each(ENTRY_FILES)('blocks an edit of a locked test through %s.js', async (entry) => {
      await expectLockedTestBlocked(target.repo, join(target.extension, `${entry}.js`));
    });
  });

  it('a second init and an update change nothing', () => {
    const { run, dir } = piTarget(mode);
    run(['init']);
    const installed = filesIn(dir);
    for (const command of ['init', 'update']) {
      expect(run([command])).toContain('already up to date');
      expect(filesIn(dir)).toEqual(installed);
    }
  });

  it('update adds them to an install that has none', () => {
    const { run, dir } = piTarget(mode);
    run(['init']);
    const installed = filesIn(dir);
    rmSync(dir, { recursive: true });
    run(['update']);
    expect(filesIn(dir)).toEqual(installed);
  });

  it('--dry-run names them and writes or removes nothing', () => {
    const { run, dir, agentPath, extension } = piTarget(mode);
    const named = [agentPath('tester'), join(extension, 'index.js')];
    const wouldCreate = run(['init', '--dry-run']);
    for (const path of named) expect(wouldCreate).toContain(`Would create ${path}`);
    expect(existsSync(dir)).toBe(false);

    run(['init']);
    const installed = filesIn(dir);
    const wouldRemove = run(['uninstall', '--dry-run']);
    for (const path of named) expect(wouldRemove).toContain(`Would remove ${path}`);
    expect(filesIn(dir)).toEqual(installed);
  });

  it('uninstall removes them and the folders they leave empty', () => {
    const { run, dir, agentPath, extension } = piTarget(mode);
    run(['init']);
    for (const path of [agentPath('tester'), extension]) expect(existsSync(path)).toBe(true);
    run(['uninstall']);
    for (const folder of ['agents', 'extensions']) expect(existsSync(join(dir, folder)), folder).toBe(false);
  });

  it("uninstall keeps edited ones and the user's other pi files", () => {
    const { run, dir } = piTarget(mode);
    const own = {
      'agents/mine.md': 'my agent\n',
      'extensions/mine.ts': 'my extension\n',
      'extensions/other/index.js': 'my other extension\n',
      'settings.json': '{}\n',
    };
    for (const [name, text] of Object.entries(own)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), text);
    }
    run(['init']);
    const edited = { 'agents/loopwright-scout.md': 'my scout\n', 'extensions/loopwright/index.js': 'my index\n' };
    for (const [name, text] of Object.entries(edited)) {
      expect(readFileSync(join(dir, name), 'utf8')).not.toBe(text);
      writeFileSync(join(dir, name), text);
    }
    run(['uninstall']);
    expect(filesIn(dir)).toEqual({ ...own, ...edited });
  });
});

describe('pi files in a repo', () => {
  it('update keeps an edited one when the user declines and replaces it with --force', () => {
    const { run, agent, agentPath } = piTarget('repo');
    run(['init']);
    const shipped = agent('scout');
    writeFileSync(agentPath('scout'), 'my scout\n');
    run(['update'], 'n\n');
    expect(agent('scout')).toBe('my scout\n');
    run(['update', '--force']);
    expect(agent('scout')).toBe(shipped);
  });

  it('protect another checkout that they are committed to', async () => {
    const { run, repo } = piTarget('repo');
    run(['init']);
    const other = buildTask();
    for (const folder of ['.pi', '.agents']) renameSync(join(repo, folder), join(other, folder));
    for (const entry of ENTRY_FILES)
      await expectLockedTestBlocked(other, join(other, '.pi/extensions/loopwright', `${entry}.js`));
  });
});
