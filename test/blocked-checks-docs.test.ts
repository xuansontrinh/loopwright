import { describe, expect, it } from 'vitest';
import { lines, readRepoFile } from './helpers.js';

const config = readRepoFile('docs/configuration.md');
const workflow = readRepoFile('docs/workflow.md');
const [beforeStops, fromStops] = workflow.split('## Where loopwright stops and waits for you');
const question = [/blocked check/i, /cannot (be )?run/i];

describe('docs on network access for the Codex review', () => {
  it('say it is on for the review run', () => {
    expect(lines(config, /network access/i, /Codex/)).not.toEqual([]);
  });

  it('say what it risks', () => {
    expect(lines(config, /network/i, /risk|send|sent|leak/i)).not.toEqual([]);
  });
});

describe('docs on blocked checks', () => {
  it('describe them in the workflow', () => {
    expect(lines(beforeStops!, /blocked check/i, /\bhost\b|outside the sandbox/i)).not.toEqual([]);
  });

  it('list the question in the workflow stop list', () => {
    expect(lines(fromStops!.split('\n## ')[0]!, ...question)).not.toEqual([]);
  });

  it('list the question on the dogfood checklist', () => {
    expect(lines(readRepoFile('docs/dogfood-checklist.md'), /^- \[ \]/, ...question)).not.toEqual([]);
  });

  it('answer the question on the benchmarking answer sheet', () => {
    expect(lines(readRepoFile('docs/benchmarking.md'), /^\|/, ...question)).toHaveLength(1);
  });
});

describe('headless Codex launches', () => {
  it('allow network access for every role but the scout', () => {
    const page = readRepoFile('docs/headless-launch.md').replace(/\\\n\s*/g, ' ');
    const blocks = [...page.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]!);
    const network = Object.fromEntries(
      ['scout', 'tester', 'implementer', 'reviewer'].map((role) => {
        const launch = blocks.find((b) => b.includes(`LOOPWRIGHT_ROLE=${role} codex exec`))!;
        return [role, launch.includes('-c sandbox_workspace_write.network_access=true')];
      }),
    );
    expect(network).toEqual({ scout: false, tester: true, implementer: true, reviewer: true });
  });
});
