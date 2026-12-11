import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexWith } from './codex-script.js';
import { catalog, codexEnv, doctor, okChecks, readCalls, startedRepo, validVerdict } from './fake-codex.js';
import { git, runLw } from './helpers.js';

const WRITE_VERDICT = `fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(validVerdict))});`;

/** Source that edits the state file the way a stray Codex run could, `edit` working on the parsed state `s`. */
const editState = (edit: string) => `
  const stateFile = '.loopwright/state/' + fs.readdirSync('.loopwright/state').find((f) => f.endsWith('.json'));
  const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  ${edit};
  fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));`;

function review(exec: string, prepare: (repo: string) => void = () => {}) {
  const repo = startedRepo({ codexModel: 'inherit' });
  prepare(repo);
  const PATH = codexWith(`${exec}\n${WRITE_VERDICT}`);
  const r = runLw(repo, ['codex-review'], 'Blind pass.\n', { PATH });
  expect(r.stdout, r.stderr).not.toBe('');
  return { repo, result: JSON.parse(r.stdout) };
}

const commitFiles = (repo: string, files: Record<string, string>) => {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(repo, name, '..'), { recursive: true });
    writeFileSync(join(repo, name), text);
  }
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', 'more']);
};

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review change check on git-visible files', () => {
  it.each([
    ['adds a file', `fs.writeFileSync('added.txt', 'new\\n');`, 'added.txt'],
    ['edits a tracked file', `fs.writeFileSync('a.txt', 'edited\\n');`, 'a.txt'],
    ['deletes a tracked file', `fs.rmSync('a.txt');`, 'a.txt'],
    ['edits a tracked file in a folder', `fs.writeFileSync('sub/deep.txt', 'edited\\n');`, 'sub/deep.txt'],
    ['replaces a tracked file with a link', `fs.rmSync('a.txt'); fs.symlinkSync('elsewhere', 'a.txt');`, 'a.txt'],
    ['edits a file that was already untracked', `fs.writeFileSync('draft.txt', 'edited\\n');`, 'draft.txt'],
  ])('prints an error naming the file and no verdict when codex %s', (_name, exec, path) => {
    const { result } = review(exec, (repo) => {
      commitFiles(repo, { 'sub/deep.txt': 'deep\n' });
      writeFileSync(join(repo, 'draft.txt'), 'draft\n');
    });
    expect(result).not.toHaveProperty('verdict');
    expect(result.error).toContain(path);
  });

  it('names every changed file in the one error', () => {
    const { result } = review(
      `fs.writeFileSync('added.txt', 'new\\n'); fs.writeFileSync('a.txt', 'edited\\n'); fs.rmSync('gone.txt');`,
      (repo) => commitFiles(repo, { 'gone.txt': 'bye\n' }),
    );
    expect(result).not.toHaveProperty('verdict');
    for (const path of ['added.txt', 'a.txt', 'gone.txt']) expect(result.error).toContain(path);
  });

  it('prints the verdict when codex changes nothing, whatever the worktree already held', () => {
    const { result } = review('', (repo) => {
      writeFileSync(join(repo, 'a.txt'), 'edited before the review\n');
      writeFileSync(join(repo, 'draft.txt'), 'draft\n');
    });
    expect(result).toEqual({ verdict: validVerdict });
  });

  it('prints the verdict when codex rewrites a file with the bytes it already has', () => {
    const { result } = review(`fs.writeFileSync('a.txt', 'one\\n');`);
    expect(result).toEqual({ verdict: validVerdict });
  });

  it('prints the verdict when codex only changes ignored files', () => {
    const { result } = review(
      `fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/out.js', 'built\\n'); fs.writeFileSync('.loopwright/tasks/other.md', 'notes\\n'); fs.writeFileSync('.loopwright/config.json', '{}');`,
      (repo) => commitFiles(repo, { '.gitignore': 'dist/\n' }),
    );
    expect(result).toEqual({ verdict: validVerdict });
  });
});

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review change check on the task file and state', () => {
  it('prints an error naming the task file when codex edits it', () => {
    const { result } = review(`fs.appendFileSync('.loopwright/tasks/t.md', '\\nedited by codex\\n');`);
    expect(result).not.toHaveProperty('verdict');
    expect(result.error).toContain('tasks/t.md');
  });

  it.each([
    ['stage', editState(`s.stage = 'build'`), /stage/i],
    ['base commit', editState(`s.baseCommit = '0000000000000000000000000000000000000000'`), /base ?commit/i],
    [
      'locked tests',
      editState(`s.lockedTests = [...(s.lockedTests ?? []), { path: 'x.test.ts', sha256: '0' }]`),
      /locked ?tests?/i,
    ],
    ['verdict', editState(`s.verdict = { pass: true, fingerprint: 'x', round: 1 }`), /verdict/i],
  ])('prints an error naming the %s and no verdict when codex changes it in the state', (_name, exec, named) => {
    const { result } = review(exec);
    expect(result).not.toHaveProperty('verdict');
    expect(result.error).toMatch(named);
  });

  it('prints the verdict when only the wait and stop-gate fields of the state change', () => {
    const { result } = review(
      editState(`s.stopBlocks = (s.stopBlocks ?? 0) + 3; s.awaitingUser = 'codex review running'`),
    );
    expect(result).toEqual({ verdict: validVerdict });
  });

  it('prints the verdict when the wait is already set before codex starts', () => {
    const repo = startedRepo({ codexModel: 'inherit' });
    expect(runLw(repo, ['await-user', 'codex review running']).code).toBe(0);
    const PATH = codexWith(`${editState(`s.stopBlocks = 2; delete s.awaitingUser`)}\n${WRITE_VERDICT}`);
    const r = runLw(repo, ['codex-review'], 'Blind pass.\n', { PATH });
    expect(JSON.parse(r.stdout)).toEqual({ verdict: validVerdict });
  });
});

describe.skipIf(process.platform === 'win32')('lw.mjs codex-review working folder', () => {
  it('runs codex in the worktree root', () => {
    const codex = codexEnv(true);
    const repo = startedRepo({ codexModel: 'inherit' });
    const r = runLw(repo, ['codex-review'], 'Blind pass.\n', {
      PATH: codex.PATH,
      FAKE_DOCTOR_OUT: doctor(okChecks),
      FAKE_MODELS_OUT: catalog('gpt-6.2-astra'),
      FAKE_EXEC_VERDICT: JSON.stringify(validVerdict),
    });
    expect(JSON.parse(r.stdout)).toEqual({ verdict: validVerdict });
    expect(readCalls(codex.calls).find((c) => c.argv[0] === 'exec')!.work).toBe(repo);
  });
});
