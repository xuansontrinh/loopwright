import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect, it } from 'vitest';
import { changeFiles, MESSAGE, taskRepoOn } from './commit-branch-helpers.js';
import { git, runLw } from './helpers.js';

it.skipIf(process.platform === 'win32')(
  'commits when only rules that do not stop direct changes apply on GitHub',
  () => {
    expect(commitWith(`'{"protected":false}'`)).toBe(0);
    expect(commitWith(`'{"protected":true,"protection":{"enabled":false}}'`)).toBe(0);
  },
);

function commitWith(branchAnswer: string): number | null {
  {
    const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-gh-')));
    const rules = [{ type: 'deletion' }, { type: 'non_fast_forward' }, { type: 'required_signatures' }];
    const body = [
      'case "$*" in',
      `  *rules/branches*) echo '${JSON.stringify(rules)}';;`,
      `  *branches/*) echo ${branchAnswer};;`,
      `  *) echo '{}';;`,
      'esac',
    ].join('\n');
    writeFileSync(join(dir, 'gh'), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, 'gh'), 0o755);
    const repo = taskRepoOn('feature-x');
    git(repo, ['remote', 'add', 'origin', 'https://github.com/acme/widget.git']);
    changeFiles(repo);
    git(repo, ['add', '-A']);
    const r = runLw(repo, ['commit'], MESSAGE, { PATH: `${dir}${delimiter}${process.env.PATH}` });
    return r.code;
  }
}
