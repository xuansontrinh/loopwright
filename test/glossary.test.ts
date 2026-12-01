import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTempGitRepo, runCli } from './helpers.js';

const root = join(__dirname, '..');
const ROOT_GLOSSARY = join(root, 'GLOSSARY.md');
const SHIPPED_GLOSSARY = join(root, 'content/prompts/glossary.md');

const TERMS = [
  'task id',
  'acceptance criterion',
  'acceptance test',
  'locked test',
  're-lock',
  'tier',
  'profile',
  'slice',
  'stop gate',
  'fix round',
  'review round',
  'two-pass review',
  'undecided finding',
  'deviation',
  'simplify cut',
  'worktree',
  'base commit',
  'implementer',
  'stage',
  'context restore',
  'go back',
  'state tool',
  'stub',
  'park',
  'follow-up',
];

const parseEntries = (text: string) => {
  const lines = text.split('\n');
  const entries: { term: string; head: string; rest: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i]!.match(/^(?:- )?\*\*([^*]+)\*\*(.*)$/);
    if (!m) continue;
    const rest: string[] = [];
    while (i + 1 < lines.length && lines[i + 1]!.trim() !== '' && !/^(?:- )?\*\*[^*]+\*\*/.test(lines[i + 1]!)) {
      rest.push(lines[++i]!);
    }
    entries.push({ term: m[1]!.trim(), head: m[2]!, rest });
  }
  return entries;
};

describe('glossary files', () => {
  it('the root glossary and the shipped glossary exist and are byte-identical', () => {
    expect(existsSync(ROOT_GLOSSARY)).toBe(true);
    expect(existsSync(SHIPPED_GLOSSARY)).toBe(true);
    expect(readFileSync(ROOT_GLOSSARY).equals(readFileSync(SHIPPED_GLOSSARY))).toBe(true);
  });

  it('opens by stating the one-term rule', () => {
    const text = readFileSync(SHIPPED_GLOSSARY, 'utf8');
    const intro = text.split(/^(?:- )?\*\*/m)[0]!;
    expect(intro).toMatch(/one (?:term|word)/i);
  });

  it('every entry has a bold term and a one-line definition, and any Not line names a phrase', () => {
    const entries = parseEntries(readFileSync(SHIPPED_GLOSSARY, 'utf8'));
    expect(entries.length).toBeGreaterThanOrEqual(TERMS.length);
    for (const e of entries) {
      const definition = e.head.replace(/^[\s:,.()\-–—]+/, '');
      expect(definition, `definition of ${e.term}`).not.toBe('');
      for (const line of e.rest.filter((l) => /^\s*(?:- )?Not:/.test(l))) {
        expect(line, `Not line of ${e.term}`).toMatch(/Not:\s*\S/);
      }
    }
  });

  it('lists every agreed term', () => {
    const terms = parseEntries(readFileSync(SHIPPED_GLOSSARY, 'utf8')).map((e) => e.term.toLowerCase());
    for (const term of TERMS) {
      expect(
        terms.some((t) => t === term || t.startsWith(`${term} `) || t.startsWith(`${term}(`)),
        `term ${term}`,
      ).toBe(true);
    }
  });
});

describe('init', () => {
  it('installs the glossary prompt file', () => {
    const repo = createTempGitRepo();
    const r = runCli(repo, ['init']);
    expect(r.exitCode).toBe(0);
    const installed = join(repo, '.agents/loopwright/prompts/glossary.md');
    expect(existsSync(installed)).toBe(true);
    expect(readFileSync(installed, 'utf8')).toBe(readFileSync(SHIPPED_GLOSSARY, 'utf8'));
  });
});
