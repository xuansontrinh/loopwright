import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';
import { HEADING_ICONS, MARKS, SETTING_ICONS, TAG_ICONS } from './hooks/task-file-fixtures.js';

const lib: any = await import(pathToFileURL(join(contentRoot(), 'hooks', 'lib.mjs')).href);

const leaves = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(leaves) : [];

const plan = readFileSync(join(contentRoot(), 'skills', 'loopwright-plan', 'SKILL.md'), 'utf8');
const template = (plan.split(/^`{4,}markdown\s*$/m)[1] ?? '').split(/^`{4,}\s*$/m)[0]!;

describe('TASK_FILE_ICONS', () => {
  it('holds exactly the settings, heading, tag and progress icons', () => {
    expect(lib.TASK_FILE_ICONS, 'TASK_FILE_ICONS export of content/hooks/lib.mjs').toBeDefined();
    const expected = [
      ...Object.values(SETTING_ICONS),
      ...Object.values(HEADING_ICONS),
      ...Object.values(TAG_ICONS),
      ...Object.values(MARKS),
    ];
    expect([...new Set(leaves(lib.TASK_FILE_ICONS))].sort()).toEqual([...new Set(expected)].sort());
  });
});

describe('plan template icons', () => {
  const lines = template.split('\n');

  it('every settings key has the icon from the table', () => {
    const keyed = lines.filter((l) =>
      /^\S+ (?:kind|status|stage|plan|tier|profile|two-pass|fix-round cap|checks|worktree|base commit):/.test(l),
    );
    expect(keyed.length).toBeGreaterThanOrEqual(10);
    for (const l of keyed) {
      const [, icon, key] = /^(\S+) ([a-z -]+):/.exec(l)!;
      expect(icon, l).toBe(SETTING_ICONS[key!]);
    }
  });

  it('every heading has the icon from the table', () => {
    for (const [name, icon] of Object.entries(HEADING_ICONS).filter(([n]) => template.includes(n))) {
      expect(template, name).toContain(`## ${icon} ${name}\n`);
    }
    expect(lines.filter((l) => l.startsWith('## ')).length).toBeGreaterThanOrEqual(6);
  });

  it('every tag has the icon from the table', () => {
    for (const tag of ['asked', 'batch-confirmed', 'overridden', 'confirmed', 'todo']) {
      expect(template, tag).toMatch(new RegExp(`^- [A-Z]+\\d+ ${TAG_ICONS[tag]} \\[${tag}\\]`, 'm'));
    }
  });

  it('the progress list uses the running and not-started marks from the table', () => {
    expect(template).toContain(`- ${MARKS.running} **Plan**`);
    expect(template).toContain(`- ${MARKS.notStarted} Done`);
  });
});
