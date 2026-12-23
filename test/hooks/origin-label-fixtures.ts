import { readFileSync } from 'node:fs';
import { WRITER_BODY, refused, sectionOf, taskText, write, writerTask } from './lw-write-helpers.js';

export const label = (name: string, point: string) => `[from ${name}, ${point}]`;

/** The writer body with `lines` as its whole review log. */
export const bodyWithLog = (...lines: string[]) =>
  WRITER_BODY.replace(/## 🔁 Review log[\s\S]*?(?=\n## ❓)/, () => `## 🔁 Review log\n\n${lines.join('\n')}\n`);

/** A task in Plan with two slices whose review log is empty. */
export const unreviewedTask = () => writerTask(bodyWithLog()).repo;

export const sectionLines = (repo: string, name: string): string[] => sectionOf(taskText(repo), name)!.split('\n');

export const logOf = (file: string): string[] =>
  sectionOf(readFileSync(file, 'utf8'), 'Review log')!.split('\n').filter(Boolean);

/** Adds a decision with `flags` and returns its line. */
export function decisionLine(repo: string, ...flags: string[]): string {
  const text = write(repo, ['add', 'decision', '--tag', 'asked', ...flags], 'the choice\n');
  return sectionOf(text, 'Decisions')!.split('\n').at(-1)!;
}

/** `refused`, and by the entry type's own check: an unread flag already fails as part of an unknown type. */
export const refusedByEntry = (repo: string, args: string[], part: string, input: string) =>
  refused(repo, args, new RegExp(`^(?!.*unknown entry type).*${part}`, 's'), input);
