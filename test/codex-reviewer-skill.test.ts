import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contentRoot } from '../src/core/content.js';

const skill = readFileSync(`${contentRoot()}skills/loopwright-review/SKILL.md`, 'utf8');
const lines = skill.split('\n');
const section = (heading: string) => skill.split(heading)[1]!.split('\n## ')[0]!;
const codexSection = section('## Codex as the reviewer');

describe('review skill brief calls', () => {
  it('gives Claude Code the --tool claude line and Codex and Junie the plain line', () => {
    expect(skill).toMatch(/Claude Code[^`\n]*`node "[^"]*\/hooks\/lw\.mjs" brief reviewer --tool claude`/);
    expect(skill).toMatch(/Codex and Junie[^`\n]*`node "[^"]*\/hooks\/lw\.mjs" brief reviewer`/);
  });

  it('asks for --tool claude again at every rerun after a moved branch or pulled locks', () => {
    const reruns = [...skill.matchAll(/`brief reviewer` again/g)];
    expect(reruns.length).toBeGreaterThanOrEqual(3);
    for (const m of reruns) expect(skill.slice(m.index, m.index! + 160)).toContain('--tool claude');
  });
});

describe('review skill with Codex as the reviewer', () => {
  it('runs one lw.mjs codex-review call in the background and waits with a watcher until it exits', () => {
    expect(codexSection).toMatch(/lw\.mjs" codex-review/);
    expect(codexSection).toMatch(/background/i);
    expect(codexSection).toMatch(/watcher/i);
    expect(codexSection).toMatch(/exit/i);
  });

  it('holds the wait before the background run and resumes on its completion notice, without polling', () => {
    const awaitAt = codexSection.indexOf('lw.mjs" await-user');
    const reviewAt = codexSection.indexOf('lw.mjs" codex-review');
    const resumeAt = codexSection.indexOf('lw.mjs" resume', reviewAt);
    expect(awaitAt).toBeGreaterThanOrEqual(0);
    expect(reviewAt).toBeGreaterThan(awaitAt);
    expect(resumeAt).toBeGreaterThan(reviewAt);

    const betweenReviewAndResume = codexSection.slice(reviewAt, resumeAt);
    expect(betweenReviewAndResume).toMatch(/run_in_background/);
    expect(betweenReviewAndResume).toMatch(/completion notice/i);

    expect(codexSection).not.toMatch(/pgrep/);
    expect(codexSection).not.toMatch(/\bsleep\b/);
  });

  it('gives codex-review the prompt from a quoted heredoc on stdin', () => {
    expect(codexSection).toMatch(/<<'[A-Z_]+'/);
  });

  it('leaves the codex exec flags to codex-review', () => {
    expect(skill).not.toContain('codex exec --sandbox workspace-write');
  });

  it('reads the verdict or the error from the result, with no list of changed files', () => {
    for (const field of ['verdict', 'error']) expect(codexSection).toContain(`\`${field}\``);
    expect(codexSection).not.toContain('`changed`');
  });

  it('runs Codex for the blind pass, the change review and the second pass', () => {
    const codexLines = lines.filter((l) => /reviewer\.cli/.test(l) || /codex-review/.test(l));
    const text = codexLines.join('\n');
    expect(text).toMatch(/blind/i);
    expect(text).toMatch(/change review/i);
    expect(text).toMatch(/second pass/i);
  });

  it('falls back to the loopwright-reviewer subagent on error, timeout, invalid output or changed files', () => {
    const fallback = lines.filter((l) => /fall(s)? back/i.test(l) && /loopwright-reviewer/.test(l)).join('\n');
    for (const cause of [/error/i, /timeout/i, /invalid/i, /changed files/i]) {
      expect(fallback).toMatch(cause);
    }
  });

  it('tells the user which files Codex changed when it falls back for that reason', () => {
    const told = codexSection.split('\n').filter((l) => /changed/i.test(l) && /\buser\b/i.test(l) && /files?/i.test(l));
    expect(told.join('\n')).toMatch(/tell|show|list/i);
  });

  it('has no throwaway copy and no setup command', () => {
    expect(skill).not.toMatch(/throwaway|codexReviewSetup|working copy/i);
  });

  it('has no keep-or-undo question and no reviewer-snapshot command', () => {
    expect(skill).not.toMatch(/reviewer-snapshot/);
    expect(skill).not.toMatch(/keep[- ]or[- ]undo|undo[^\n]*keep|keep[^\n]*undo/i);
  });

  it('keeps Simplify on the Claude reviewer', () => {
    expect(lines.some((l) => /Simplify/.test(l) && /Codex/i.test(l) && /Claude/.test(l))).toBe(true);
  });

  it('names the reviewer of each pass in the round line', () => {
    const roundLine = skill.split('Once the outcome is known')[1]!.split('A change review puts')[0]!;
    expect(roundLine).toMatch(/reviewer/i);
    expect(roundLine).toMatch(/each pass|every pass|per pass/i);
    expect(roundLine).toContain('Codex');
    expect(roundLine).toContain('Claude');
  });
});

describe('review skill cross-agent pass', () => {
  it('adds no pass for crossAgentReview codex on Junie, Codex or Claude Code', () => {
    const step = lines.find((l) => /^4\. \*\*Cross-agent pass/.test(l))!;
    const condition = step.split('**')[2]!.split('. ')[0]!;
    expect(condition).toContain('codex');
    expect(condition).toContain('Junie');
    expect(condition).toContain('Claude Code');
  });
});
