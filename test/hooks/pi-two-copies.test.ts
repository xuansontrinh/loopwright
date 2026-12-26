import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentCopy, occurrences, startPi } from './fake-pi.js';
import { buildTask, status } from './stop-gate-helpers.js';

const GATE = 'no passing review for the current code';

type Replacement = 'new' | 'reload';
const HISTORIES: [when: string, replaced: Replacement[]][] = [
  ['at the start of pi', []],
  ['after a new session', ['new']],
  ['after a reload', ['reload']],
  ['after a new session and a reload', ['new', 'reload']],
  ['after a reload and a new session', ['reload', 'new']],
];

describe.each([
  ['global', 'repo'],
  ['repo', 'global'],
])('two copies of the extension, the %s one loaded first', (first) => {
  /** A task in Build and a pi session with both copies, taken through `replaced`. */
  async function session(replaced: Replacement[], damage: (copy: string) => void = () => {}) {
    const repo = buildTask();
    const copies = [contentCopy(), contentCopy(join(repo, '.pi-copy'))];
    copies.forEach(damage);
    if (first === 'repo') copies.reverse();
    const pi = await startPi(repo, { copies });
    for (const reason of replaced) await pi.replaceSession(reason);
    return { repo, pi };
  }

  it.each(HISTORIES)('guard, stop gate and context restore each act once %s', async (_when, replaced) => {
    const { repo, pi } = await session(replaced);
    expect(await pi.toolCall('edit', 'test/t.test.ts')).toContain('is a locked acceptance test');

    await pi.prompt();
    expect(pi.continuedWith.map((added) => occurrences(added, GATE))).toEqual([1, 1, 1]);
    expect(status(repo).stopBlocks).toBe(3);

    await pi.compact('while idle');
    expect(occurrences(pi.modelCalls.at(-1), 'loopwright: active task')).toBe(1);
    expect(pi.errors).toEqual([]);
  });

  it.each(HISTORIES)('a crash of the guard is reported once %s', async (_when, replaced) => {
    const { pi } = await session(replaced, (copy) =>
      writeFileSync(join(copy, 'hooks/guard-locked-tests.mjs'), 'throw new Error("broken script");\n'),
    );
    expect(await pi.toolCall('edit', 'test/t.test.ts')).toBeNull();
    expect(pi.warnings).toHaveLength(1);
    expect(pi.errors).toEqual([]);
  });
});
