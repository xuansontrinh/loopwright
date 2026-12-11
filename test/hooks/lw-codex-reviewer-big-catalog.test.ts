import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { briefReviewer, codexEnv, doctor, okChecks, startedRepo } from './fake-codex.js';

// An environment variable cannot hold 2 MB, so this codex stand-in builds the model list itself.
const bigCodex = `#!/usr/bin/env node
if (process.argv[2] === 'doctor') process.stdout.write(${JSON.stringify(doctor(okChecks))});
else {
  const models = [{ slug: 'gpt-filler', description: 'x'.repeat(2 * 1024 * 1024) }, { slug: 'gpt-6.2-astra' }];
  process.stdout.write(JSON.stringify({ models }));
}
`;

describe.skipIf(process.platform === 'win32')('brief reviewer with a model list over 1 MB', () => {
  it('still finds the configured model', () => {
    const { PATH } = codexEnv(true);
    writeFileSync(join(PATH, 'codex'), bigCodex);
    const { reviewer } = briefReviewer(startedRepo({ codexModel: 'gpt-6.2-astra' }), { PATH });
    expect(reviewer?.cli).toBe('codex');
    expect(reviewer?.model).toBe('gpt-6.2-astra');
  });
});
