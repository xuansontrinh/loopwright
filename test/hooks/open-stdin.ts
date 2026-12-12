import { spawn } from 'node:child_process';
import { LW, isolatedEnv } from './helpers.js';

export interface OpenStdinRun {
  finished: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Run `lw.mjs` with a stdin that is never written to or closed, as an open socket is; gives up after `boundMs` and kills it. */
export function runLwWithOpenStdin(cwd: string, args: string[], boundMs = 3000): Promise<OpenStdinRun> {
  return new Promise((resolve, reject) => {
    const child = spawn('node', [LW, ...args], { cwd, env: isolatedEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    const timer = setTimeout(() => child.kill('SIGKILL'), boundMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ finished: code !== null, code, stdout, stderr });
    });
  });
}
