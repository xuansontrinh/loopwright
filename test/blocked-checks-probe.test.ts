import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lines, readContent, readRepoFile, readSkill } from './helpers.js';
import { LW } from './hooks/helpers.js';

const command = 'node "{{LW_HOME}}/hooks/probe.mjs"';

describe('the small command of the blocked-check rule', () => {
  it('prints what the child process it starts returns', () => {
    const out = execFileSync(process.execPath, [join(dirname(LW), 'probe.mjs')], { encoding: 'utf8' });
    expect(out).toContain("status: 0, stdout: 'hi\\n'");
  });

  it('is named in the shared rule', () => {
    expect(lines(readContent('prompts/standards.md'), /same limit/i, command)).not.toEqual([]);
  });

  it('may be run by the headless Claude reviewer, quoted and unquoted', () => {
    const review = readSkill('review');
    expect(review).toContain(`'Bash(${command})'`);
    expect(review).toContain('"Bash(node {{LW_HOME}}/hooks/probe.mjs)"');
  });

  it.each(['scout', 'tester', 'implementer', 'reviewer'])(
    'is allowed by the documented headless Claude %s launch, quoted and unquoted',
    (role) => {
      const page = readRepoFile('docs/headless-launch.md');
      const launch = page.split(`claude -p --agent loopwright-${role}`)[1]!.split('```')[0]!;
      expect(launch).toContain(`'Bash(node "'\${LW%/*}'/probe.mjs")'`);
      expect(launch).toContain('"Bash(node ${LW%/*}/probe.mjs)"');
    },
  );
});
