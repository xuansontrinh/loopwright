// The small command of "Blocked checks" in prompts/standards.md. A fixed script, so a headless
// reviewer can be allowed this one command instead of any `node -e`.
import { spawnSync } from 'node:child_process';

const { error, status, stdout } = spawnSync(process.execPath, ['-e', 'console.log("hi")'], { encoding: 'utf8' });
console.log({ error: error?.code, status, stdout });
