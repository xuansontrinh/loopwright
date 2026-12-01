import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const GLOSSARY = join(root, 'content/prompts/glossary.md');

const bannedPhrases = (): string[] => {
  if (!existsSync(GLOSSARY)) return [];
  const phrases = readFileSync(GLOSSARY, 'utf8')
    .split('\n')
    .map((l) => l.match(/^\s*(?:- )?Not:\s*(.+)$/))
    .flatMap((m) => (m ? m[1]!.split(/[,;]/) : []))
    .map((p) =>
      p
        .replace(/[`"'“”‘’]/g, '')
        .replace(/\.\s*$/, '')
        .trim(),
    )
    .filter(Boolean);
  return [...new Set(phrases)];
};

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const scanned = (): string[] => [
  ...walk(join(root, 'content')),
  ...walk(join(root, 'src')),
  join(root, 'README.md'),
  ...readdirSync(join(root, 'docs'))
    .filter((n) => n.endsWith('.md'))
    .map((n) => join(root, 'docs', n)),
  join(root, 'CLAUDE.md'),
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('banned glossary phrases', () => {
  it('the glossary bans the agreed old phrases', () => {
    const banned = bannedPhrases().map((p) => p.toLowerCase());
    for (const phrase of [
      'frozen',
      'repair round',
      'code writer',
      'context reinjection',
      'simplification',
      'proposed task',
    ]) {
      expect(banned, phrase).toContain(phrase);
    }
  });

  it('no banned phrase appears in content, src, README, docs or CLAUDE.md', () => {
    expect(bannedPhrases().length).toBeGreaterThan(0);
    const files = scanned();
    const hits: string[] = [];
    for (const phrase of bannedPhrases()) {
      const re = new RegExp(`(?<![\\w-])${escape(phrase)}(?![\\w-])`, 'i');
      for (const file of files) {
        const rel = relative(root, file);
        if (rel.endsWith('glossary.md')) continue;
        readFileSync(file, 'utf8')
          .split('\n')
          .forEach((line, i) => {
            if (re.test(line)) hits.push(`${rel}:${i + 1} "${phrase}"`);
          });
      }
    }
    expect(hits).toEqual([]);
  });
});
