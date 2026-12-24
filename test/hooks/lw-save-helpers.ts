import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { expect } from 'vitest';
import { validVerdict } from './fake-codex.js';
import { runLw } from './helpers.js';
import { layoutTask, startedTask } from './task-file-fixtures.js';

export const KINDS = ['report', 'findings', 'note'] as const;

const BODY = `## 🎯 Goal

Ship the widget.

## 🧩 Slices

- S1 ✅ [passed] one
- S2 🧪 [tested] two

## 🔁 Review log

- R1 S1: fail — 1 blocking, 0 undecided, 0 dropped — x
- R2 S1: pass — 0 blocking, 0 undecided, 0 dropped — x

## ❓ Open questions
`;

export function lw(repo: string, args: string[], input?: string): string {
  const r = runLw(repo, args, input);
  expect(r.code, `${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout;
}

/** A large task in Build of its second slice, which has no review round yet. */
export function savingTask(): { repo: string; file: string } {
  const task = startedTask(layoutTask({ settings: { tier: 'large' }, body: BODY }));
  lw(task.repo, ['stage', 'build']);
  return task;
}

export const logRound = (repo: string) =>
  lw(repo, ['add', 'round', '--scope', 'S2'], 'fail — 1 blocking, 0 undecided, 0 dropped — x\n');

/** Ends the slice's first review round as failed and goes on to its fix round. */
export function nextRound(repo: string): void {
  lw(repo, ['stage', 'review']);
  logRound(repo);
  lw(repo, ['verdict', 'fail', '--round', '1']);
  lw(repo, ['stage', 'build']);
}

export const finding = (location: string, tag: string) => ({
  location,
  expectation: `expects-${tag}`,
  proof: `proof-${tag}`,
  scenario: `scenario-${tag}`,
  impact: 'high',
  confidence: 'high',
});

type Finding = ReturnType<typeof finding>;

export const verdictWith = (blocking: Finding[], undecided: Finding[] = []) => ({
  ...validVerdict,
  pass: false,
  blocking,
  undecided,
  approach: { advice: 'patch', why: 'one missed branch' },
});

/** What a reviewer that may only answer with a verdict returns when it cannot load its starting context. */
export const contextFailure = (location = 'node "/lw home/hooks/lw.mjs" context reviewer --pass blind') =>
  verdictWith([finding(location, 'denied')]);

export const saveFindings = (repo: string, blocking: Finding[], undecided?: Finding[]) =>
  lw(repo, ['save', 'findings'], JSON.stringify(verdictWith(blocking, undecided)));

/** One save per kind, each holding the word `marker-<kind>`. */
export function saveEach(repo: string): void {
  lw(repo, ['save', 'report'], 'Changes: marker-report\n');
  saveFindings(repo, [finding('src/a.ts:3', 'marker-findings')]);
  lw(repo, ['save', 'note'], 'Half done: marker-note\n');
}

export const savedEach = (repo: string) => KINDS.map((kind) => lw(repo, ['saved', kind]));

/** The files under .loopwright/, as `/`-separated paths from it. */
export function loopwrightFiles(repo: string): string[] {
  const root = join(repo, '.loopwright');
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((rel) => statSync(join(root, rel)).isFile())
    .map((rel) => rel.split(sep).join('/'));
}

export const filesHolding = (repo: string, text: string) =>
  loopwrightFiles(repo).filter((rel) => readFileSync(join(repo, '.loopwright', rel), 'utf8').includes(text));

export const sliceMark = /\bS2\b/;
export const roundMark = (n: number) => new RegExp(`\\bR${n}\\b|\\bround"?:? ?${n}\\b`, 'i');
