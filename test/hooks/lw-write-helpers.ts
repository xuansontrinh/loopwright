import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runLw } from './helpers.js';
import { TASK, layoutTask, startedTask } from './task-file-fixtures.js';

export { HEADING_ICONS, SETTING_ICONS, TAG_ICONS, TASK, layoutTask, startedTask } from './task-file-fixtures.js';

export const WRITER_BODY = `## 🎯 Goal

Ship.

## ⚖️ Decisions

- D1 🙋 [asked] first
  - rejected: x, because y
- D4 ☑️ [batch-confirmed] fourth

## 🔎 Assumptions

- A1 ☑️ [confirmed] fact — evidence

## 🧪 Acceptance criteria

- AC1 first behavior
  - interface: src/a.ts
  - test: test/a.test.ts
- AC2 second behavior
  - interface: src/b.ts

## 🧩 Slices

- S1 ✅ [passed] one — AC1
- S2 ⬜ [todo] two — AC2

## 🔁 Review log

- Simplify: 1 obvious applied, 0 trade-off applied, 0 declined — apply pending
- R1: fail — 1 blocking, 1 undecided, 0 dropped — x
  - U1 src/a.ts:3: dismissed — fine
  - Sibling src/c.ts:9 — same pattern

## ❓ Open questions

- Which cache? — pending
- Other thing? — pending
`;

/** A started task with the settings fence and `WRITER_BODY` (plan still a draft). */
export const writerTask = (body = WRITER_BODY) => startedTask(layoutTask({ settings: { plan: 'draft' }, body }));

export const taskText = (repo: string, rel = TASK): string => readFileSync(join(repo, '.loopwright', rel), 'utf8');

/** Run a writer command that must succeed; returns the task file text afterwards. */
export function write(repo: string, args: string[], input?: string, rel = TASK): string {
  const r = runLw(repo, args, input);
  expect(r.code, r.stderr).toBe(0);
  return taskText(repo, rel);
}

/** The body of a `## ` section, trimmed, found by the name that ends its heading line. */
export function sectionOf(text: string, name: string): string | undefined {
  const found = text
    .split(/^## /m)
    .slice(1)
    .find((s) => s.split(/\r?\n/)[0]!.trim().endsWith(name));
  return found?.replace(/^[^\r\n]*/, '').trim();
}

export const headingsOf = (text: string): string[] => [...text.matchAll(/^## (.*)$/gm)].map((m) => m[1]!);

/** The lines of the yaml settings fence, or of the plain settings before the first heading. */
export function settingsOf(text: string): string[] {
  const fenced = /^```yaml\r?\n([\s\S]*?)\r?\n```/m.exec(text)?.[1];
  return (fenced ?? text.split(/^## /m)[0]!).split(/\r?\n/).filter((l) => /^\S.*: /.test(l) && !l.startsWith('#'));
}

/** Run a writer command that must fail with `message`, and check the task file was left alone. */
export function refused(repo: string, args: string[], message: RegExp, input?: string, rel = TASK): void {
  const before = taskText(repo, rel);
  const r = runLw(repo, args, input);
  expect(r.code).toBe(1);
  expect(r.stderr).toMatch(message);
  expect(taskText(repo, rel)).toBe(before);
}
