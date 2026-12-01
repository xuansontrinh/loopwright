import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutProgress } from './task-file-fixtures.js';
import { SETTING_ICONS, refused, settingsOf, taskText, write, writerTask } from './lw-write-helpers.js';

const line = (key: string, value: string) => `${SETTING_ICONS[key]} ${key}: ${value}`;

describe('set', () => {
  it('changes a settings line, keeping its icon, and touches nothing else', () => {
    const { repo } = writerTask();
    const before = taskText(repo);
    const after = write(repo, ['set', 'plan', 'confirmed']);
    expect(withoutProgress(after)).toBe(
      withoutProgress(before.replace(line('plan', 'draft'), line('plan', 'confirmed'))),
    );
  });

  it('writes a value with spaces and backticks as one value', () => {
    const { repo } = writerTask();
    const checks = '`npm run format:check` · `npm test`';
    expect(settingsOf(write(repo, ['set', 'checks', checks]))).toContain(line('checks', checks));
  });

  it('accepts a key with a space in it', () => {
    const { repo } = writerTask();
    expect(settingsOf(write(repo, ['set', 'fix-round cap', '5']))).toContain(line('fix-round cap', '5'));
  });

  it('accepts pending as a value', () => {
    const { repo } = writerTask();
    expect(settingsOf(write(repo, ['set', 'tier', 'pending']))).toContain(line('tier', 'pending'));
  });

  it('adds a line the file does not have yet, inside the settings block, with its icon', () => {
    const { repo } = writerTask();
    const after = write(repo, ['set', 'blocks', 'tasks/other.md']);
    expect(settingsOf(after)).toContain(line('blocks', 'tasks/other.md'));
    expect(after).toMatch(/^```yaml\n[\s\S]*⛔ blocks: tasks\/other\.md\n[\s\S]*^```$/m);
  });

  it('removes the line with --unset', () => {
    const { repo } = writerTask();
    const after = write(repo, ['set', 'tier', '--unset']);
    expect(settingsOf(after).some((l) => l.includes('tier:'))).toBe(false);
    expect(settingsOf(after)).toContain(line('profile', 'thorough'));
  });

  it('edits the file named by --file and leaves the active task alone', () => {
    const { repo } = writerTask();
    const other = 'tasks/other.md';
    writeFileSync(
      join(repo, '.loopwright', other),
      `# Other\n\n\`\`\`yaml\n${line('kind', 'feature')}\n${line('status', 'proposed')}\n\`\`\`\n\n## Goal\n\nx\n`,
    );
    const active = taskText(repo);
    const after = write(repo, ['set', 'status', 'dropped', '--file', other], undefined, other);
    expect(settingsOf(after)).toContain(line('status', 'dropped'));
    expect(taskText(repo)).toBe(active);
  });

  it('refuses an unknown key with its own message', () => {
    const { repo } = writerTask();
    refused(repo, ['set', 'bogus', 'x'], /unknown setting.*bogus/);
  });
});
