import { execSync } from 'node:child_process';

/** The Windows 8.3 short form of an existing folder's path, such as `C:\Users\RUNNER~1`. */
export function toShortPath(path: string): string {
  // https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/for (`%~sI` gives short names only; a single % outside batch files)
  // https://nodejs.org/api/child_process.html#default-windows-shell (execSync runs cmd.exe)
  return execSync(`for %I in ("${path}") do @echo %~sI`, { encoding: 'utf8' }).trimEnd();
}
