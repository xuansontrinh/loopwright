import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { approve, buildingRepo } from './approved-edit-fixtures.js';
import { expectNoTrouble, startPi } from './fake-pi.js';
import { makeBareRepo } from './helpers.js';
import { buildTask } from './stop-gate-helpers.js';

const LOCKED = 'test/t.test.ts';
const TOOLS = ['edit', 'write'];
// The guard names files in lowercase on Windows, whose paths are case-insensitive.
const named = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);
const reason = (path: string) =>
  `loopwright: ${named(path)} is a locked acceptance test. Ask the user before changing it.`;

// How pi 1.11 finds the file:
// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/utils/paths.ts (normalizePath, resolvePath)
const FORMS: [form: string, path: (repo: string) => string][] = [
  ['a relative path', () => LOCKED],
  ['a relative path with dots', () => `./src/../${LOCKED}`],
  ['an absolute path', (repo) => join(repo, LOCKED)],
  ['a path from the home folder', () => `~/${LOCKED}`],
  ['a file URL', (repo) => pathToFileURL(join(repo, LOCKED)).href],
  [
    'a file URL with an encoded character',
    (repo) => pathToFileURL(join(repo, LOCKED)).href.replace(/t\.test/, '%74.test'),
  ],
];
if (process.platform === 'win32')
  FORMS.push([
    'a Git Bash path',
    (repo) => `/${repo[0]!.toLowerCase()}${join(repo, LOCKED).slice(2).replaceAll('\\', '/')}`,
  ]);

// The other spellings `edit` tries:
// https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/path-utils.ts (readCandidates)
const SPELLINGS: [what: string, name: string, typed: string][] = [
  ['a curly apostrophe', 'test/it\u2019s.test.ts', "test/it's.test.ts"],
  ['a decomposed accent', 'test/cafe\u0301.test.ts', 'test/caf\u00e9.test.ts'],
  ['a curly apostrophe and a decomposed accent', 'test/l\u2019e\u0301te\u0301.test.ts', "test/l'\u00e9t\u00e9.test.ts"],
  ['a narrow space before AM', 'test/at 9.41\u202fAM.test.ts', 'test/at 9.41 AM.test.ts'],
  ['a plain space', 'test/two words.test.ts', 'test/two\u00a0words.test.ts'],
  ['a plain space and a curly apostrophe', 'test/it\u2019s two.test.ts', "test/it's\u3000two.test.ts"],
];

describe('locked tests in a pi session', () => {
  let repo: string;
  beforeAll(() => {
    repo = buildTask();
  });

  describe.each(TOOLS)('%s', (tool) => {
    it.each(FORMS)('is blocked on a locked test named by %s', async (_form, path) => {
      const pi = await startPi(repo, { home: repo });
      expect(await pi.toolCall(tool, path(repo))).toBe(reason(LOCKED));
      expectNoTrouble(pi);
    });

    it('is blocked on a locked test named from the folder pi started in', async () => {
      const pi = await startPi(join(repo, 'test'));
      expect(await pi.toolCall(tool, 't.test.ts')).toBe(reason(LOCKED));
      expect(await pi.toolCall(tool, LOCKED)).toBeNull();
    });

    it('goes through on other files', async () => {
      const pi = await startPi(repo);
      for (const path of ['a.txt', 'src/new.ts', 'test/other.test.ts', join(tmpdir(), 'elsewhere.ts')])
        expect(await pi.toolCall(tool, path), path).toBeNull();
      expectNoTrouble(pi);
    });

    it('takes a name with a leading @ as its own file', async () => {
      const pi = await startPi(repo);
      expect(await pi.toolCall(tool, `@${LOCKED}`)).toBeNull();
      const other = await startPi(buildTask('build', '@t.test.ts'));
      expect(await other.toolCall(tool, '@t.test.ts')).toBe(reason('@t.test.ts'));
      expect(await other.toolCall(tool, 't.test.ts')).toBeNull();
    });

    it('goes through on a locked test whose edit the user approved, and only on that one', async () => {
      const approved = buildingRepo();
      approve(approved);
      const pi = await startPi(approved);
      expect(await pi.toolCall(tool, 'a.txt')).toBeNull();
      expect(await pi.toolCall(tool, 'b.txt')).toBe(reason('b.txt'));
      expectNoTrouble(pi);
    });

    it.each(['tester', 'implementer', 'reviewer'])('is blocked on a locked test in the %s helper', async (entry) => {
      const pi = await startPi(repo, { entry });
      expect(await pi.toolCall(tool, LOCKED)).toBe(reason(LOCKED));
      expect(await pi.toolCall(tool, 'a.txt')).toBeNull();
      expectNoTrouble(pi);
    });

    it.each([
      ['a repository without loopwright', makeBareRepo],
      ['a folder outside git', () => mkdtempSync(join(tmpdir(), 'lw-plain-'))],
    ])('goes through without a warning in %s', async (_where, folder) => {
      const pi = await startPi(folder());
      expect(await pi.toolCall(tool, 'a.txt')).toBeNull();
      expectNoTrouble(pi);
    });
  });

  it('lets commands through', async () => {
    const pi = await startPi(repo);
    expect(await pi.toolCall('bash', LOCKED)).toBeNull();
    expectNoTrouble(pi);
  });
});

describe('a locked test whose name pi can spell in another way', () => {
  it.each(SPELLINGS)('with %s is found by edit, while write makes a new file', async (_what, name, typed) => {
    const repo = buildTask('build', name);
    const pi = await startPi(repo);
    for (const path of [typed, join(repo, typed), pathToFileURL(join(repo, typed)).href]) {
      expect(await pi.toolCall('edit', path), path).toBe(reason(name));
      expect(await pi.toolCall('write', path), path).toBeNull();
    }
    expectNoTrouble(pi);
  });

  it('is left alone by an edit of a file named exactly as typed', async () => {
    const [, name, typed] = SPELLINGS[0]!;
    const repo = buildTask('build', name);
    writeFileSync(join(repo, typed), 'x');
    const pi = await startPi(repo);
    expect(await pi.toolCall('edit', typed)).toBeNull();
    expect(await pi.toolCall('edit', name)).toBe(reason(name));
  });
});
