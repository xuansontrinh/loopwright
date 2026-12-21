import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { nowLine, progressOf } from './task-file-fixtures.js';
import { slicedTask } from './work-items-fixtures.js';

describe('Now line in a whole-branch Build', () => {
  it('counts only the Whole branch work items and follows a mark', () => {
    const { repo, file } = slicedTask([
      ['- S1 ✅ [passed] first — AC1', '- W1 ✅ a', '- W2 ✅ b'],
      ['- S2 ✅ [passed] second — AC1', '- W3 ✅ c'],
    ]);
    const lw = (args: string[], input?: string) => {
      const r = runLw(repo, args, input);
      expect(r.code, r.stderr).toBe(0);
      return nowLine(progressOf(readFileSync(file, 'utf8')));
    };
    lw(['stage', 'review']);
    lw(['verdict', 'fail', '--round', '1']);
    lw(['add', 'round', '--scope', 'whole'], 'fail — 1 blocking\n');
    lw(['add', 'work-item', '--slice', 'whole'], 'R1 fix it\n');
    expect(lw(['stage', 'build'])).toContain(
      '**Now: Build, whole branch** · fix round 1 of 3 · 0 of 1 work items done',
    );
    expect(lw(['mark', 'W4', 'done'])).toContain('1 of 1 work items done');
  });
});
