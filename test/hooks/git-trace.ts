import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The arguments of every git program started while `run` runs, by this process or by a command it starts. */
export function recordGitCalls(run: () => void): string[] {
  const file = join(mkdtempSync(join(tmpdir(), 'lw-git-trace-')), 'events');
  // https://git-scm.com/docs/api-trace2 (The Event Format Target): one JSON object per line, appended to the named file.
  process.env['GIT_TRACE2_EVENT'] = file;
  try {
    run();
  } finally {
    delete process.env['GIT_TRACE2_EVENT'];
  }
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .filter((e) => e.event === 'start')
    .map((e) => e.argv.slice(1).join(' '));
}
