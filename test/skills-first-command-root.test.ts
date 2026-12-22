import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeCheckout } from './checkout-name-helpers.js';
import { readSkill } from './helpers.js';

const SKILLS = ['flow', 'plan', 'test', 'build', 'review', 'done', 'fix', 'park', 'explore'];

// Windows does not allow a line break in a folder name.
describe.skipIf(process.platform === 'win32')('first Setup command of a skill', () => {
  describe.each(SKILLS)('loopwright-%s', (skill) => {
    it.each(['.', 'sub/deeper'])(
      'ends in the root of a checkout whose name ends in a line break, started from %s in it',
      (folder) => {
        const command = /^## Setup$[\s\S]*?^1\. [^\n]*?`(cd [^`\n]+)`/m.exec(readSkill(skill))![1]!;
        const { checkout } = makeCheckout('repo\n');
        mkdirSync(join(checkout, folder), { recursive: true });
        const r = spawnSync('sh', ['-c', `${command} && pwd -P`], {
          cwd: join(checkout, folder),
          encoding: 'utf8',
          env: { ...process.env, CDPATH: '' },
        });
        expect(r.stdout, r.stderr).toBe(`${checkout}\n`);
      },
    );
  });
});
