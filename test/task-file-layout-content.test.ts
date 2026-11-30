import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';
import { MARKS, PROGRESS_CLOSE, PROGRESS_OPEN, SETTING_ICONS } from './hooks/task-file-fixtures.js';

const ICON = '\\p{Extended_Pictographic}\\uFE0F?';

const skill = (name: string) => readFileSync(`${contentRoot()}skills/loopwright-${name}/SKILL.md`, 'utf8');

/** The task file template: the lines inside the plan skill's markdown fence, which is longer than three backticks. */
function template(): { fence: string; lines: string[] } {
  const lines = skill('plan').split('\n');
  const open = lines.findIndex((l) => /^`{4,}markdown\s*$/.test(l));
  expect(open, 'a markdown fence of four or more backticks').toBeGreaterThanOrEqual(0);
  const fence = /^(`+)/.exec(lines[open]!)![1]!;
  const close = lines.findIndex((l, i) => i > open && l.trim() === fence);
  expect(close, 'the closing fence').toBeGreaterThan(open);
  return { fence, lines: lines.slice(open + 1, close) };
}

const after = (lines: string[], pattern: RegExp) => lines.slice(lines.findIndex((l) => pattern.test(l)) + 1);

describe('plan skill task file template', () => {
  it('opens with the title, then the progress list between the markers with Plan running', () => {
    const { lines } = template();
    expect(lines[0]).toMatch(/^# /);
    expect(lines[1]).toBe('');
    expect(lines[2]).toBe(PROGRESS_OPEN);
    const close = lines.indexOf(PROGRESS_CLOSE);
    expect(close).toBeGreaterThan(2);
    const block = lines.slice(3, close);
    expect(block[0]).toBe(`${MARKS.running} **Now: Plan**`);
    expect(block[1]).toBe('');
    const items = block.filter((l) => l.startsWith('- '));
    expect(items).toHaveLength(5);
    expect(items[0]).toMatch(new RegExp(`^- ${MARKS.running} \\*\\*Plan\\*\\*`));
    ['Test', 'Build', 'Review', 'Done'].forEach((name, i) => {
      expect(items[i + 1]).toMatch(new RegExp(`^- ${MARKS.notStarted} ${name}\\b`));
    });
  });

  it('writes the settings in a yaml fence shorter than the template fence, one icon before each key', () => {
    const { fence, lines } = template();
    const open = lines.indexOf('```yaml');
    expect(open).toBeGreaterThan(lines.indexOf(PROGRESS_CLOSE));
    expect(fence.length).toBeGreaterThan(3);
    const close = lines.indexOf('```', open + 1);
    expect(close).toBeGreaterThan(open);
    const settings = lines.slice(open + 1, close);
    for (const l of settings) expect(l, 'icon before the key').toMatch(new RegExp(`^${ICON} [a-z]`, 'u'));
    const keys = settings.map((l) => /^\S+ ([a-z][a-z -]*):/.exec(l)?.[1]);
    expect(keys).toEqual(expect.arrayContaining(['kind', 'status', 'stage', 'plan', 'tier', 'profile', 'two-pass']));
    expect(lines.slice(0, open).some((l) => l.startsWith('## '))).toBe(false);
  });

  it('puts an icon in each section heading and a blank line after it', () => {
    const { lines } = template();
    const headings = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.startsWith('## '));
    expect(headings.map(({ l }) => l.replace(/^## \S+ /, ''))).toEqual(
      expect.arrayContaining([
        'Goal',
        'Decisions',
        'Assumptions',
        'Acceptance criteria',
        'Review log',
        'Open questions',
      ]),
    );
    for (const { l, i } of headings) {
      expect(l).toMatch(new RegExp(`^## ${ICON} [A-Z]`, 'u'));
      expect(lines[i + 1], `blank line after ${l}`).toBe('');
    }
  });

  it('puts the tag icon between the id and the tag on decision, assumption and slice lines', () => {
    const { lines } = template();
    const tagged = lines.filter((l) => /^- (?:D|A|S)\d+ /.test(l));
    expect(tagged.length).toBeGreaterThanOrEqual(5);
    for (const l of tagged) expect(l).toMatch(new RegExp(`^- [A-Z]+\\d+ ${ICON} \\[[a-z-]+\\]`, 'u'));
    const tags = tagged.map((l) => /\[([a-z-]+)\]/.exec(l)![1]);
    expect(tags).toEqual(expect.arrayContaining(['asked', 'batch-confirmed', 'overridden', 'confirmed', 'todo']));
  });

  it('moves rejected options to an indented sub-line', () => {
    const { lines } = template();
    const decisions = after(lines, /^## \S+ Decisions$/);
    const first = decisions.findIndex((l) => /^- D1 /.test(l));
    expect(decisions[first]).not.toContain('rejected:');
    expect(decisions[first + 1]).toMatch(/^ {2,}- rejected: /);
    expect(lines.some((l) => /^- .* — rejected:/.test(l))).toBe(false);
  });

  it('puts the interface and the test file of a criterion on indented sub-lines', () => {
    const { lines } = template();
    const i = lines.findIndex((l) => /^- AC1 /.test(l));
    expect(i).toBeGreaterThan(0);
    expect(lines[i]).not.toContain('interface:');
    const subs = [lines[i + 1]!, lines[i + 2]!];
    for (const sub of subs) expect(sub).toMatch(/^ {2,}- (interface|test): /);
    expect(subs.join('\n')).toMatch(/interface: [\s\S]*test: |test: [\s\S]*interface: /);
  });

  it('gives a longer line target than before', () => {
    expect(skill('plan')).not.toMatch(/~150 lines/);
    expect(skill('plan')).toMatch(/~250 lines/);
  });
});

describe('skills and the new layout', () => {
  const sampleDir = mkdtempSync(join(tmpdir(), 'lw-grep-'));
  const write = (name: string, text: string) => {
    const p = join(sampleDir, name);
    writeFileSync(p, text);
    return p;
  };

  /** Flags and pattern of every `grep -l "<pattern>"` in a skill that looks for a settings line. */
  const searches = (name: string, key: string) =>
    [...skill(name).matchAll(/grep (-l[A-Za-z]*) (["'])(.*?)\2/g)]
      .map((m) => ({ flags: m[1]!, pattern: m[3]!.replace('<this task path>', 'tasks/x.md') }))
      .filter((s) => s.pattern.includes(key));

  const cases: [string, string, string][] = [
    ['flow', 'status: active', 'status: active'],
    ['flow', 'status: proposed', 'status: proposed'],
    ['plan', 'status: proposed', 'status: proposed'],
    ['done', 'found while:', 'found while: tasks/x.md'],
  ];

  describe.skipIf(process.platform === 'win32')('searches in a skill', () => {
    it.each(cases)(
      'the %s skill search for "%s" matches the line with and without a leading icon',
      (name, key, line) => {
        const patterns = searches(name, key);
        expect(patterns.length, `a grep for ${key} in the ${name} skill`).toBeGreaterThan(0);
        const bare = write('bare.md', `# T\n\n${line}\nstage: plan\n`);
        const icon = SETTING_ICONS[line.split(':')[0]!]!;
        const fenced = write('fenced.md', `# T\n\n\`\`\`yaml\n${icon} ${line}\n\`\`\`\n`);
        for (const { flags, pattern } of patterns) {
          for (const path of [bare, fenced]) {
            const r = spawnSync('grep', [flags, pattern, path], { encoding: 'utf8' });
            expect(r.status, `grep -l "${pattern}" ${path}`).toBe(0);
          }
        }
      },
    );
  });

  it('the plan skill says to copy the icons from the template and that the state tool repairs them', () => {
    const plan = skill('plan');
    expect(plan).toMatch(/copy[^\n]*icons?[^\n]*template|icons?[^\n]*copied from the template/i);
    expect(plan).toMatch(/(state tool|lw\.mjs)[^\n]*repair|repair[^\n]*icons?/i);
  });

  it('the flow or plan skill says the state tool writes the progress list and nobody edits it by hand', () => {
    const lines = [...skill('flow').split('\n'), ...skill('plan').split('\n')].filter((l) => /progress list/i.test(l));
    expect(lines.some((l) => /state tool|lw\.mjs/.test(l) && /hand|never edit|do not edit|not edit/i.test(l))).toBe(
      true,
    );
  });
});
