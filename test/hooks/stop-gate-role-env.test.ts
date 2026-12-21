import { describe, expect, it } from 'vitest';
import { blockReason } from './helpers.js';
import { buildTask, expectRoleStopsPass, run, status } from './stop-gate-helpers.js';

const TOOLS = ['codex', 'claude', 'junie'];

const stop = (repo: string, tool: string, role?: string) =>
  run('stop-gate.mjs', repo, 'stop', undefined, tool, role === undefined ? undefined : { LOOPWRIGHT_ROLE: role });

describe('stop gate with LOOPWRIGHT_ROLE set by the launcher', () => {
  it.each(TOOLS.flatMap((tool) => ['build', 'review'].map((stage) => ({ tool, stage }))))(
    'lets every role session on $tool end silently in $stage without counting a stop block',
    ({ tool, stage }) => {
      const repo = buildTask(stage);
      expectRoleStopsPass(repo, (role) => stop(repo, tool, role));
    },
  );

  it.each(
    TOOLS.flatMap((tool) => ['main', '', 'loopwright-implementer', 'implementer-custom'].map((v) => ({ tool, v }))),
  )('still blocks a session on $tool whose value is "$v"', ({ tool, v }) => {
    const repo = buildTask();
    expect(blockReason(stop(repo, tool, v))).toContain('no passing review for the current code');
    expect(status(repo).stopBlocks).toBe(1);
  });

  it('still keeps an implementer session from editing a locked test', () => {
    const repo = buildTask();
    const r = run('guard-locked-tests.mjs', repo, 'pretooluse', undefined, 'codex', {
      LOOPWRIGHT_ROLE: 'implementer',
    });
    expect(blockReason(r)).toContain('test/t.test.ts is a locked acceptance test');
  });
});
