import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import { readJson } from '../helpers.js';
import { contextTask } from './context-fixtures.js';
import { contentCopy, expectNoTrouble, occurrences, startingContext, startPi, type PiSession } from './fake-pi.js';
import { buildTask, status } from './stop-gate-helpers.js';

const RECORDED = readJson(resolve(__dirname, '../fixtures/pi/events-1.11.0.json'));

/** Replays recorded events of the test's own choice, which the stand-in keeps to itself. */
const play = (pi: PiSession, events: unknown[]): Promise<void> => (pi as any).play(events);

it('the starting context is still there after a reload of a compacted conversation', async () => {
  const { repo } = contextTask('test');
  const copy = contentCopy();
  const pi = await startPi(repo, { copies: [copy] });
  await pi.compact('while idle');
  await pi.replaceSession('reload');
  const events: any[] = RECORDED.compaction['while idle'];
  await play(pi, events.slice(events.findIndex((event) => event.type === 'session_compact') + 1));
  expect(occurrences(pi.modelCalls.at(-1), startingContext(copy, repo, 'main'))).toBe(1);
  expectNoTrouble(pi);
});

it.each(['error', 'aborted'])(
  'a run with the outcome %s ends without using up a try of the stop gate',
  async (outcome) => {
    const repo = buildTask();
    const pi = await startPi(repo);
    await play(
      pi,
      RECORDED.prompt.map((event: any) => (event.type === 'agent_before_settle' ? { ...event, outcome } : event)),
    );
    expect(pi.continuedWith).toEqual([]);
    expect(status(repo).stopBlocks).toBe(0);
    expectNoTrouble(pi);
  },
);

it('a run that another extension keeps going does not use up a try of the stop gate', async () => {
  const repo = buildTask();
  let triesAtFirstEnd: number | undefined;
  const pi = await startPi(repo, {
    others: [
      (api) =>
        api.on('agent_before_settle', () => {
          if (triesAtFirstEnd !== undefined) return;
          triesAtFirstEnd = status(repo).stopBlocks;
          return { continue: true };
        }),
    ],
  });
  await pi.prompt();
  expect(triesAtFirstEnd).toBe(0);
  expect(pi.continuedWith).toHaveLength(4);
  expect(pi.continuedWith[0]).toBe('');
});

it('edit looks no further than a file that stands where the typed path has a folder, except on Windows', async () => {
  const repo = buildTask('build', 'it\u2019s/t.test.ts');
  const pi = await startPi(repo);
  expect(await pi.toolCall('edit', "it's/t.test.ts")).toContain('locked acceptance test');
  writeFileSync(join(repo, "it's"), 'x');
  const answer = await pi.toolCall('edit', "it's/t.test.ts");
  // Windows reports a path below a file as absent, so pi goes on to the next spelling, the locked file.
  if (process.platform === 'win32') expect(answer).toContain('locked acceptance test');
  else expect(answer).toBeNull();
  expectNoTrouble(pi);
});

it("a helper's role stays out of the environment of the commands it runs", async () => {
  await startPi(buildTask(), { entry: 'tester' });
  expect(process.env['LOOPWRIGHT_ROLE']).toBeUndefined();
});

it('a reload that no longer finds loopwright takes back what it reported to bash commands', async () => {
  vi.stubEnv('LOOPWRIGHT_PI', undefined);
  const copy = contentCopy();
  const pi = await startPi(buildTask(), { copies: [copy] });
  expect(process.env['LOOPWRIGHT_PI']).toBeTruthy();
  writeFileSync(join(copy, 'pi/index.js'), 'export default () => {};\n');
  await pi.replaceSession('reload');
  expect(process.env['LOOPWRIGHT_PI']).toBeUndefined();
});
