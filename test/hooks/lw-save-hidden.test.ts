import { describe, expect, it } from 'vitest';
import { KINDS, filesHolding, lw, saveEach, savingTask } from './lw-save-helpers.js';

describe('saved texts stay out of what every role reads', () => {
  it('never shows them in status, tasks, the state file or the task file', () => {
    const { repo } = savingTask();
    saveEach(repo);
    const printed = [['status'], ['status', '--history'], ['tasks']].map((command) => lw(repo, command));
    for (const kind of KINDS) {
      for (const text of printed) expect(text).not.toContain(`marker-${kind}`);
      expect(filesHolding(repo, `marker-${kind}`).filter((p) => /^(state|tasks)\//.test(p))).toEqual([]);
    }
  });

  it('leaves a passing review valid', () => {
    const { repo } = savingTask();
    lw(repo, ['stage', 'review']);
    lw(repo, ['verdict', 'pass', '--round', '1']);
    saveEach(repo);
    const { verdict } = JSON.parse(lw(repo, ['status']));
    expect(verdict.pass).toBe(true);
    expect(JSON.stringify(JSON.parse(lw(repo, ['fingerprint'])))).toContain(verdict.fingerprint);
  });
});
