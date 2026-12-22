import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runLw } from './helpers.js';
import { finding, logRound, lw, saveFindings, savingTask } from './lw-save-helpers.js';

/** A task whose first review round saved two blocking findings and one undecided one, and is logged. */
function reviewed(extra: ReturnType<typeof finding>[] = []) {
  const task = savingTask();
  lw(task.repo, ['stage', 'review']);
  saveFindings(
    task.repo,
    [finding('src/a.ts:3', 'alpha'), finding('src/a.ts:33', 'bravo'), ...extra],
    [finding('src/b.ts:7', 'charlie')],
  );
  logRound(task.repo);
  return task;
}

/** Logs the user's answer on a finding and returns everything the command said. */
function answer(repo: string, line: string): string {
  const r = runLw(repo, ['add', 'finding'], `${line}\n`);
  expect(r.code, r.stderr).toBe(0);
  return r.stdout + r.stderr;
}

describe('a finding logged as dismissed', () => {
  it.each([
    ['blocking', 'src/a.ts:3', 'alpha', ['bravo', 'charlie']],
    ['undecided', 'src/b.ts:7', 'charlie', ['alpha', 'bravo']],
  ])('is marked in the saved findings and no longer given when it was %s', (_name, location, gone, kept) => {
    const { repo } = reviewed();
    expect(lw(repo, ['saved', 'findings'])).not.toMatch(/dismissed/i);
    const said = answer(repo, `${location}: dismissed — the user keeps it`);
    expect(said).not.toMatch(/saved finding/i);
    const printed = lw(repo, ['saved', 'findings']);
    expect(printed).toMatch(/dismissed/i);
    expect(printed).toContain(location);
    expect(printed).not.toContain(`proof-${gone}`);
    for (const tag of kept) expect(printed).toContain(`proof-${tag}`);
  });

  it('leaves a finding the user wants fixed among the saved findings', () => {
    const { repo } = reviewed();
    answer(repo, 'src/a.ts:3: fix — handle it');
    const printed = lw(repo, ['saved', 'findings']);
    expect(printed).toContain('proof-alpha');
    expect(printed).not.toMatch(/dismissed/i);
  });

  it('says so when it matches no saved finding, and is still logged', () => {
    const { repo, file } = reviewed();
    const before = lw(repo, ['saved', 'findings']);
    const said = answer(repo, 'src/other.ts:1: dismissed — the user keeps it');
    expect(said).toMatch(/saved finding/i);
    expect(said).toMatch(/\bno\b|\bnone\b/i);
    expect(readFileSync(file, 'utf8')).toContain('src/other.ts:1: dismissed');
    expect(lw(repo, ['saved', 'findings'])).toBe(before);
  });

  it('says so when it matches several saved findings, and is still logged', () => {
    const { repo, file } = reviewed([finding('src/a.ts:3', 'delta')]);
    const said = answer(repo, 'src/a.ts:3: dismissed — the user keeps it');
    expect(said).toMatch(/saved finding/i);
    expect(said).toMatch(/several|more than one|multiple|\b2\b|\btwo\b/i);
    expect(readFileSync(file, 'utf8')).toContain('src/a.ts:3: dismissed');
  });
});
