import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, makeRepo, runLw } from './helpers.js';
import { MARKS, nowLine, progressOf, stageLine, withoutProgress } from './task-file-fixtures.js';
import {
  HEADING_ICONS,
  SETTING_ICONS,
  TASK,
  headingsOf,
  layoutTask,
  sectionOf,
  settingsOf,
  taskText,
} from './lw-write-helpers.js';

const heading = (name: string) => `${HEADING_ICONS[name]} ${name}`;

describe('start on a task file that does not exist', () => {
  const started = (args: string[] = []) => {
    const repo = makeRepo();
    const r = runLw(repo, ['start', TASK, '--profile', 'thorough', ...args], 'Widget builder\n');
    expect(r.code, r.stderr).toBe(0);
    return { repo, text: taskText(repo) };
  };

  it('writes the title from stdin on the first line', () => {
    expect(started().text.split('\n')[0]).toBe('# Widget builder');
  });

  it('writes the progress list with Plan running', () => {
    const lines = progressOf(started().text);
    expect(nowLine(lines)).toContain('Plan');
    expect(stageLine(lines, 'Plan').startsWith(`- ${MARKS.running}`)).toBe(true);
  });

  it('writes the settings block with the undecided lines pending', () => {
    const { repo, text } = started();
    const head = git(repo, ['rev-parse', 'HEAD']);
    const line = (key: string, value: string) => `${SETTING_ICONS[key]} ${key}: ${value}`;
    expect(settingsOf(text)).toEqual([
      line('kind', 'feature'),
      line('status', 'active'),
      line('stage', 'plan'),
      line('plan', 'draft'),
      line('tier', 'pending'),
      line('profile', 'thorough'),
      line('two-pass', 'pending'),
      line('fix-round cap', 'pending'),
      line('checks', 'pending'),
      line('worktree', `${repo} (branch main)`),
      line('base commit', head),
    ]);
  });

  it('writes the empty sections in template order', () => {
    const { text } = started();
    expect(headingsOf(text)).toEqual(
      ['Goal', 'Decisions', 'Assumptions', 'Acceptance criteria', 'Review log', 'Open questions'].map(heading),
    );
    expect(sectionOf(text, 'Decisions')).toBe('');
  });

  it('adds the bug report, root cause, follow-ups and evidence sections to a fix task', () => {
    const { text } = started(['--kind', 'fix']);
    expect(settingsOf(text)[0]).toBe(`${SETTING_ICONS.kind} kind: fix`);
    expect(headingsOf(text)).toEqual(
      expect.arrayContaining(['Bug report', 'Root cause', 'Follow-ups', 'Evidence'].map(heading)),
    );
  });

  it('makes the task the active one', () => {
    const { repo } = started();
    expect(JSON.parse(runLw(repo, ['status']).stdout).task).toBe(TASK);
  });
});

describe('start on a proposed stub', () => {
  const STUB = 'tasks/stub.md';
  const stubText = `# Cache the thing

\`\`\`yaml
${SETTING_ICONS.kind} kind: fix
${SETTING_ICONS.status} status: proposed
${SETTING_ICONS.stage} stage: plan
${SETTING_ICONS.plan} plan: draft
${SETTING_ICONS['found while']} found while: tasks/parent.md
${SETTING_ICONS.blocks} blocks: tasks/parent.md
\`\`\`

## ${heading('Goal')}

Cache lookups.

## ${heading('Evidence')}

- seen in the logs
`;

  const startedStub = () => {
    const repo = makeRepo();
    writeFileSync(join(repo, '.loopwright', STUB), stubText);
    const r = runLw(repo, ['start', STUB, '--profile', 'deep']);
    expect(r.code, r.stderr).toBe(0);
    return { repo, text: taskText(repo, STUB) };
  };

  it('turns the stub active in place, keeping its title, links, goal and evidence', () => {
    const { repo, text } = startedStub();
    expect(text.split('\n')[0]).toBe('# Cache the thing');
    expect(settingsOf(text)).toEqual(
      expect.arrayContaining([
        `${SETTING_ICONS.kind} kind: fix`,
        `${SETTING_ICONS['found while']} found while: tasks/parent.md`,
        `${SETTING_ICONS.blocks} blocks: tasks/parent.md`,
      ]),
    );
    expect(sectionOf(text, 'Goal')).toBe('Cache lookups.');
    expect(sectionOf(text, 'Evidence')).toBe('- seen in the logs');
    const settings = settingsOf(text);
    expect(settings).toContain(`${SETTING_ICONS.status} status: active`);
    expect(settings).toContain(`${SETTING_ICONS.profile} profile: deep`);
    expect(settings).toContain(`${SETTING_ICONS['base commit']} base commit: ${git(repo, ['rev-parse', 'HEAD'])}`);
    expect(settings.filter((l) => l.includes('status:'))).toHaveLength(1);
    expect(nowLine(progressOf(text))).toContain('Plan');
    const headings = headingsOf(text);
    expect(headings).toEqual(
      expect.arrayContaining(
        ['Decisions', 'Assumptions', 'Acceptance criteria', 'Review log', 'Open questions', 'Bug report'].map(heading),
      ),
    );
    expect(headings.filter((h) => h === heading('Evidence'))).toHaveLength(1);
    expect(JSON.parse(runLw(repo, ['status']).stdout).task).toBe(STUB);
  });
});

describe('start on an active task file', () => {
  const OLD_BASE = 'abc1234';
  const activeFile = () => {
    const repo = makeRepo();
    mkdirSync(join(repo, '.loopwright', 'tasks'), { recursive: true });
    const text = layoutTask({ settings: { 'base commit': OLD_BASE } });
    writeFileSync(join(repo, '.loopwright', TASK), text);
    return { repo, text };
  };

  it('leaves the file untouched', () => {
    const { repo, text } = activeFile();
    expect(runLw(repo, ['start', TASK]).code).toBe(0);
    expect(taskText(repo)).toBe(text);
  });

  it('with --force updates only the base commit line', () => {
    const { repo, text } = activeFile();
    expect(runLw(repo, ['start', TASK]).code).toBe(0);
    git(repo, ['commit', '--allow-empty', '-q', '-m', 'next']);
    const r = runLw(repo, ['start', TASK, '--force']);
    expect(r.code, r.stderr).toBe(0);
    const head = git(repo, ['rev-parse', 'HEAD']);
    expect(withoutProgress(taskText(repo))).toBe(withoutProgress(text.replace(OLD_BASE, head)));
    expect(readFileSync(join(repo, '.loopwright', TASK), 'utf8')).toContain(`base commit: ${head}`);
  });
});
