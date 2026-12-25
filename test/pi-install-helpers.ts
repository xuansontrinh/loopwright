import { mkdtempSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { createTempGitRepo, runCli } from './helpers.js';

export const MODES = ['repo', 'global'] as const;
export const GUARDED_ROLES = ['tester', 'implementer', 'reviewer'];
export const ROLES = ['scout', ...GUARDED_ROLES];

/** The folder pi reads, the paths loopwright installs into it, and the CLI run on it. Global runs pass --force to skip the prompt. */
export function piTarget(mode: (typeof MODES)[number], repo = createTempGitRepo()) {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'lw-pi-home-')));
  const dir = mode === 'repo' ? join(repo, '.pi') : join(home, '.pi/agent');
  const agentPath = (role: string) => join(dir, `agents/loopwright-${role}.md`);
  const run = (args: string[], input?: string) => {
    const r = runCli(repo, [...args, ...(mode === 'global' ? ['--global', '--force'] : [])], { home, input });
    expect(r.exitCode, r.stderr).toBe(0);
    return r.stdout;
  };
  return {
    repo,
    home,
    dir,
    run,
    agentPath,
    agent: (role: string) => readFileSync(agentPath(role), 'utf8'),
    extension: join(dir, 'extensions/loopwright'),
  };
}

/** Every file under `dir` with its text. */
export const filesIn = (dir: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((name) => statSync(join(dir, name)).isFile())
      .sort()
      .map((name) => [name.replaceAll('\\', '/'), readFileSync(join(dir, name), 'utf8')]),
  );

const unquoted = (value: string) => value.trim().replace(/^(["'])(.*)\1$/, '$2');

/** The frontmatter fields of a pi agent file; a YAML list becomes an array, every other value stays text. */
export function piFields(md: string): Record<string, string | string[]> {
  const fields: Record<string, string | string[]> = {};
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(md)![1]!;
  for (const [, key, value, items] of frontmatter.matchAll(/^(\w+):[ \t]*(.*)((?:\n[ \t]*- .*)*)/gm)) {
    const inline = /^\[(.*)\]$/.exec(value!);
    if (items)
      fields[key!] = items
        .trim()
        .split('\n')
        .map((item) => unquoted(item.trim().slice(2)));
    else fields[key!] = inline ? inline[1]!.split(',').map(unquoted) : unquoted(value!);
  }
  return fields;
}

/** The `tools` field, which may be a list or comma-separated text. */
export const piTools = (md: string): string[] => [piFields(md).tools ?? []].flat().flatMap((t) => t.split(/,\s*/));
