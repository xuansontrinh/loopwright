import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { PROGRESS_CLOSE, PROGRESS_OPEN, startedTask, withoutProgress } from './task-file-fixtures.js';
import { label } from './origin-label-fixtures.js';

describe('progress markers quoted in running text', () => {
  const OLD = `# T\n\nstatus: active\nstage: plan\n\n## Decisions\n\n- D1 [asked] opening marker \`${PROGRESS_OPEN}\`, closing marker \`${PROGRESS_CLOSE}\`\n`;

  it('are not taken for the progress list', () => {
    const { repo, file } = startedTask(OLD);
    expect(runLw(repo, ['stage', 'test']).code).toBe(0);
    const text = readFileSync(file, 'utf8');
    expect(text.split('\n')[2]).toBe(PROGRESS_OPEN);
    expect(withoutProgress(text)).toBe(OLD.replace('stage: plan', 'stage: test'));
  });
});

describe('park into a task file whose Follow-ups heading has an icon', () => {
  it('appends under that heading and adds no second one', () => {
    const { repo, file } = startedTask('# T\n\nstatus: active\n\n## 📌 Follow-ups\n\n- old thing\n');
    const out = JSON.parse(runLw(repo, ['park', 'Later']).stdout);
    const text = readFileSync(file, 'utf8');
    expect(text).toContain(`- old thing\n- ${label('Planner', 'first plan')} Later — ${out.stub}\n`);
    expect(text.match(/Follow-ups/g)).toHaveLength(1);
  });
});
