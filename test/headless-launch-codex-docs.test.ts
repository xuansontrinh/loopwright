import { describe, expect, it } from 'vitest';
import { lines, readRepoFile } from './helpers.js';

const page = readRepoFile('docs/headless-launch.md').replace(/\\\n\s*/g, ' ');
const codex = (page.split(/^## .*Codex.*\(WIP\).*$/m)[1] ?? '').split('\n## ')[0]!;
const blocks = [...codex.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]!);

const SANDBOX = {
  scout: 'read-only',
  tester: 'workspace-write',
  implementer: 'workspace-write',
  reviewer: 'workspace-write',
};

describe('Codex launches on the headless launch page', () => {
  it('sit in a section marked WIP', () => {
    expect(codex).not.toBe('');
  });

  it('take the role instructions from developer_instructions', () => {
    expect(codex).toContain('developer_instructions');
  });

  it.each(Object.entries(SANDBOX))('shows the %s launch in the %s sandbox', (role, sandbox) => {
    const launches = blocks.filter((b) => b.includes('codex exec') && new RegExp(`LOOPWRIGHT_ROLE=${role}\\b`).test(b));
    expect(launches.length).toBeGreaterThan(0);
    for (const launch of launches) {
      expect(launch).toMatch(/codex exec\b.*\s--json\b/);
      expect(launch).toContain(`loopwright-${role}.toml`);
      expect(launch).toContain('-c approval_policy=never');
      expect(launch).toMatch(/<\s*\/dev\/null/);
      expect([...launch.matchAll(/--sandbox[ =](\S+)/g)].map((m) => m[1])).toEqual([sandbox]);
    }
  });
});

describe('checks after a Codex launch', () => {
  it('runs check-locks after every run', () => {
    expect(blocks.join('\n')).toMatch(/(?:lw\.mjs|\$\w+)"? check-locks\b/);
    expect(codex).toMatch(/after (each|every) (run|role|launch)/i);
  });

  it('runs git status after the reviewer', () => {
    const together = codex.split(/\n\s*\n/).filter((p) => p.includes('git status') && p.includes('reviewer'));
    expect(together.length).toBeGreaterThan(0);
  });

  it('shows how to find a command the sandbox denied in the JSON output', () => {
    expect(codex).toContain('Command denied by sandbox');
    expect(blocks.some((b) => /Command denied by sandbox|command_execution/.test(b))).toBe(true);
  });

  it('warns that a run with a denied command still exits 0', () => {
    expect(codex).toMatch(/still exits (with )?((code|status) )?0\b/i);
  });
});

describe('stop gate paragraph in the enforcement docs', () => {
  it('names LOOPWRIGHT_ROLE as the way a role session on any tool ends unblocked', () => {
    const [gate = ''] = lines(readRepoFile('docs/enforcement.md'), '**Stop gate**');
    const sentences = gate.split(/(?<=\.)\s+/).filter((s) => s.includes('LOOPWRIGHT_ROLE'));
    expect(sentences.join(' ')).toMatch(/(any|every) tool|all( three)? tools/i);
  });
});
