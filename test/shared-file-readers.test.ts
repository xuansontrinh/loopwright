import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readContent, readRepoFile, readSkill } from './helpers.js';

const repo = fileURLToPath(new URL('..', import.meta.url));
const fromRepo = (rel: string) => readFileSync(join(repo, rel), 'utf8');

describe('shared file readers', () => {
  it('readSkill returns the skill file for a short skill name', () => {
    expect(readSkill('review')).toBe(fromRepo('content/skills/loopwright-review/SKILL.md'));
    expect(readSkill('flow')).toBe(fromRepo('content/skills/loopwright-flow/SKILL.md'));
    expect(readSkill('review')).not.toBe(readSkill('flow'));
  });

  it('readRepoFile returns a file by its path from the repo root', () => {
    expect(readRepoFile('docs/workflow.md')).toBe(fromRepo('docs/workflow.md'));
    expect(readRepoFile('.github/workflows/ci.yml')).toBe(fromRepo('.github/workflows/ci.yml'));
    expect(readRepoFile('README.md')).toBe(fromRepo('README.md'));
  });

  it('readContent exported from the test helpers returns a file under content/', () => {
    expect(readContent('prompts/glossary.md')).toBe(fromRepo('content/prompts/glossary.md'));
  });
});

const testFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return testFiles(p);
    return p.endsWith('.ts') ? [p] : [];
  });

// Index just past the parenthesis that closes a call whose arguments start at `start`.
const argsEnd = (src: string, start: number): number => {
  let depth = 1;
  let i = start;
  for (; i < src.length && depth > 0; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') depth--;
  }
  return i;
};

// Text of each fn(...) call, up to its closing parenthesis.
const callArgs = (src: string, fn: string): string[] =>
  [...src.matchAll(new RegExp(`\\b${fn}\\(`, 'g'))].map((m) => {
    const start = m.index! + m[0].length;
    return src.slice(start, argsEnd(src, start) - 1);
  });

const readCalls = (src: string): string[] => callArgs(src, 'readFileSync');

// Arguments of readContent calls that climb out of content/.
const climbingContentReads = (src: string): string[] =>
  callArgs(src, 'readContent').filter((args) => /^['"`]?(?:[^'"`]*\/)?\.\.\//.test(args.trim()));

const ownPathLogic = /__dirname|import\.meta|contentRoot|['"`](?:content|docs|test|\.github)\/|README\.md/;

// Code with string text removed, so a name is not matched inside a quoted path; only ${} parts of a template stay.
const withoutStrings = (code: string): string =>
  code
    .replace(/`(?:\\.|[^`\\])*`/g, (t) => [...t.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]).join(' '))
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '');

const mentions = (code: string, names: Iterable<string>): boolean =>
  [...names].some((n) => new RegExp(`\\b${n}\\b`).test(withoutStrings(code)));

// Names whose value is built with own path logic, directly or through another such name.
const pathNames = (src: string): Set<string> => {
  const inits = [...src.matchAll(/(?<![.\w])(\w+)\s*(?::[^=;]+)?=(?![=>])([^;]*);/g)].map(
    (m) => [m[1]!, m[2]!] as const,
  );
  const names = new Set<string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, init] of inits) {
      const tainted = ownPathLogic.test(init) || mentions(init, names);
      if (tainted && !names.has(name)) grew = names.add(name).size > 0;
    }
  }
  // Parameters of an each(table)(title, (a, b) => ...) callback take their values from the table.
  for (const m of src.matchAll(/\.each\(/g)) {
    const start = m.index! + m[0].length;
    const i = argsEnd(src, start);
    const table = src.slice(start, i - 1);
    const cb =
      /^\s*\(\s*(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)\s*,\s*(?:async\s*)?\(([^)]*)\)\s*=>/.exec(
        src.slice(i),
      );
    if (!cb || !ownPathLogic.test(table)) continue;
    for (const param of cb[1]!.split(',')) {
      const name = /\w+/.exec(param)?.[0];
      if (name) names.add(name);
    }
  }
  return names;
};

const flaggedReads = (src: string): string[] => {
  const names = [...pathNames(src)];
  return [
    ...readCalls(src)
      .filter((args) => ownPathLogic.test(args) || mentions(args, names))
      .map((args) => `readFileSync(${args.replace(/\s+/g, ' ')})`),
    ...climbingContentReads(src).map((args) => `readContent(${args.replace(/\s+/g, ' ')})`),
  ];
};

const glossaryByteReads = new Set(['ROOT_GLOSSARY', 'SHIPPED_GLOSSARY']);

describe('test files read loopwright files through the shared readers', () => {
  const self = fileURLToPath(import.meta.url);
  const helpers = join(repo, 'test', 'helpers.ts');
  const files = testFiles(join(repo, 'test')).filter((f) => f !== self && f !== helpers);

  it('scans the test folder', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('no test file builds its own path to content, docs, README, .github or fixtures for a read', () => {
    const offenders = files.flatMap((f) => {
      const src = readFileSync(f, 'utf8');
      return flaggedReads(src)
        .filter((call) => !(f.endsWith('glossary.test.ts') && glossaryByteReads.has(call.slice(13, -1).trim())))
        .map((call) => `${relative(repo, f)}: ${call}`);
    });
    expect(offenders).toEqual([]);
  });

  it('a path given to readFileSync as an each-table callback parameter is flagged', () => {
    const src = [
      "it.each([['enforcement', `${contentRoot()}../docs/enforcement.md`]])('reads %s', (_name, path) => {",
      "  const text = readFileSync(path, 'utf8');",
      '});',
    ].join('\n');
    expect(flaggedReads(src)).toEqual(["readFileSync(path, 'utf8')"]);
  });

  it('an each-table callback parameter with plain values is not flagged', () => {
    const src = "it.each([['a', 'x']])('reads %s', (_name, v) => { readFileSync(v, 'utf8'); });";
    expect(flaggedReads(src)).toEqual([]);
  });

  it('readContent with a path that climbs out of content/ is flagged', () => {
    expect(flaggedReads("const t = readContent('../docs/enforcement.md');")).toEqual([
      "readContent('../docs/enforcement.md')",
    ]);
    expect(flaggedReads("const t = readContent('skills/../../README.md');")).toHaveLength(1);
  });

  it('readContent with a path inside content/ is not flagged', () => {
    expect(flaggedReads("const t = readContent('prompts/glossary.md');")).toEqual([]);
  });

  it('no test file imports readContent from the source tree', () => {
    const offenders = files
      .filter((f) =>
        /import\s*\{[^}]*\breadContent\b[^}]*\}\s*from\s*['"][^'"]*src\/core\/content/.test(readFileSync(f, 'utf8')),
      )
      .map((f) => relative(repo, f));
    expect(offenders).toEqual([]);
  });
});
