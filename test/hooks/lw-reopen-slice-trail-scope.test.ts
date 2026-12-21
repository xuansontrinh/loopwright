import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { nowOf, sliceLine } from './progress-trail-fixtures.js';
import { fourSliceSession, lastEvent, reviewingSlice } from './reopen-slice-fixtures.js';
import { DEFAULT_BODY, layoutTask, progressOf } from './task-file-fixtures.js';

describe('the trail after a go-back over another slice than the one reviewed', () => {
  it.each(['S1', 'S1,S2'])('files the Test step under the go-back slices %s', (slices) => {
    const s = fourSliceSession();
    reviewingSlice(s, 3);
    s.lw('reopen', 'test', '--slice', slices, 'the earlier slices need new tests');
    const lines = s.lw('stage', 'test');
    const label = slices === 'S1' ? 'slice 1' : 'slices 1 and 2';
    expect(sliceLine(lines, label)).toMatch(/↩️ Test ▶️$/);
    expect(sliceLine(lines, 'slice 3')).toMatch(/Review ▶️$|Review ✅$/);
    expect(sliceLine(lines, 'slice 3')).not.toContain('Test ▶️');
  });
});

describe('a go-back left in a task that was replaced', () => {
  it.each(['test', 'plan'])('ignores a reopen to %s and picks the first todo slice of the new task', (target) => {
    const s = fourSliceSession();
    reviewingSlice(s, 2);
    s.lw('reopen', target, 'Slice S2 AC1 only: it was wrong');
    const brief = () => JSON.parse(runLw(s.repo, ['brief', 'tester']).stdout);
    expect(brief().reopened).toMatchObject({ target });
    const other = layoutTask({
      settings: { tier: 'large' },
      body: `${DEFAULT_BODY}\n## 🧩 Slices\n\n- S1 ✅ [passed] first slice — AC1\n- S2 ✅ [passed] second slice — AC1\n- S3 ⬜ [todo] third slice — AC1\n`,
    });
    const file = join(s.repo, '.loopwright', 'tasks', 'u.md');
    writeFileSync(file, other);
    expect(runLw(s.repo, ['start', 'tasks/u.md', '--force']).code).toBe(0);
    expect(brief().reopened).toBeNull();
    expect(runLw(s.repo, ['stage', 'test']).code).toBe(0);
    expect(nowOf(progressOf(readFileSync(file, 'utf8')))).toMatch(/^\*\*Now: Test, slice 3 of 3/);
    expect(lastEvent(s.repo, 'stage', 'test')).toMatchObject({ slice: 'S3' });
  });
});
