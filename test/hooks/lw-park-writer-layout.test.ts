import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRepo, runLw } from './helpers.js';
import { HEADING_ICONS } from './task-file-fixtures.js';
import { label } from './origin-label-fixtures.js';

const FROM = label('Planner', 'first plan');
const TASK = 'tasks/2026-11-01-task-a.md';
const FENCED = '# A\n\n```yaml\n🚦 status: active\n```\n\n## 🎯 Goal\n\nx\n\n## 🔁 Review log\n';
const OLDER = '# A\n\nstatus: active\n\n## Goal\n\nx\n\n## Review log\n';

function parked(body: string, args: string[] = ['Cache the thing']) {
  const repo = makeRepo();
  const file = join(repo, '.loopwright', TASK);
  writeFileSync(file, body);
  expect(runLw(repo, ['start', TASK]).code).toBe(0);
  const r = runLw(repo, ['park', ...args]);
  expect(r.code, r.stderr).toBe(0);
  return { stub: JSON.parse(r.stdout).stub as string, text: readFileSync(file, 'utf8') };
}

describe('park follow-up line in the active task file', () => {
  it('adds the Follow-ups heading with its icon to a file with the settings fence', () => {
    const { stub, text } = parked(FENCED);
    expect(text).toContain(`\n## ${HEADING_ICONS['Follow-ups']} Follow-ups\n\n- ${FROM} Cache the thing — ${stub}\n`);
  });

  it('adds a plain Follow-ups heading to an older file with no settings fence', () => {
    const { stub, text } = parked(OLDER);
    expect(text).toContain(`\n## Follow-ups\n\n- ${FROM} Cache the thing — ${stub}\n`);
    expect(text).not.toContain(HEADING_ICONS['Follow-ups']);
  });

  it('appends under an existing plain Follow-ups heading of an older file without adding icons', () => {
    const { stub, text } = parked(OLDER.replace('## Review log', '## Follow-ups\n\n- old thing\n\n## Review log'), [
      'Second',
      '--blocks',
    ]);
    expect(text).toContain(`## Follow-ups\n\n- old thing\n- ${FROM} Second — ${stub} [blocking]\n\n## Review log`);
    expect(text).not.toContain(HEADING_ICONS['Follow-ups']);
  });
});
