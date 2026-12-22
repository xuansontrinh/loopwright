import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { refused, sectionOf, taskText, write } from './lw-write-helpers.js';
import { layoutTask, nowLine, progressOf, startedTask } from './task-file-fixtures.js';

const task = (body: string, settings: Record<string, string> = {}) =>
  startedTask(layoutTask({ settings: { plan: 'draft', ...settings }, body }));

describe('edit finds its entry in the entry kind own section', () => {
  it('refuses an id that only an open question has', () => {
    const { repo } = task(
      '## ⚖️ Decisions\n\n- D1 🙋 [asked] first\n\n## ❓ Open questions\n\n- A5 [high] a question\n',
    );
    refused(repo, ['edit', 'A5'], /edit: A5 not found/, 'new text\n');
  });

  it('changes the decision, not a bug report line with the same id', () => {
    const { repo } = task('## 🐞 Bug report\n\n- D1 observed text\n\n## ⚖️ Decisions\n\n- D1 🙋 [asked] first\n');
    const text = write(repo, ['edit', 'D1'], 'new text\n');
    expect(sectionOf(text, 'Bug report')).toBe('- D1 observed text');
    expect(sectionOf(text, 'Decisions')).toBe('- D1 🙋 [asked] new text');
  });
});

describe('mark finds a work item in the work item sections', () => {
  const WORK_ITEMS = '## 🛠️ Work items\n\n- W1 ⬜ real item\n';

  it('marks the work item, not a bug report line with the same id', () => {
    const { repo } = task(`## 🐞 Bug report\n\n- W1 observed text\n\n${WORK_ITEMS}`);
    const text = write(repo, ['mark', 'W1', 'done']);
    expect(sectionOf(text, 'Bug report')).toBe('- W1 observed text');
    expect(sectionOf(text, 'Work items')).toBe('- W1 ✅ real item');
  });

  it('marks the work item, not a line nested under another one that starts with its id', () => {
    const { repo } = task('## 🧩 Slices\n\n- S1 ⬜ [todo] one\n  - W1 ⬜ a\n    - W2 ⬜ is next\n  - W2 ⬜ b\n');
    expect(sectionOf(write(repo, ['mark', 'W2', 'done']), 'Slices')).toBe(
      '- S1 ⬜ [todo] one\n  - W1 ⬜ a\n    - W2 ⬜ is next\n  - W2 ✅ b',
    );
  });

  it('refuses an id that only an open question has', () => {
    const { repo } = task(`${WORK_ITEMS}\n## ❓ Open questions\n\n- W4 [high] a question\n`);
    refused(repo, ['mark', 'W4', 'done'], /mark: W4 not found/);
  });
});

describe('icon repair', () => {
  it.each(['Open questions', 'Bug report'])('leaves a work item shaped line under %s as written', (heading) => {
    const icon = heading === 'Bug report' ? '🐞' : '❓';
    const { repo } = task(`## ${icon} ${heading}\n\n- W3 kept as written\n`);
    const text = write(repo, ['add', 'question'], 'Which store?\n');
    expect(text).toContain('\n- W3 kept as written\n');
  });
});

describe('Now line in Build', () => {
  it('counts the work items under Work items, not a question shaped like one', () => {
    const { repo, file } = task(
      '## 🛠️ Work items\n\n- W1 ✅ done\n- W2 ⬜ todo\n\n## ❓ Open questions\n\n- W9 [high] a question\n',
    );
    expect(runLw(repo, ['stage', 'test']).code).toBe(0);
    expect(runLw(repo, ['stage', 'build']).code).toBe(0);
    expect(nowLine(progressOf(readFileSync(file, 'utf8')))).toContain(' · 1 of 2 work items done');
  });

  it('reads the slice under Slices, not a bug report line with the same id', () => {
    const { repo, file } = task(
      '## 🐞 Bug report\n\n- S1 observed text\n  - W7 ✅ x\n  - W8 ✅ y\n  - W9 ✅ z\n\n## 🧩 Slices\n\n- S1 ⬜ [todo] one — AC1\n  - W1 ✅ a\n  - W2 ⬜ b\n',
      { tier: 'large' },
    );
    expect(runLw(repo, ['stage', 'test']).code).toBe(0);
    expect(runLw(repo, ['stage', 'build']).code).toBe(0);
    expect(nowLine(progressOf(readFileSync(file, 'utf8')))).toContain(' · 1 of 2 work items done in this slice');
    expect(taskText(repo)).toContain('- S1 observed text');
  });
});
