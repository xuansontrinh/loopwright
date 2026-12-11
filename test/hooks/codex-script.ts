import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalog, codexEnv, doctor, okChecks } from './fake-codex.js';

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
