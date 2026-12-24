import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { catalog, codexEnv, doctor, okChecks, startedRepo, validVerdict } from './fake-codex.js';
import { runLw } from './helpers.js';

/** A codex stand-in whose `exec` runs `exec`, with `out` the -o file and `a` the arguments. */
export function codexWith(exec: string) {
  const codex = codexEnv(true);
  writeFileSync(
    join(codex.PATH, 'codex'),
    `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
if (a[0] === 'doctor') process.stdout.write(${JSON.stringify(doctor(okChecks))});
else if (a[0] === 'debug') process.stdout.write(${JSON.stringify(catalog('gpt-6.2-astra'))});
else { const out = a[a.indexOf('-o') + 1]; ${exec} }
`,
  );
  return codex.PATH;
}

export const WRITE_VERDICT = `fs.writeFileSync(out, ${JSON.stringify(JSON.stringify(validVerdict))});`;

/** The parsed result of a Codex review that runs `exec` and then writes a valid verdict, in a repo `prepare` set up. */
export function review(exec: string, prepare: (repo: string) => void = () => {}) {
  const repo = startedRepo({ codexModel: 'inherit' });
  prepare(repo);
  const r = runLw(repo, ['codex-review'], 'Blind pass.\n', { PATH: codexWith(`${exec}\n${WRITE_VERDICT}`) });
  expect(r.stdout, r.stderr).not.toBe('');
  return JSON.parse(r.stdout);
}
