import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { sectionOf, taskText } from './lw-write-helpers.js';
import { flatTask, slicedTask } from './work-items-fixtures.js';

const commands = {
  stage: ['stage', 'test'],
  set: ['set', 'plan', 'confirmed'],
};

describe.each(Object.entries(commands))('icon repair on %s for work items', (_, args) => {
  const written = (start: { repo: string }, section: string) => {
    const r = runLw(start.repo, args);
    expect(r.code, r.stderr).toBe(0);
    return sectionOf(taskText(start.repo), section);
  };

  it('gives a work item with no icon the not done icon and keeps done and not done ones', () => {
    const start = flatTask(['- W1 first [src/a.ts]', '- W2 ✅ second [src/b.ts]', '- W3 ⬜ third']);
    expect(written(start, 'Work items')).toBe(
      ['- W1 ⬜ first [src/a.ts]', '- W2 ✅ second [src/b.ts]', '- W3 ⬜ third'].join('\n'),
    );
  });

  it('does the same for work items nested under slices', () => {
    const start = slicedTask([
      ['- S1 ⬜ [todo] first — AC1', '- W1 first', '- W2 ✅ second'],
      ['- S2 ⬜ [todo] second — AC1', '- W3 third'],
    ]);
    expect(written(start, 'Slices')).toBe(
      [
        '- S1 ⬜ [todo] first — AC1',
        '  - W1 ⬜ first',
        '  - W2 ✅ second',
        '- S2 ⬜ [todo] second — AC1',
        '  - W3 ⬜ third',
      ].join('\n'),
    );
  });
});
