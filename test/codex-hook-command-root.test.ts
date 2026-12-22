import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Targets } from '../src/core/targets.js';
import { hookCommand } from '../src/install/hook-wiring.js';
import { makeCheckout } from './checkout-name-helpers.js';

function writeHook(root: string, output: string) {
  const hooks = join(root, '.agents/loopwright/hooks');
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, 'probe.mjs'), `process.stdout.write('${output}');\n`);
}

// Windows does not allow a line break in a folder name.
describe.skipIf(process.platform === 'win32')('codex repo-mode hook command', () => {
  it.each(['.', 'sub/deeper'])(
    'runs the hook of a checkout whose name ends in a line break, started from %s in it',
    (folder) => {
      const { checkout, neighbor } = makeCheckout('repo\n');
      writeHook(checkout, 'checkout');
      writeHook(neighbor, 'neighbor');
      mkdirSync(join(checkout, folder), { recursive: true });
      const command = hookCommand('codex', { mode: 'repo' } as Targets, 'probe.mjs');
      const r = spawnSync(command, { shell: true, cwd: join(checkout, folder), encoding: 'utf8' });
      expect(r.stdout, r.stderr).toBe('checkout');
    },
  );
});
