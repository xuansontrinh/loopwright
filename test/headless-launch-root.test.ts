import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeCheckout } from './checkout-name-helpers.js';
import { readRepoFile } from './helpers.js';

const setup = /^## Launch a role$[\s\S]*?```bash\n([\s\S]*?)```/m.exec(readRepoFile('docs/headless-launch.md'))![1]!;
// `pwd -P` is printed directly: a command substitution would drop the line break under test.
const script = `${setup}\nprintf '%s\\0' "$ROOT"\npwd -P`;

const run = (flags: string[], cwd: string) =>
  spawnSync('bash', [...flags, '-c', script], { cwd, encoding: 'utf8', env: { ...process.env, CDPATH: '' } });

// Windows does not allow a line break in a folder name.
describe.skipIf(process.platform === 'win32')('headless launch setup lines', () => {
  describe.each([{ flags: [] }, { flags: ['-e'] }])('under bash $flags', ({ flags }) => {
    it.each(['.', 'sub/deeper'])(
      'finds a checkout whose name ends in a line break, started from %s in it',
      (folder) => {
        const { checkout } = makeCheckout('repo\n');
        mkdirSync(join(checkout, folder), { recursive: true });
        const r = run(flags, join(checkout, folder));
        expect(r.status, r.stderr).toBe(0);
        expect(r.stdout).toBe(`${checkout}\0${checkout}\n`);
      },
    );

    it('exits non-zero outside a git repo', () => {
      const r = run(flags, mkdtempSync(join(tmpdir(), 'lw-no-git-')));
      expect(r.status).not.toBe(0);
      expect(r.stdout).toBe('');
    });
  });
});
